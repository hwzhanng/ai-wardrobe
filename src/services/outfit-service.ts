import { rm } from "node:fs/promises";
import sharp from "sharp";
import { GarmentPreference, GarmentStatus, type Garment } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recommendedThicknessRange, seasonFromTemperature } from "@/lib/season";
import { absoluteStoragePath, storeBuffer } from "@/lib/storage";
import { inferMajorCategory } from "@/lib/taxonomy";
import { fetchWeatherSnapshot } from "@/lib/weather";
import { getGeminiService } from "@/services/gemini-client";

const MANNEQUIN_PROFILE =
  "adult male mannequin baseline, 182cm height, 75kg weight, slim-athletic proportions, neutral ivory tone, no facial details";

const MAX_RENDER_RETRY = 2;
const MAX_SELECTION_CYCLE = 2;

type OutfitPool = Awaited<ReturnType<typeof prisma.garment.findMany>>;
type PoolItem = OutfitPool[number];
type WeatherPayload =
  | Awaited<ReturnType<typeof fetchWeatherSnapshot>>
  | { temperatureC: number; apparentTemperatureC: number; weatherCode: number; location: { city: string; admin1: string; country: string } };

export type OutfitGenerationProgress = {
  stage:
    | "prepare"
    | "board"
    | "plan"
    | "repair"
    | "render"
    | "evaluate"
    | "adjust"
    | "persist"
    | "done";
  percent: number;
  message: string;
  cycle?: number;
};

type ProgressReporter = (progress: OutfitGenerationProgress) => Promise<void> | void;

function fileMimeFromPath(filePath: string): string {
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) return "image/jpeg";
  if (filePath.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function preferenceScore(value: GarmentPreference) {
  if (value === "like") return 3;
  if (value === "neutral") return 1;
  if (value === "dislike") return -1;
  return -999;
}

function jsonIdArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function majorOf(item: PoolItem) {
  return item.majorCategory ?? inferMajorCategory(item.category, item.subCategory);
}

function hasMajor(items: PoolItem[], major: string) {
  return items.some((item) => majorOf(item) === major);
}

function hasOnepiece(items: PoolItem[]) {
  return items.some((item) => majorOf(item) === "onepiece");
}

function isWarmEnoughForColdTop(item: PoolItem) {
  const thickness = item.thicknessLevel ?? 3;
  return thickness >= 3 || item.isBasic;
}

function rankByPreference(garments: OutfitPool) {
  return [...garments].sort((a, b) => {
    const delta = preferenceScore(b.preference) - preferenceScore(a.preference);
    if (delta !== 0) return delta;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
}

function selectByWeather(garments: OutfitPool, temperatureC: number) {
  const season = seasonFromTemperature(temperatureC);
  const thickness = recommendedThicknessRange(temperatureC);

  const filtered = garments.filter((garment) => {
    const seasons = (garment.seasonTagsJson as string[] | null) ?? [];
    const matchesSeason = seasons.length === 0 || seasons.includes(season);
    const t = garment.thicknessLevel ?? 3;
    const matchesThickness = t >= thickness.min && t <= thickness.max;
    return matchesSeason && matchesThickness;
  });

  return filtered.length > 0 ? filtered : garments;
}

function orderForLayering(items: PoolItem[]) {
  const order = new Map<string, number>([
    ["top", 1],
    ["bottom", 2],
    ["onepiece", 2],
    ["outerwear", 3],
    ["shoes", 4],
    ["accessory", 5],
    ["other", 6]
  ]);

  return [...items].sort((a, b) => {
    const ma = majorOf(a);
    const mb = majorOf(b);
    const da = order.get(ma) ?? 99;
    const db = order.get(mb) ?? 99;
    if (da !== db) return da - db;
    return preferenceScore(b.preference) - preferenceScore(a.preference);
  });
}

async function report(onProgress: ProgressReporter | undefined, progress: OutfitGenerationProgress) {
  if (!onProgress) return;
  await onProgress(progress);
}

async function createBoardBuffer(garments: PoolItem[]) {
  const selected = garments.slice(0, 12);
  const cols = 3;
  const cellW = 340;
  const cellH = 450;
  const gap = 16;
  const margin = 24;
  const rows = Math.max(1, Math.ceil(selected.length / cols));
  const width = margin * 2 + cols * cellW + (cols - 1) * gap;
  const height = margin * 2 + rows * cellH + (rows - 1) * gap;

  const composites = await Promise.all(
    selected.map(async (item, index) => {
      const imagePath = absoluteStoragePath(item.normalizedImagePath ?? item.originalImagePath);
      const tile = await sharp(imagePath)
        .resize(cellW, cellH, { fit: "cover", position: "attention" })
        .png({ quality: 90 })
        .toBuffer();
      const x = margin + (index % cols) * (cellW + gap);
      const y = margin + Math.floor(index / cols) * (cellH + gap);
      return { input: tile, left: x, top: y };
    })
  );

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: "#f0eade"
    }
  })
    .composite(composites)
    .png({ quality: 92 })
    .toBuffer();
}

