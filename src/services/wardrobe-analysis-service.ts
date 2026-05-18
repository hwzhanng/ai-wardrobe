import { createHash } from "node:crypto";
import { GarmentPreference, GarmentStatus, type Garment } from "@prisma/client";
import { hasGeminiKey } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { inferMajorCategory } from "@/lib/taxonomy";
import { getGeminiService } from "@/services/gemini-client";

export type SeasonMode = "summer" | "transition" | "winter";

type ComboItem = {
  id: string;
  name: string;
  majorCategory: string;
  subCategory: string | null;
  colorFamily: string | null;
  thicknessLevel: number | null;
  preference: GarmentPreference;
  isBasic: boolean;
  imagePath: string;
};

type Combo = {
  id: string;
  garmentIds: string[];
  items: ComboItem[];
  scores: {
    overall: number;
    season: number;
    color: number;
    practicality: number;
    preference: number;
  };
};

type ComboInsight = {
  comboId: string;
  title: string;
  occasion: string;
  whyGood: string;
  whyNotGood: string;
  improvement: string;
};

type WardrobeAudit = {
  wardrobeStyleSummary: string;
  styleArchetypes: string[];
  keyStrengths: string[];
  riskPoints: string[];
  missingBasics: string[];
  seasonAdvice: { summer: string; transition: string; winter: string };
  comboInsights: ComboInsight[];
};

export type WardrobeAnalysisResult = {
  seasonMode: SeasonMode;
  generatedAt: string;
  wardrobeHash: string;
  cached: boolean;
  profile: {
    totalItems: number;
    basicItems: number;
    majorStats: Array<[string, number]>;
    colorStats: Array<[string, number]>;
    styleStats: Array<[string, number]>;
  };
  analysis: {
    wardrobeStyleSummary: string;
    styleArchetypes: string[];
    keyStrengths: string[];
    riskPoints: string[];
    missingBasics: string[];
    seasonAdvice: { summer: string; transition: string; winter: string };
  };
  combos: Array<Combo & { insight: ComboInsight | null }>;
};

function majorOf(garment: Garment) {
  return garment.majorCategory ?? inferMajorCategory(garment.category, garment.subCategory);
}

function isSeasonMatch(garment: Garment, mode: SeasonMode) {
  const seasons = Array.isArray(garment.seasonTagsJson) ? garment.seasonTagsJson.map(String) : [];
  if (seasons.length === 0) return true;
  if (mode === "summer") return seasons.includes("summer");
  if (mode === "winter") return seasons.includes("winter");
  return seasons.includes("spring") || seasons.includes("autumn");
}

function thicknessTarget(mode: SeasonMode) {
  if (mode === "summer") return { min: 1, max: 2, center: 1.5 };
  if (mode === "winter") return { min: 3, max: 5, center: 4.2 };
  return { min: 2, max: 4, center: 3 };
}

function preferenceScore(value: GarmentPreference) {
  if (value === "like") return 100;
  if (value === "neutral") return 72;
  if (value === "dislike") return 42;
  return 0;
}

function clampScore(value: number) {
  return Math.max(1, Math.min(100, Math.round(value)));
}

function colorPairScore(a: string | null, b: string | null) {
  if (!a || !b) return 62;
  if (a === b) return 78;
  const neutral = new Set(["black_gray", "white_beige", "brown_khaki"]);
  if (neutral.has(a) && neutral.has(b)) return 88;
  if (neutral.has(a) || neutral.has(b)) return 84;
  const pair = [a, b].sort().join("-");
  if (pair === "blue-white_beige") return 86;
  if (pair === "blue-brown_khaki") return 82;
  if (pair === "green-brown_khaki") return 80;
  if (pair === "red_orange-black_gray") return 76;
  if (pair === "yellow-black_gray") return 74;
  return 66;
}

function comboColorScore(items: Garment[]) {
  if (items.length < 2) return 65;
  let total = 0;
  let count = 0;
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      total += colorPairScore(items[i].colorFamily, items[j].colorFamily);
      count += 1;
    }
  }
  return clampScore(total / Math.max(1, count));
}

