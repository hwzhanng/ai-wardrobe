import path from "node:path";
import { rm } from "node:fs/promises";
import sharp from "sharp";
import {
  GarmentColorFamily,
  GarmentMajorCategory,
  GarmentPreference,
  GarmentStatus,
  GarmentStyle,
  JobType,
  SourceType
} from "@prisma/client";
import { createJob, enqueueJob } from "@/lib/job-queue";
import { prisma } from "@/lib/prisma";
import { absoluteStoragePath, readStorageFile, storeBuffer } from "@/lib/storage";
import {
  clampThickness,
  inferColorFamily,
  inferMajorCategory,
  inferStyle,
  inferSubCategory,
  normalizeSeasonTags
} from "@/lib/taxonomy";
import { getGeminiService } from "@/services/gemini-client";

export type BasicPresetCode =
  | "basic_white_short_tee"
  | "basic_black_short_tee"
  | "basic_white_long_inner"
  | "basic_black_long_inner"
  | "basic_thermal_pants_light"
  | "basic_thermal_pants_warm";

type BasicPreset = {
  code: BasicPresetCode;
  name: string;
  majorCategory: GarmentMajorCategory;
  subCategory: string;
  colorFamily: GarmentColorFamily;
  colorPrimary: string;
  styleLabel: GarmentStyle;
  thicknessLevel: number;
  seasonTags: Array<"spring" | "summer" | "autumn" | "winter">;
  pattern: string;
  material: string;
  warmthScore: number;
  formality: number;
  styleTags: string[];
  analysisText: string;
  silhouette: "short_top" | "long_top" | "pants";
  colorHex: string;
};

const BASIC_PRESETS: BasicPreset[] = [
  {
    code: "basic_white_short_tee",
    name: "白色基础短袖",
    majorCategory: "top",
    subCategory: "tshirt",
    colorFamily: "white_beige",
    colorPrimary: "white",
    styleLabel: "minimal",
    thicknessLevel: 1,
    seasonTags: ["spring", "summer"],
    pattern: "plain",
    material: "cotton",
    warmthScore: 18,
    formality: 1,
    styleTags: ["basic", "minimal", "daily"],
    analysisText: "基础白色短袖，适合高频内搭或单穿。",
    silhouette: "short_top",
    colorHex: "#f7f7f7"
  },
  {
    code: "basic_black_short_tee",
    name: "黑色基础短袖",
    majorCategory: "top",
    subCategory: "tshirt",
    colorFamily: "black_gray",
    colorPrimary: "black",
    styleLabel: "minimal",
    thicknessLevel: 1,
    seasonTags: ["spring", "summer", "autumn"],
    pattern: "plain",
    material: "cotton",
    warmthScore: 20,
    formality: 1,
    styleTags: ["basic", "minimal", "daily"],
    analysisText: "基础黑色短袖，适合高频内搭或单穿。",
    silhouette: "short_top",
    colorHex: "#1b1b1f"
  },
  {
    code: "basic_white_long_inner",
    name: "白色长袖内衣",
    majorCategory: "top",
    subCategory: "other_top",
    colorFamily: "white_beige",
    colorPrimary: "white",
    styleLabel: "minimal",
    thicknessLevel: 2,
    seasonTags: ["autumn", "winter", "spring"],
    pattern: "plain",
    material: "cotton blend",
    warmthScore: 38,
    formality: 1,
    styleTags: ["basic", "layering", "inner"],
    analysisText: "基础白色长袖内层，适合叠穿打底。",
    silhouette: "long_top",
    colorHex: "#f2f2f2"
  },
  {
    code: "basic_black_long_inner",
    name: "黑色长袖内衣",
    majorCategory: "top",
    subCategory: "other_top",
    colorFamily: "black_gray",
    colorPrimary: "black",
    styleLabel: "minimal",
    thicknessLevel: 2,
    seasonTags: ["autumn", "winter", "spring"],
    pattern: "plain",
    material: "cotton blend",
    warmthScore: 40,
    formality: 1,
    styleTags: ["basic", "layering", "inner"],
    analysisText: "基础黑色长袖内层，适合叠穿打底。",
    silhouette: "long_top",
    colorHex: "#1d2024"
  },
  {
    code: "basic_thermal_pants_light",
    name: "秋裤（薄）",
    majorCategory: "bottom",
    subCategory: "other_bottom",
    colorFamily: "white_beige",
    colorPrimary: "light gray",
    styleLabel: "minimal",
    thicknessLevel: 2,
    seasonTags: ["autumn", "winter", "spring"],
    pattern: "plain",
    material: "thermal knit",
    warmthScore: 42,
    formality: 1,
    styleTags: ["basic", "inner", "thermal"],
    analysisText: "薄款秋裤，适合低温时作为内层。",
    silhouette: "pants",
    colorHex: "#d9dbe0"
  },
  {
    code: "basic_thermal_pants_warm",
    name: "秋裤（厚）",
    majorCategory: "bottom",
    subCategory: "other_bottom",
    colorFamily: "black_gray",
    colorPrimary: "charcoal",
    styleLabel: "minimal",
    thicknessLevel: 4,
    seasonTags: ["winter"],
    pattern: "plain",
    material: "thick thermal knit",
    warmthScore: 72,
    formality: 1,
    styleTags: ["basic", "inner", "thermal", "winter"],
    analysisText: "厚款秋裤，适合寒冷天气保暖内层。",
    silhouette: "pants",
    colorHex: "#2a2d34"
  }
];