async function buildPlanningBoards(pool: OutfitPool) {
  const byPref = rankByPreference(pool);
  const groups: Array<{ key: string; label: string; items: PoolItem[] }> = [
    { key: "top", label: "上装总览", items: byPref.filter((item) => majorOf(item) === "top") },
    { key: "bottom", label: "下装总览", items: byPref.filter((item) => majorOf(item) === "bottom") },
    { key: "outerwear", label: "外套总览", items: byPref.filter((item) => majorOf(item) === "outerwear") },
    { key: "shoes", label: "鞋履总览", items: byPref.filter((item) => majorOf(item) === "shoes") },
    { key: "basic", label: "基础款总览", items: byPref.filter((item) => item.isBasic) }
  ];

  const boards: Array<{ imagePath: string; mimeType: string; label: string; count: number; relativePath: string }> = [];

  for (const group of groups) {
    if (group.items.length < 2) continue;
    const boardBuffer = await createBoardBuffer(group.items);
    const relativePath = await storeBuffer("outfits", boardBuffer, "image/png", `board-${group.key}`);
    boards.push({
      imagePath: absoluteStoragePath(relativePath),
      mimeType: "image/png",
      label: group.label,
      count: Math.min(group.items.length, 12),
      relativePath
    });
  }

  return {
    boards,
    boardSummary: boards.map((item) => ({ label: item.label, count: item.count })),
    async cleanup() {
      await Promise.all(boards.map((item) => rm(absoluteStoragePath(item.relativePath), { force: true }).catch(() => undefined)));
    }
  };
}

function pickCandidate(
  pool: OutfitPool,
  selectedIds: Set<string>,
  predicate: (item: PoolItem) => boolean
): PoolItem | null {
  const ranked = rankByPreference(pool);
  return ranked.find((item) => !selectedIds.has(item.id) && predicate(item)) ?? null;
}

function repairSelectionByRules(params: { selected: PoolItem[]; pool: OutfitPool; apparentTemperatureC: number }) {
  const selected = [...params.selected];
  const selectedIds = new Set(selected.map((item) => item.id));

  const add = (item: PoolItem | null) => {
    if (!item || selectedIds.has(item.id)) return;
    selected.push(item);
    selectedIds.add(item.id);
  };

  if (!hasOnepiece(selected)) {
    if (!hasMajor(selected, "top")) {
      add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "top"));
    }
    if (!hasMajor(selected, "bottom")) {
      add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "bottom"));
    }
  }

  if (!hasMajor(selected, "shoes")) {
    add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "shoes"));
  }

  if (params.apparentTemperatureC <= 14 && !hasMajor(selected, "outerwear")) {
    add(
      pickCandidate(
        params.pool,
        selectedIds,
        (item) => majorOf(item) === "outerwear" && (item.thicknessLevel ?? 3) >= (params.apparentTemperatureC <= 10 ? 3 : 2)
      )
    );
  }

  if (params.apparentTemperatureC <= 8) {
    const hasBaseTop = selected.some((item) => majorOf(item) === "top" && item.isBasic);
    if (!hasBaseTop) {
      add(
        pickCandidate(
          params.pool,
          selectedIds,
          (item) => majorOf(item) === "top" && item.isBasic && isWarmEnoughForColdTop(item)
        )
      );
    }
  }

  if (selected.length > 6) {
    const ordered = orderForLayering(selected);
    const keep: PoolItem[] = [];
    for (const item of ordered) {
      if (keep.length >= 6) break;
      keep.push(item);
    }
    return orderForLayering(keep);
  }

  return orderForLayering(selected);
}