function comboSeasonScore(items: Garment[], mode: SeasonMode) {
  const target = thicknessTarget(mode);
  const thicknessValues = items.map((item) => item.thicknessLevel ?? 3);
  const avg = thicknessValues.reduce((sum, value) => sum + value, 0) / thicknessValues.length;
  const distance = Math.abs(avg - target.center);
  const base = 96 - distance * 18;
  const penalty = items.some((item) => !isSeasonMatch(item, mode)) ? 20 : 0;
  return clampScore(base - penalty);
}

function comboPracticalityScore(items: Garment[], mode: SeasonMode) {
  const majors = items.map((item) => majorOf(item));
  const hasShoes = majors.includes("shoes");
  const hasBottom = majors.includes("bottom") || majors.includes("onepiece");
  const hasTop = majors.includes("top") || majors.includes("onepiece");
  const hasOuterwear = majors.includes("outerwear");

  let score = 85;
  if (!hasShoes) score -= 20;
  if (!hasTop || !hasBottom) score -= 18;
  if (mode === "winter" && !hasOuterwear) score -= 16;
  if (mode === "summer" && hasOuterwear) {
    const heavyOuterwear = items.some((item) => majorOf(item) === "outerwear" && (item.thicknessLevel ?? 3) >= 4);
    if (heavyOuterwear) score -= 18;
  }
  return clampScore(score);
}

function comboPreferenceScore(items: Garment[]) {
  const values: number[] = items.map((item) => preferenceScore(item.preference));
  return clampScore(values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length));
}

function comboOverallScore(scores: Combo["scores"]) {
  const weighted = scores.season * 0.3 + scores.color * 0.24 + scores.practicality * 0.28 + scores.preference * 0.18;
  return clampScore(weighted);
}

function topByPriority(garments: Garment[], limit: number, mode: SeasonMode) {
  return [...garments]
    .sort((a, b) => {
      const ap = preferenceScore(a.preference) + (a.isBasic ? 8 : 0) + (isSeasonMatch(a, mode) ? 12 : -8);
      const bp = preferenceScore(b.preference) + (b.isBasic ? 8 : 0) + (isSeasonMatch(b, mode) ? 12 : -8);
      if (bp !== ap) return bp - ap;
      return b.createdAt.getTime() - a.createdAt.getTime();
    })
    .slice(0, limit);
}

function buildCombos(garments: Garment[], seasonMode: SeasonMode): Combo[] {
  const byMajor = {
    top: garments.filter((g) => majorOf(g) === "top"),
    bottom: garments.filter((g) => majorOf(g) === "bottom"),
    outerwear: garments.filter((g) => majorOf(g) === "outerwear"),
    shoes: garments.filter((g) => majorOf(g) === "shoes"),
    onepiece: garments.filter((g) => majorOf(g) === "onepiece")
  };

  const tops = topByPriority(byMajor.top, 10, seasonMode);
  const bottoms = topByPriority(byMajor.bottom, 10, seasonMode);
  const shoes = topByPriority(byMajor.shoes, 8, seasonMode);
  const outers = topByPriority(byMajor.outerwear, 8, seasonMode);
  const onepieces = topByPriority(byMajor.onepiece, 8, seasonMode);

  const combos: Combo[] = [];
  const seen = new Set<string>();

  const pushCombo = (items: Garment[]) => {
    const ids = items.map((item) => item.id).sort();
    const comboKey = ids.join("|");
    if (seen.has(comboKey)) return;
    seen.add(comboKey);

    const scores: Combo["scores"] = {
      overall: 0,
      season: comboSeasonScore(items, seasonMode),
      color: comboColorScore(items),
      practicality: comboPracticalityScore(items, seasonMode),
      preference: comboPreferenceScore(items)
    };
    scores.overall = comboOverallScore(scores);

    combos.push({
      id: `combo-${combos.length + 1}`,
      garmentIds: items.map((item) => item.id),
      items: items.map((item) => ({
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
      scores
    });
  };

  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes.length > 0 ? shoes : [null]) {
        const base = [top, bottom, shoe].filter(Boolean) as Garment[];
        if (seasonMode === "winter") {
          if (outers.length === 0) {
            pushCombo(base);
          } else {
            for (const outer of outers.slice(0, 4)) {
              pushCombo([...base, outer]);
            }
          }
        } else if (seasonMode === "transition") {
          pushCombo(base);
          for (const outer of outers.slice(0, 3)) {
            pushCombo([...base, outer]);
          }
        } else {
          pushCombo(base);
          for (const outer of outers.filter((item) => (item.thicknessLevel ?? 3) <= 2).slice(0, 2)) {
            pushCombo([...base, outer]);
          }
        }
      }
    }
  }

  for (const onepiece of onepieces) {
    for (const shoe of shoes.length > 0 ? shoes : [null]) {
      const base = [onepiece, shoe].filter(Boolean) as Garment[];
      if (seasonMode === "summer") {
        pushCombo(base);
      } else {
        pushCombo(base);
        for (const outer of outers.slice(0, 3)) {
          pushCombo([...base, outer]);
        }
      }
    }
  }

  return combos.sort((a, b) => b.scores.overall - a.scores.overall).slice(0, 24);
}