function parseSourceType(value: string | null): SourceType {
  if (value === "merchant_photo") return SourceType.merchant_photo;
  return SourceType.user_photo;
}

function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

function toChineseError(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error ?? "未知错误");
  const text = raw.toLowerCase();
  if (text.includes("api key") || text.includes("permission") || text.includes("unauthorized")) {
    return "Gemini API Key 无效或未授权。";
  }
  if (text.includes("quota") || text.includes("429") || text.includes("rate") || text.includes("resource exhausted")) {
    return "调用频率或额度已达上限，请稍后重试。";
  }
  if (text.includes("timeout")) {
    return "处理超时，请重试或更换更清晰的图片。";
  }
  if (text.includes("no image") || text.includes("image data")) {
    return "模型未返回可用图片，请重试。";
  }
  if (text.includes("json") || text.includes("parse")) {
    return "AI 返回格式异常，请重试。";
  }
  return raw;
}

function estimateSecondsRemaining(progress: number, status: GarmentStatus) {
  if (status === GarmentStatus.ready) return 0;
  if (status === GarmentStatus.failed) return 0;
  const total = 160;
  const elapsed = Math.round((Math.max(0, Math.min(progress, 100)) / 100) * total);
  return Math.max(15, total - elapsed);
}

function jsonIdArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

function mapAnalysisToFields(analysis: {
  category: string;
  subCategory?: string;
  colorPrimary: string;
  colorPalette: string[];
  styleTags: string[];
  seasonTags: string[];
  thicknessLevel: number;
  pattern?: string;
  material?: string;
  warmthScore: number;
  formality: number;
  analysisText: string;
  isBasicCandidate?: boolean;
  basicReason?: string;
}) {
  const majorCategory = inferMajorCategory(analysis.category, analysis.subCategory);
  const subCategory = inferSubCategory(majorCategory, analysis.category, analysis.subCategory);
  const colorFamily = inferColorFamily(analysis.colorPrimary, analysis.colorPalette);
  const styleLabel = inferStyle(analysis.styleTags, analysis.analysisText);
  const thicknessLevel = clampThickness(analysis.thicknessLevel);
  const seasonTags = normalizeSeasonTags(analysis.seasonTags);
  const basicByTag = analysis.styleTags.some((item) => /basic|base|inner|essential/i.test(item));
  const isBasic = Boolean(analysis.isBasicCandidate || basicByTag);

  return {
    category: majorCategory,
    subCategory,
    majorCategory,
    colorFamily,
    styleLabel,
    colorPrimary: analysis.colorPrimary,
    colorPaletteJson: analysis.colorPalette,
    pattern: analysis.pattern,
    material: analysis.material,
    thicknessLevel,
    seasonTagsJson: seasonTags,
    styleTagsJson: analysis.styleTags,
    warmthScore: analysis.warmthScore,
    formality: analysis.formality,
    analysisText: isBasic && analysis.basicReason ? `${analysis.analysisText}\n基础款判断：${analysis.basicReason}` : analysis.analysisText,
    isBasic,
    basicCode: null as string | null
  };
}