function buildReplacementCandidates(params: { selected: OutfitPool; pool: OutfitPool }) {
  const selectedIds = new Set(params.selected.map((item) => item.id));

  return params.selected.map((item) => {
    const candidates = rankByPreference(
      params.pool.filter(
        (candidate) => !selectedIds.has(candidate.id) && majorOf(candidate) === majorOf(item) && candidate.preference !== "never"
      )
    )
      .slice(0, 3)
      .map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        majorCategory: majorOf(candidate),
        subCategory: candidate.subCategory,
        colorFamily: candidate.colorFamily,
        preference: candidate.preference
      }));

    return {
      garmentId: item.id,
      garmentName: item.name,
      candidates
    };
  });
}

function buildRenderPrompt(params: {
  logicText: string;
  layerPlan: string[];
  apparentTemperatureC: number;
  providedGarmentNames: string[];
  attempt: number;
  cycle: number;
}) {
  const strictTail =
    params.attempt > 0
      ? [
          "【强约束重试】上一版检测到未提供单品。",
          "本次必须严格只使用给定单品，禁止新增鞋子、外套、帽子、配饰。"
        ]
      : [];

  return [
    "生成一张高保真男士假人全身穿搭图。",
    `假人基准：${MANNEQUIN_PROFILE}。`,
    "姿态：正面全身、自然站姿、肢体完整。",
    "服装：褶皱与垂坠自然、层次正确、不得穿模或漂浮。",
    "一致性：颜色和材质与输入单品一致。",
    "背景：干净高级摄影棚背景，无水印、无文字、无道具。",
    "构图：全身居中，竖版 3:4。",
    `天气约束：体感 ${params.apparentTemperatureC}°C，必须可直接穿出门。`,
    `规划逻辑：${params.logicText}`,
    params.layerPlan.length > 0 ? `分层规划：${params.layerPlan.join("；")}` : "",
    `渲染轮次：第 ${params.cycle + 1} 轮`,
    `允许单品（仅这些）：${params.providedGarmentNames.join("、")}`,
    "硬性限制：不得添加任何未提供单品。",
    ...strictTail
  ]
    .filter(Boolean)
    .join("\n");
}

function deriveNeedsFromEvaluation(text: string) {
  const lower = text.toLowerCase();
  return {
    needBase: /打底|内搭|base|inner|保暖内层/.test(lower),
    needOuterwear: /外套|大衣|防风|挡风|outer/.test(lower),
    needShoes: /鞋|鞋履|靴|sneaker|boot|socks|袜/.test(lower),
    needTop: /上装|上衣|top/.test(lower),
    needBottom: /下装|裤|bottom|pants/.test(lower)
  };
}

function shouldAutoAdjust(params: {
  evaluation: { wearabilityScore: number; practicalityScore: number; missingItems: string[]; weakReasons: string[] };
  apparentTemperatureC: number;
}) {
  const text = `${params.evaluation.missingItems.join(" ")} ${params.evaluation.weakReasons.join(" ")}`;
  const needs = deriveNeedsFromEvaluation(text);
  const scoreTooLow = params.evaluation.wearabilityScore < 70 || params.evaluation.practicalityScore < 70;
  const criticalMissing = needs.needBase || needs.needOuterwear || needs.needShoes || needs.needTop || needs.needBottom;
  const coldNeedOuter = params.apparentTemperatureC <= 10 && /保暖|寒冷|风/.test(text);
  return scoreTooLow || criticalMissing || coldNeedOuter;
}