function byCount<T extends string>(values: T[]) {
  const map = new Map<string, number>();
  for (const item of values) {
    map.set(item, (map.get(item) ?? 0) + 1);
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
}

function buildWardrobeHash(garments: Garment[], seasonMode: SeasonMode) {
  const payload = garments
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((item) => ({
      id: item.id,
      name: item.name,
      major: majorOf(item),
      sub: item.subCategory,
      color: item.colorFamily,
      style: item.styleLabel,
      thickness: item.thicknessLevel,
      seasons: Array.isArray(item.seasonTagsJson) ? item.seasonTagsJson.map(String).sort() : [],
      preference: item.preference,
      isBasic: item.isBasic,
      basicCode: item.basicCode,
      updatedAt: item.updatedAt.toISOString()
    }));

  const input = JSON.stringify({ seasonMode, garments: payload });
  return createHash("sha256").update(input).digest("hex");
}

function isWardrobeAnalysisResult(value: unknown): value is WardrobeAnalysisResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<WardrobeAnalysisResult>;
  return (
    (candidate.seasonMode === "summer" || candidate.seasonMode === "transition" || candidate.seasonMode === "winter") &&
    typeof candidate.generatedAt === "string" &&
    typeof candidate.wardrobeHash === "string" &&
    Array.isArray(candidate.combos)
  );
}

function fallbackAudit(seasonMode: SeasonMode, combos: Combo[]): WardrobeAudit {
  const high = combos.slice(0, 8);
  return {
    wardrobeStyleSummary: "当前衣橱可形成基础通勤与休闲两类组合，建议围绕高复用单品做稳定轮换。",
    styleArchetypes: ["基础通勤", "简洁休闲"],
    keyStrengths: ["基础色较易互搭", "具备日常可穿组合"],
    riskPoints: ["下装/鞋履结构可能不足", "季节跨度覆盖不均"],
    missingBasics: seasonMode === "winter" ? ["保暖外套", "冬季鞋履"] : ["万能下装", "通勤鞋履"],
    seasonAdvice: {
      summer: "夏季优先轻薄内层，保持透气，减少厚外套。",
      transition: "春秋建议 2-4 厚度叠穿，外套作为温差开关。",
      winter: "冬季建议保暖外套+内层基础款，优先防风与脚部保暖。"
    },
    comboInsights: high.map((combo) => ({
      comboId: combo.id,
      title: `高分组合 ${combo.id}`,
      occasion: "通勤/日常",
      whyGood: `综合分 ${combo.scores.overall}，季节与可穿性较稳定。`,
      whyNotGood: "色彩层次和风格记忆点仍可增强。",
      improvement: "加入一件高质感外层或替换更契合色系的鞋履。"
    }))
  };
}