function getBasicPreset(code: string | null) {
  if (!code) return null;
  return BASIC_PRESETS.find((item) => item.code === code) ?? null;
}

function basicSvg(preset: BasicPreset) {
  const common = `<defs><linearGradient id="bg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#f7f4ef"/><stop offset="100%" stop-color="#ece5db"/></linearGradient></defs><rect x="0" y="0" width="1200" height="1600" fill="url(#bg)"/><rect x="260" y="180" width="680" height="1240" rx="54" ry="54" fill="#ffffff" fill-opacity="0.58"/><rect x="260" y="180" width="680" height="1240" rx="54" ry="54" fill="none" stroke="#d3cabf" stroke-width="4"/>`;

  let garment = "";
  if (preset.silhouette === "short_top") {
    garment = `<path d="M378 456 L488 352 L712 352 L822 456 L760 590 L708 556 L708 1020 L492 1020 L492 556 L440 590 Z" fill="${preset.colorHex}" stroke="#41454d" stroke-width="6"/>`;
  } else if (preset.silhouette === "long_top") {
    garment = `<path d="M378 444 L482 352 L718 352 L822 444 L792 744 L706 728 L706 1042 L494 1042 L494 728 L408 744 Z" fill="${preset.colorHex}" stroke="#41454d" stroke-width="6"/>`;
  } else {
    garment = `<path d="M472 334 L728 334 L774 1126 L648 1126 L620 670 L580 670 L552 1126 L426 1126 Z" fill="${preset.colorHex}" stroke="#41454d" stroke-width="6"/>`;
  }

  const text = `<text x="600" y="1278" text-anchor="middle" font-size="46" fill="#3b4554" font-family="Arial, sans-serif">${preset.name}</text>`;
  return `<svg width="1200" height="1600" viewBox="0 0 1200 1600" xmlns="http://www.w3.org/2000/svg">${common}${garment}${text}</svg>`;
}

async function renderBasicImage(preset: BasicPreset) {
  const svg = basicSvg(preset);
  return sharp(Buffer.from(svg)).png({ quality: 96 }).toBuffer();
}

async function addBasicPresetGarment(formData: FormData, preset: BasicPreset) {
  const customName = String(formData.get("name") ?? "").trim();
  const name = customName || preset.name;
  const sourceType = parseSourceType((formData.get("sourceType") as string | null) ?? null);

  const buffer = await renderBasicImage(preset);
  const originalImagePath = await storeBuffer("garments", buffer, "image/png", "basic");
  const normalizedImagePath = await storeBuffer("normalized", buffer, "image/png", "basic");

  const garment = await prisma.garment.create({
    data: {
      name,
      sourceType,
      category: preset.majorCategory,
      subCategory: preset.subCategory,
      majorCategory: preset.majorCategory,
      colorFamily: preset.colorFamily,
      styleLabel: preset.styleLabel,
      isBasic: true,
      basicCode: preset.code,
      colorPrimary: preset.colorPrimary,
      colorPaletteJson: [preset.colorPrimary],
      pattern: preset.pattern,
      material: preset.material,
      thicknessLevel: preset.thicknessLevel,
      seasonTagsJson: preset.seasonTags,
      styleTagsJson: preset.styleTags,
      warmthScore: preset.warmthScore,
      formality: preset.formality,
      originalImagePath,
      normalizedImagePath,
      analysisText: preset.analysisText,
      status: GarmentStatus.ready,
      processingStage: "done",
      processingProgress: 100,
      failureReason: null
    }
  });

  return { garmentId: garment.id, jobId: null };
}