function adjustByEvaluation(params: {
  selected: PoolItem[];
  pool: OutfitPool;
  evaluation: { missingItems: string[]; weakReasons: string[] };
  apparentTemperatureC: number;
}) {
  const selected = [...params.selected];
  const selectedIds = new Set(selected.map((item) => item.id));
  const allText = `${params.evaluation.missingItems.join(" ")} ${params.evaluation.weakReasons.join(" ")}`;
  const needs = deriveNeedsFromEvaluation(allText);

  const add = (item: PoolItem | null) => {
    if (!item || selectedIds.has(item.id)) return;
    selected.push(item);
    selectedIds.add(item.id);
  };

  if (needs.needBase || (params.apparentTemperatureC <= 8 && !selected.some((item) => majorOf(item) === "top" && item.isBasic))) {
    add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "top" && item.isBasic));
  }

  if (needs.needOuterwear || (params.apparentTemperatureC <= 12 && !hasMajor(selected, "outerwear"))) {
    add(
      pickCandidate(
        params.pool,
        selectedIds,
        (item) => majorOf(item) === "outerwear" && (item.thicknessLevel ?? 3) >= (params.apparentTemperatureC <= 8 ? 3 : 2)
      )
    );
  }

  if (needs.needShoes || !hasMajor(selected, "shoes")) {
    add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "shoes"));
  }

  if (!hasOnepiece(selected)) {
    if (needs.needTop || !hasMajor(selected, "top")) {
      add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "top"));
    }
    if (needs.needBottom || !hasMajor(selected, "bottom")) {
      add(pickCandidate(params.pool, selectedIds, (item) => majorOf(item) === "bottom"));
    }
  }

  return repairSelectionByRules({
    selected,
    pool: params.pool,
    apparentTemperatureC: params.apparentTemperatureC
  });
}

function isSameSelection(a: PoolItem[], b: PoolItem[]) {
  const aa = a.map((item) => item.id).sort().join("|");
  const bb = b.map((item) => item.id).sort().join("|");
  return aa === bb;
}

async function renderEvaluateOnce(params: {
  weather: WeatherPayload;
  selected: OutfitPool;
  logicText: string;
  layerPlan: string[];
  cycle: number;
  onProgress?: ProgressReporter;
}) {
  const gemini = getGeminiService();
  const renderInput = params.selected.map((garment) => {
    const relativeImage = garment.normalizedImagePath ?? garment.originalImagePath;
    return {
      imagePath: absoluteStoragePath(relativeImage),
      mimeType: fileMimeFromPath(relativeImage),
      name: garment.name
    };
  });

  const providedGarmentNames = params.selected.map((item) => item.name);
  let render: Awaited<ReturnType<typeof gemini.renderOutfit>> | null = null;
  let renderedImagePath = "";
  let guardReason = "";

  for (let attempt = 0; attempt <= MAX_RENDER_RETRY; attempt += 1) {
    await report(params.onProgress, {
      stage: "render",
      percent: 56 + attempt * 6,
      message: `第 ${params.cycle + 1} 轮渲染中（尝试 ${attempt + 1}/${MAX_RENDER_RETRY + 1}）`,
      cycle: params.cycle
    });

    const currentRender = await gemini.renderOutfit({
      garments: renderInput,
      prompt: buildRenderPrompt({
        logicText: params.logicText,
        layerPlan: params.layerPlan,
        apparentTemperatureC: params.weather.apparentTemperatureC,
        providedGarmentNames,
        attempt,
        cycle: params.cycle
      })
    });

    const currentPath = await storeBuffer("outfits", currentRender.imageBuffer, currentRender.mimeType, "outfit");

    let guard = {
      hasOnlyProvidedGarments: false,
      extraItems: [] as string[],
      reason: "校验失败"
    };

    try {
      guard = await gemini.validateRenderedOutfit({
        outfitImagePath: absoluteStoragePath(currentPath),
        mimeType: fileMimeFromPath(currentPath),
        providedGarmentNames
      });
    } catch (error) {
      guard = {
        hasOnlyProvidedGarments: false,
        extraItems: ["校验异常"],
        reason: `校验异常：${error instanceof Error ? error.message : "未知错误"}`
      };
    }

    if (guard.hasOnlyProvidedGarments) {
      render = currentRender;
      renderedImagePath = currentPath;
      break;
    }

    guardReason = `${guard.reason}${guard.extraItems.length > 0 ? `（额外单品：${guard.extraItems.join("、")}）` : ""}`;
    await rm(absoluteStoragePath(currentPath), { force: true }).catch(() => undefined);
  }

  if (!render || !renderedImagePath) {
    throw new Error(`生成结果出现未提供单品，已自动拦截。${guardReason || "请重试"}`);
  }

  await report(params.onProgress, {
    stage: "evaluate",
    percent: 76,
    message: `第 ${params.cycle + 1} 轮穿搭评估中`,
    cycle: params.cycle
  });

  const evaluation = await gemini.evaluateOutfit({
    outfitImagePath: absoluteStoragePath(renderedImagePath),
    mimeType: fileMimeFromPath(renderedImagePath),
    weatherText: `city=${params.weather.location.city}, temperature=${params.weather.temperatureC}C, apparent=${params.weather.apparentTemperatureC}C`,
    logicText: params.logicText
  });

  return {
    render,
    renderedImagePath,
    evaluation
  };
}