export async function analyzeWardrobe(params: { seasonMode: SeasonMode; forceRefresh?: boolean }) {
  const garments = await prisma.garment.findMany({
    where: {
      status: GarmentStatus.ready,
      preference: { not: "never" }
    },
    orderBy: { createdAt: "desc" }
  });

  if (garments.length === 0) {
    throw new Error("没有可分析衣物，请先上传或添加基础款。");
  }

  const wardrobeHash = buildWardrobeHash(garments, params.seasonMode);

  if (!params.forceRefresh) {
    const cached = await prisma.wardrobeAnalysisCache.findUnique({
      where: {
        seasonMode_wardrobeHash: {
          seasonMode: params.seasonMode,
          wardrobeHash
        }
      }
    });

    if (cached && isWardrobeAnalysisResult(cached.resultJson)) {
      const payload = cached.resultJson as WardrobeAnalysisResult;
      return {
        ...payload,
        cached: true,
        wardrobeHash
      };
    }
  }

  const combos = buildCombos(garments, params.seasonMode);
  if (combos.length === 0) {
    throw new Error("当前衣橱在该季节下无法形成可用组合，请补充分类单品。");
  }

  const wardrobeSummary = garments
    .map((item) => {
      const seasons = Array.isArray(item.seasonTagsJson) ? item.seasonTagsJson.join(",") : "";
      return `id=${item.id};name=${item.name};major=${majorOf(item)};sub=${item.subCategory};color=${item.colorFamily};thickness=${item.thicknessLevel};style=${item.styleLabel};isBasic=${item.isBasic};pref=${item.preference};seasons=${seasons}`;
    })
    .join("\n");

  const combosSummary = combos
    .slice(0, 12)
    .map((combo) => {
      const items = combo.items.map((item) => `${item.name}(${item.majorCategory})`).join(" + ");
      return `${combo.id};overall=${combo.scores.overall};items=${items}`;
    })
    .join("\n");

  let audit: WardrobeAudit = fallbackAudit(params.seasonMode, combos);

  if (hasGeminiKey()) {
    try {
      const timedAudit = Promise.race([
        getGeminiService().auditWardrobeCombinations({
          seasonMode: params.seasonMode,
          wardrobeSummary,
          combosSummary
        }),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("audit-timeout")), 22000);
        })
      ]);
      audit = await timedAudit;
    } catch {
      audit = fallbackAudit(params.seasonMode, combos);
    }
  }

  const majorStats = byCount(garments.map((item) => majorOf(item)));
  const colorStats = byCount(garments.map((item) => item.colorFamily ?? "other"));
  const styleStats = byCount(garments.map((item) => item.styleLabel ?? "casual"));

  const comboInsightMap = new Map(audit.comboInsights.map((item) => [item.comboId, item]));

  const result: WardrobeAnalysisResult = {
    seasonMode: params.seasonMode,
    generatedAt: new Date().toISOString(),
    wardrobeHash,
    cached: false,
    profile: {
      totalItems: garments.length,
      basicItems: garments.filter((item) => item.isBasic).length,
      majorStats,
      colorStats,
      styleStats
    },
    analysis: {
      wardrobeStyleSummary: audit.wardrobeStyleSummary,
      styleArchetypes: audit.styleArchetypes,
      keyStrengths: audit.keyStrengths,
      riskPoints: audit.riskPoints,
      missingBasics: audit.missingBasics,
      seasonAdvice: audit.seasonAdvice
    },
    combos: combos.slice(0, 18).map((combo) => ({
      ...combo,
      insight: comboInsightMap.get(combo.id) ?? null
    }))
  };

  await prisma.wardrobeAnalysisCache.upsert({
    where: {
      seasonMode_wardrobeHash: {
        seasonMode: params.seasonMode,
        wardrobeHash
      }
    },
    create: {
      seasonMode: params.seasonMode,
      wardrobeHash,
      resultJson: result
    },
    update: {
      resultJson: result
    }
  });

  return result;
}