export async function uploadGarmentFromForm(formData: FormData) {
  const preset = getBasicPreset(String(formData.get("basicPresetCode") ?? "") || null);
  if (preset) {
    return addBasicPresetGarment(formData, preset);
  }

  const defaultName = "未命名衣物";
  const name = String(formData.get("name") ?? defaultName).trim() || defaultName;
  const sourceType = parseSourceType((formData.get("sourceType") as string | null) ?? null);
  const file = formData.get("file");

  if (!(file instanceof File)) {
    throw new Error("缺少 file 字段。若添加基础款，请选择基础款选项。");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("仅支持图片上传。");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const originalImagePath = await storeBuffer("garments", buffer, file.type, "garment");

  const garment = await prisma.garment.create({
    data: {
      name,
      sourceType,
      originalImagePath,
      status: GarmentStatus.draft,
      isBasic: false,
      basicCode: null,
      processingStage: "queued",
      processingProgress: 5,
      failureReason: null
    }
  });

  const job = await createJob(JobType.garment_analyze, { garmentId: garment.id });
  enqueueJob(job.id, async () => {
    try {
      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          status: GarmentStatus.draft,
          processingStage: "analyzing",
          processingProgress: 28,
          failureReason: null
        }
      });

      const gemini = getGeminiService();
      const absoluteOriginal = absoluteStoragePath(originalImagePath);
      const analysis = await gemini.analyzeGarment(absoluteOriginal, file.type, name);

      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          ...mapAnalysisToFields(analysis),
          processingStage: "normalizing",
          processingProgress: 70
        }
      });

      const normalize = await gemini.normalizeGarmentImage(absoluteOriginal, file.type, analysis);
      const normalizedImagePath = await storeBuffer("normalized", normalize.imageBuffer, normalize.mimeType, "normalized");

      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          normalizedImagePath,
          status: GarmentStatus.ready,
          processingStage: "done",
          processingProgress: 100,
          failureReason: null
        }
      });

      return {
        garmentId: garment.id,
        normalizedImagePath,
        fallbackUsed: normalize.fallbackUsed
      };
    } catch (error) {
      const message = toChineseError(error);
      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          status: GarmentStatus.failed,
          processingStage: "failed",
          processingProgress: 100,
          failureReason: message
        }
      });
      throw new Error(message);
    }
  });

  return { garmentId: garment.id, jobId: job.id };
}