export async function generateOutfit(params: {
  tempOverride?: number;
  inspirationHint?: string;
  excludeGarmentIds?: string[];
  selectedGarmentIds?: string[];
  onProgress?: ProgressReporter;
}) {
  const stageLogs: Array<{ stage: OutfitGenerationProgress["stage"]; percent: number; message: string; at: string }> = [];
  const pushProgress = async (progress: OutfitGenerationProgress) => {
    stageLogs.push({ stage: progress.stage, percent: progress.percent, message: progress.message, at: new Date().toISOString() });
    await report(params.onProgress, progress);
  };

  await pushProgress({ stage: "prepare", percent: 4, message: "读取天气与可用衣物" });

  const weather = params.tempOverride
    ? {
        temperatureC: params.tempOverride,
        apparentTemperatureC: params.tempOverride,
        weatherCode: 0,
        location: { city: "手动温度", admin1: "", country: "" }
      }
    : await fetchWeatherSnapshot();

  const excludeIds = new Set((params.excludeGarmentIds ?? []).map(String));
  const forcedSelectedIds = Array.from(new Set((params.selectedGarmentIds ?? []).map(String)));

  const readyGarments = await prisma.garment.findMany({
    where: { status: GarmentStatus.ready, preference: { not: "never" } },
    orderBy: { createdAt: "desc" }
  });

  if (readyGarments.length === 0) {
    throw new Error("没有可用衣物，请先上传并完成处理。");
  }

  const weatherFiltered = selectByWeather(readyGarments, weather.apparentTemperatureC).filter((item) => !excludeIds.has(item.id));
  const candidateGarments = weatherFiltered.length > 0 ? weatherFiltered : readyGarments.filter((item) => !excludeIds.has(item.id));

  if (candidateGarments.length === 0) {
    throw new Error("可用衣物已被全部排除，请取消替换或补充衣物。");
  }

  const gemini = getGeminiService();
  let planningBoardSummary: Array<{ label: string; count: number }> = [];
  let layerPlan: string[] = [];
  let logicText = "";
  let name = "今日实穿搭配";
  let selected: PoolItem[] = [];

  if (forcedSelectedIds.length > 0) {
    const mapped = forcedSelectedIds.map((id) => candidateGarments.find((item) => item.id === id));
    if (mapped.some((item) => !item)) {
      throw new Error("指定组合包含已删除或不可用衣物，请重新选择后再生成。");
    }
    selected = mapped as PoolItem[];
    logicText = `按用户指定组合生成：${selected.map((item) => item.name).join(" + ")}`;
    layerPlan = ["保留用户指定主体单品", "自动补足缺失层次（鞋履/外套/打底）"];
    name = "手动指定组合";
  } else {
    await pushProgress({ stage: "board", percent: 14, message: "生成衣橱拼图并压缩视觉上下文" });
    const boards = await buildPlanningBoards(candidateGarments);
    planningBoardSummary = boards.boardSummary;
    try {
      await pushProgress({ stage: "plan", percent: 26, message: "AI 进行分层文字规划" });
      const firstPlan = await gemini.planOutfitFromWardrobe({
        garments: rankByPreference(candidateGarments),
        weatherText: `city=${weather.location.city}, temperature=${weather.temperatureC}C, apparent=${weather.apparentTemperatureC}C, weatherCode=${weather.weatherCode}`,
        inspirationHint: params.inspirationHint,
        visualBoards: boards.boards.map((item) => ({
          imagePath: item.imagePath,
          mimeType: item.mimeType,
          label: item.label,
          count: item.count
        })),
        avoidGarmentIds: Array.from(excludeIds)
      });

      await pushProgress({ stage: "plan", percent: 36, message: "AI 二次审查草案可穿性" });
      const revisedPlan = await gemini.reviseOutfitSelection({
        garments: rankByPreference(candidateGarments),
        weatherText: `city=${weather.location.city}, temperature=${weather.temperatureC}C, apparent=${weather.apparentTemperatureC}C`,
        draftSelection: firstPlan,
        revisionHint: "确保可直接穿出门，避免缺打底、缺外套、缺鞋履"
      });

      const garmentMap = new Map(candidateGarments.map((item) => [item.id, item]));
      const picked = revisedPlan.selectedGarmentIds
        .map((id) => garmentMap.get(id))
        .filter((item): item is PoolItem => Boolean(item));

      selected = picked.length > 0 ? picked : rankByPreference(candidateGarments).slice(0, Math.min(4, candidateGarments.length));
      logicText = revisedPlan.logicText || firstPlan.logicText;
      layerPlan = revisedPlan.layerPlan.length > 0 ? revisedPlan.layerPlan : firstPlan.layerPlan;
      name = revisedPlan.name || firstPlan.name;
    } finally {
      await boards.cleanup();
    }
  }

  await pushProgress({ stage: "repair", percent: 44, message: "按温度和层次规则补全组合" });
  selected = repairSelectionByRules({
    selected,
    pool: candidateGarments,
    apparentTemperatureC: weather.apparentTemperatureC
  });

  let finalRenderedImagePath = "";
  let finalEvaluation: Awaited<ReturnType<typeof gemini.evaluateOutfit>> | null = null;
  let finalRenderFallbackUsed = false;

  for (let cycle = 0; cycle < MAX_SELECTION_CYCLE; cycle += 1) {
    const current = await renderEvaluateOnce({
      weather,
      selected,
      logicText,
      layerPlan,
      cycle,
      onProgress: async (progress) => {
        await pushProgress(progress);
      }
    });

    const needAdjust =
      cycle < MAX_SELECTION_CYCLE - 1 &&
      shouldAutoAdjust({
        evaluation: {
          wearabilityScore: current.evaluation.wearabilityScore,
          practicalityScore: current.evaluation.practicalityScore,
          missingItems: current.evaluation.missingItems,
          weakReasons: current.evaluation.weakReasons
        },
        apparentTemperatureC: weather.apparentTemperatureC
      });

    if (!needAdjust) {
      finalRenderedImagePath = current.renderedImagePath;
      finalEvaluation = current.evaluation;
      finalRenderFallbackUsed = current.render.fallbackUsed;
      break;
    }

    const adjusted = adjustByEvaluation({
      selected,
      pool: candidateGarments,
      evaluation: {
        missingItems: current.evaluation.missingItems,
        weakReasons: current.evaluation.weakReasons
      },
      apparentTemperatureC: weather.apparentTemperatureC
    });

    if (isSameSelection(adjusted, selected)) {
      finalRenderedImagePath = current.renderedImagePath;
      finalEvaluation = current.evaluation;
      finalRenderFallbackUsed = current.render.fallbackUsed;
      break;
    }

    await pushProgress({ stage: "adjust", percent: 82, message: `第 ${cycle + 1} 轮发现可穿性风险，自动调整组合`, cycle });
    await rm(absoluteStoragePath(current.renderedImagePath), { force: true }).catch(() => undefined);

    selected = adjusted;
    logicText = `${logicText}\n自动修正：根据评估补足关键层次，优先保证直接出门可穿性。`;
  }

  if (!finalRenderedImagePath || !finalEvaluation) {
    throw new Error("搭配生成未得到可用结果，请重试。");
  }

  await pushProgress({ stage: "persist", percent: 92, message: "保存搭配与分析结果" });

  const replacementHints = buildReplacementCandidates({ selected, pool: candidateGarments });
  const outfit = await prisma.outfit.create({
    data: {
      name,
      garmentIdsJson: selected.map((item) => item.id),
      logicText,
      seasonFitScore: finalEvaluation.seasonFitScore,
      colorHarmonyScore: finalEvaluation.colorHarmonyScore,
      wearabilityScore: finalEvaluation.wearabilityScore,
      practicalityScore: finalEvaluation.practicalityScore,
      overallScore: finalEvaluation.overallScore,
      renderedImagePath: finalRenderedImagePath,
      evaluationText: [finalEvaluation.evaluationText, ...finalEvaluation.improvementTips].join("\n"),
      wearableReasonsJson: finalEvaluation.wearableReasons,
      weakReasonsJson: finalEvaluation.weakReasons,
      missingItemsJson: finalEvaluation.missingItems,
      replaceHintsJson: replacementHints
    }
  });

  const result = {
    outfitId: outfit.id,
    isFavorite: outfit.isFavorite,
    createdAt: outfit.createdAt,
    renderedImagePath: finalRenderedImagePath,
    logicText,
    layerPlan,
    weather: {
      city: weather.location.city,
      apparentTemperatureC: weather.apparentTemperatureC,
      recommendedThickness: recommendedThicknessRange(weather.apparentTemperatureC)
    },
    scores: {
      seasonFitScore: finalEvaluation.seasonFitScore,
      colorHarmonyScore: finalEvaluation.colorHarmonyScore,
      wearabilityScore: finalEvaluation.wearabilityScore,
      practicalityScore: finalEvaluation.practicalityScore,
      overallScore: finalEvaluation.overallScore
    },
    evaluationText: finalEvaluation.evaluationText,
    wearableReasons: finalEvaluation.wearableReasons,
    weakReasons: finalEvaluation.weakReasons,
    missingItems: finalEvaluation.missingItems,
    replacementHints,
    fallbackUsed: finalRenderFallbackUsed,
    selectedGarments: selected.map((item) => ({
      id: item.id,
      name: item.name,
      majorCategory: majorOf(item),
      subCategory: item.subCategory,
      colorFamily: item.colorFamily,
      thicknessLevel: item.thicknessLevel,
      preference: item.preference,
      isBasic: item.isBasic,
      imagePath: item.normalizedImagePath ?? item.originalImagePath
    })),
    garmentIds: selected.map((item) => item.id),
    pipeline: {
      boardSummary: planningBoardSummary,
      stageLogs
    }
  };

  await pushProgress({ stage: "done", percent: 100, message: "搭配完成" });
  return result;
}