export async function reprocessGarment(garmentId: string) {
  const garment = await prisma.garment.findUnique({ where: { id: garmentId } });
  if (!garment) {
    throw new Error("衣物不存在。");
  }

  if (garment.isBasic && garment.basicCode) {
    await prisma.garment.update({
      where: { id: garment.id },
      data: {
        status: GarmentStatus.ready,
        processingStage: "done",
        processingProgress: 100,
        failureReason: null
      }
    });
    return { garmentId: garment.id, jobId: null };
  }

  const mimeType = mimeFromPath(garment.originalImagePath);
  const absoluteOriginal = absoluteStoragePath(garment.originalImagePath);
  const job = await createJob(JobType.garment_analyze, { garmentId: garment.id, retry: true });

  await prisma.garment.update({
    where: { id: garment.id },
    data: {
      status: GarmentStatus.draft,
      processingStage: "queued",
      processingProgress: 8,
      failureReason: null
    }
  });

  enqueueJob(job.id, async () => {
    try {
      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          status: GarmentStatus.draft,
          processingStage: "analyzing",
          processingProgress: 30,
          failureReason: null
        }
      });

      const gemini = getGeminiService();
      const analysis = await gemini.analyzeGarment(absoluteOriginal, mimeType, garment.name);

      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          ...mapAnalysisToFields(analysis),
          processingStage: "normalizing",
          processingProgress: 72
        }
      });

      const normalize = await gemini.normalizeGarmentImage(absoluteOriginal, mimeType, analysis);
      const normalizedImagePath = await storeBuffer("normalized", normalize.imageBuffer, normalize.mimeType, "normalized");

      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          normalizedImagePath,
          status: GarmentStatus.ready,
          processingStage: "done",
          processingProgress: 100,
          failureReason: null
        }
      });

      return {
        garmentId: garment.id,
        normalizedImagePath,
        fallbackUsed: normalize.fallbackUsed
      };
    } catch (error) {
      const message = toChineseError(error);
      await prisma.garment.update({
        where: { id: garment.id },
        data: {
          status: GarmentStatus.failed,
          processingStage: "failed",
          processingProgress: 100,
          failureReason: message
        }
      });
      throw new Error(message);
    }
  });

  return { garmentId: garment.id, jobId: job.id };
}

export async function listGarments(filters: {
  majorCategory?: GarmentMajorCategory;
  subCategory?: string;
  season?: string;
  colorFamily?: GarmentColorFamily;
  status?: GarmentStatus;
  sourceType?: SourceType;
  preference?: GarmentPreference;
}) {
  const garments = await prisma.garment.findMany({
    orderBy: { createdAt: "desc" },
    where: {
      ...(filters.subCategory ? { subCategory: filters.subCategory } : {}),
      ...(filters.colorFamily ? { colorFamily: filters.colorFamily } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.sourceType ? { sourceType: filters.sourceType } : {}),
      ...(filters.preference ? { preference: filters.preference } : {})
    }
  });

  return garments
    .filter((garment) => {
      const majorCategory = garment.majorCategory ?? inferMajorCategory(garment.category, garment.subCategory);
      if (filters.majorCategory && majorCategory !== filters.majorCategory) {
        return false;
      }
      if (filters.season) {
        const seasonTags = (garment.seasonTagsJson as string[] | null) ?? [];
        return seasonTags.includes(filters.season);
      }
      return true;
    })
    .map((garment) => ({
      ...garment,
      estimatedSecondsRemaining: estimateSecondsRemaining(garment.processingProgress, garment.status)
    }));
}

export async function confirmGarment(
  garmentId: string,
  data: {
    majorCategory?: GarmentMajorCategory;
    subCategory?: string;
    thicknessLevel?: number;
    seasonTags?: string[];
    colorFamily?: GarmentColorFamily;
    styleLabel?: GarmentStyle;
    isBasic?: boolean;
  }
) {
  const garment = await prisma.garment.findUnique({ where: { id: garmentId } });
  if (!garment) {
    throw new Error("衣物不存在。");
  }

  return prisma.garment.update({
    where: { id: garmentId },
    data: {
      category: data.majorCategory ?? garment.category,
      majorCategory: data.majorCategory ?? garment.majorCategory,
      subCategory: data.subCategory ?? garment.subCategory,
      thicknessLevel: typeof data.thicknessLevel === "number" ? clampThickness(data.thicknessLevel) : garment.thicknessLevel,
      seasonTagsJson: data.seasonTags ? normalizeSeasonTags(data.seasonTags) : ((garment.seasonTagsJson as string[] | null) ?? []),
      colorFamily: data.colorFamily ?? garment.colorFamily,
      styleLabel: data.styleLabel ?? garment.styleLabel,
      isBasic: typeof data.isBasic === "boolean" ? data.isBasic : garment.isBasic,
      basicCode: typeof data.isBasic === "boolean" && !data.isBasic ? null : garment.basicCode,
      status: garment.normalizedImagePath ? GarmentStatus.ready : garment.status,
      failureReason: null
    }
  });
}