async function cleanupInvalidOutfits() {
  const allOutfits = await prisma.outfit.findMany({
    select: { id: true, garmentIdsJson: true, renderedImagePath: true }
  });
  if (allOutfits.length === 0) return;

  const allGarmentIds = Array.from(new Set(allOutfits.flatMap((item) => jsonIdArray(item.garmentIdsJson))));
  const existingGarments = await prisma.garment.findMany({
    where: { id: { in: allGarmentIds } },
    select: { id: true }
  });
  const existingSet = new Set(existingGarments.map((item) => item.id));

  const invalid = allOutfits.filter((item) => jsonIdArray(item.garmentIdsJson).some((id) => !existingSet.has(id)));
  if (invalid.length === 0) return;

  const invalidIds = invalid.map((item) => item.id);
  await prisma.outfit.deleteMany({ where: { id: { in: invalidIds } } });
  await prisma.inspirationLook.updateMany({
    where: { mimicOutfitId: { in: invalidIds } },
    data: { mimicOutfitId: null }
  });
  await Promise.all(
    invalid
      .map((item) => item.renderedImagePath)
      .filter((p): p is string => Boolean(p))
      .map((relativePath) => rm(absoluteStoragePath(relativePath), { force: true }).catch(() => undefined))
  );
}

export async function listOutfits(options?: { favoriteOnly?: boolean }) {
  await cleanupInvalidOutfits();
  return prisma.outfit.findMany({
    where: options?.favoriteOnly ? { isFavorite: true } : undefined,
    orderBy: { createdAt: "desc" }
  });
}

export async function toggleFavorite(outfitId: string, favorite: boolean) {
  return prisma.outfit.update({ where: { id: outfitId }, data: { isFavorite: favorite } });
}