export async function updateGarmentPreference(garmentId: string, preference: GarmentPreference) {
  const garment = await prisma.garment.findUnique({ where: { id: garmentId } });
  if (!garment) {
    throw new Error("衣物不存在。");
  }
  return prisma.garment.update({
    where: { id: garmentId },
    data: { preference }
  });
}

async function removeStorageImage(relativePath: string | null) {
  if (!relativePath) return;
  if (!/^(garments|normalized|outfits|inspirations)\//.test(relativePath)) return;
  const absolutePath = absoluteStoragePath(relativePath);
  await rm(absolutePath, { force: true }).catch(() => undefined);
}
export async function deleteGarment(garmentId: string) {
  const garment = await prisma.garment.findUnique({ where: { id: garmentId } });
  if (!garment) {
    throw new Error("衣物不存在。");
  }

  const cleanup = await prisma.$transaction(async (tx) => {
    await tx.garment.delete({ where: { id: garmentId } });

    const remainingGarments = await tx.garment.findMany({ select: { id: true } });
    const remainingGarmentSet = new Set(remainingGarments.map((item) => item.id));

    const allOutfits = await tx.outfit.findMany({
      select: { id: true, garmentIdsJson: true, renderedImagePath: true }
    });
    const invalidOutfits = allOutfits.filter((item) => jsonIdArray(item.garmentIdsJson).some((id) => !remainingGarmentSet.has(id)));
    const invalidOutfitIds = invalidOutfits.map((item) => item.id);

    if (invalidOutfitIds.length > 0) {
      await tx.outfit.deleteMany({ where: { id: { in: invalidOutfitIds } } });
      await tx.inspirationLook.updateMany({
        where: { mimicOutfitId: { in: invalidOutfitIds } },
        data: { mimicOutfitId: null }
      });
    }

    const inspirations = await tx.inspirationLook.findMany({
      select: { id: true, matchedGarmentIdsJson: true }
    });
    for (const item of inspirations) {
      const ids = jsonIdArray(item.matchedGarmentIdsJson);
      const nextIds = ids.filter((id) => remainingGarmentSet.has(id));
      if (nextIds.length === ids.length) continue;
      await tx.inspirationLook.update({
        where: { id: item.id },
        data: { matchedGarmentIdsJson: nextIds }
      });
    }

    // 衣橱变化后清空分析缓存，避免出现过时组合。
    await tx.wardrobeAnalysisCache.deleteMany();

    return {
      invalidOutfitPaths: invalidOutfits.map((item) => item.renderedImagePath).filter((item): item is string => Boolean(item))
    };
  });

  await Promise.all([
    removeStorageImage(garment.originalImagePath),
    garment.normalizedImagePath !== garment.originalImagePath
      ? removeStorageImage(garment.normalizedImagePath)
      : Promise.resolve(),
    ...cleanup.invalidOutfitPaths.map((path) => removeStorageImage(path))
  ]);

  return { ok: true, id: garmentId };
}
export async function readImageAsMime(relativePath: string) {
  const buffer = await readStorageFile(relativePath);
  const mimeType = mimeFromPath(relativePath);
  return { buffer, mimeType };
}

export function listBasicPresets() {
  return BASIC_PRESETS.map((item) => ({
    code: item.code,
    name: item.name,
    majorCategory: item.majorCategory,
    subCategory: item.subCategory,
    colorFamily: item.colorFamily,
    styleLabel: item.styleLabel,
    thicknessLevel: item.thicknessLevel,
    seasonTags: item.seasonTags,
    analysisText: item.analysisText
  }));
}

export function safeGarmentEnums() {
  return {
    majorCategory: Object.values(GarmentMajorCategory),
    colorFamily: Object.values(GarmentColorFamily),
    styleLabel: Object.values(GarmentStyle),
    preference: Object.values(GarmentPreference)
  };
}



