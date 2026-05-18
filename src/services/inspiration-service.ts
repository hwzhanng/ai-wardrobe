import type { Garment } from "@prisma/client";
import { rm } from "node:fs/promises";
import { GarmentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { absoluteStoragePath, storeBuffer } from "@/lib/storage";
import { fetchWeatherSnapshot } from "@/lib/weather";
import { getGeminiService } from "@/services/gemini-client";

const MANNEQUIN_PROFILE =
  "adult male mannequin baseline, 182cm height, 75kg weight, slim-athletic proportions, neutral ivory tone, no facial details";

function fileMimeFromPath(filePath: string): string {
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) return "image/jpeg";
  if (filePath.endsWith(".webp")) return "image/webp";
  return "image/png";
}

function scoreGarmentForInspiration(garment: Garment, colors: string[], styleText: string): number {
  let score = 0;
  const palette = ((garment.colorPaletteJson as string[] | null) ?? []).map((item) => item.toLowerCase());
  const primary = (garment.colorPrimary ?? "").toLowerCase();
  for (const color of colors) {
    const c = color.toLowerCase();
    if (primary.includes(c)) score += 3;
    if (palette.some((item) => item.includes(c))) score += 2;
  }

  const styleTags = ((garment.styleTagsJson as string[] | null) ?? []).map((item) => item.toLowerCase());
  const styleLower = styleText.toLowerCase();
  for (const tag of styleTags) {
    if (tag && styleLower.includes(tag)) score += 2;
  }

  if (garment.preference === "like") score += 2;
  if (garment.preference === "dislike") score -= 2;
  if (garment.preference === "never") score -= 999;
  return score;
}

export async function processInspirationUpload(formData: FormData) {
  const defaultTitle = "博主穿搭";
  const title = String(formData.get("title") ?? defaultTitle).trim() || defaultTitle;
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new Error("缺少 file 字段。");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("仅支持图片上传。");
  }

  const imagePath = await storeBuffer("inspirations", Buffer.from(await file.arrayBuffer()), file.type, "inspiration");
  const gemini = getGeminiService();
  const analysis = await gemini.analyzeInspiration(absoluteStoragePath(imagePath), file.type);

  const readyGarments = await prisma.garment.findMany({
    where: { status: GarmentStatus.ready, preference: { not: "never" } },
    orderBy: { createdAt: "desc" }
  });

  if (readyGarments.length === 0) {
    const inspirationOnly = await prisma.inspirationLook.create({
      data: {
        title: analysis.title || title,
        imagePath,
        colorAnalysisJson: {
          dominantColors: analysis.dominantColors,
          accentColors: analysis.accentColors,
          colorRelations: analysis.colorRelations
        },
        styleAnalysisText: analysis.styleAnalysisText,
        matchedGarmentIdsJson: []
      }
    });

    return {
      inspirationId: inspirationOnly.id,
      colorAnalysis: inspirationOnly.colorAnalysisJson,
      styleAnalysis: inspirationOnly.styleAnalysisText,
      mimicOutfitId: null
    };
  }

  const ranked = readyGarments
    .map((garment) => ({
      garment,
      score: scoreGarmentForInspiration(
        garment,
        [...analysis.dominantColors, ...analysis.accentColors],
        `${analysis.styleAnalysisText} ${analysis.mimicStrategy}`
      )
    }))
    .sort((a, b) => b.score - a.score);

  const selected = ranked
    .filter((item) => item.score > -800)
    .slice(0, Math.min(4, ranked.length))
    .map((item) => item.garment);

  if (selected.length === 0) {
    const inspirationOnly = await prisma.inspirationLook.create({
      data: {
        title: analysis.title || title,
        imagePath,
        colorAnalysisJson: {
          dominantColors: analysis.dominantColors,
          accentColors: analysis.accentColors,
          colorRelations: analysis.colorRelations
        },
        styleAnalysisText: analysis.styleAnalysisText,
        matchedGarmentIdsJson: []
      }
    });

    return {
      inspirationId: inspirationOnly.id,
      colorAnalysis: inspirationOnly.colorAnalysisJson,
      styleAnalysis: inspirationOnly.styleAnalysisText,
      mimicOutfitId: null
    };
  }

  const render = await gemini.renderOutfit({
    garments: selected.map((garment) => {
      const relativeImage = garment.normalizedImagePath ?? garment.originalImagePath;
      return {
        imagePath: absoluteStoragePath(relativeImage),
        mimeType: fileMimeFromPath(relativeImage),
        name: garment.name
      };
    }),
    prompt: [
      "Create one inspired menswear outfit image from provided garments.",
      `Mannequin profile (must stay consistent): ${MANNEQUIN_PROFILE}.`,
      "Pose and body: front-facing full-body, neutral stance, natural limb proportions.",
      "Rendering quality: realistic fabric texture, correct layer occlusion, no distortions.",
      "Style target: imitate inspiration vibe while keeping practical real-world wearability.",
      "Framing: full body centered, portrait orientation optimized for 3:4.",
      "Background: clean premium studio backdrop, no props, no text watermark.",
      "Restriction: only use supplied garments and avoid adding non-provided pieces.",
      `Allowed garments only: ${selected.map((item) => item.name).join(", ")}`,
      `Dominant colors: ${analysis.dominantColors.join(", ")}`,
      `Accent colors: ${analysis.accentColors.join(", ")}`,
      `Color relationship: ${analysis.colorRelations}`,
      `Style notes: ${analysis.styleAnalysisText}`,
      `Mimic strategy: ${analysis.mimicStrategy}`
    ].join("\n")
  });

  const renderedImagePath = await storeBuffer("outfits", render.imageBuffer, render.mimeType, "mimic");
  const guard = await gemini.validateRenderedOutfit({
    outfitImagePath: absoluteStoragePath(renderedImagePath),
    mimeType: fileMimeFromPath(renderedImagePath),
    providedGarmentNames: selected.map((item) => item.name)
  });
  if (!guard.hasOnlyProvidedGarments) {
    await rm(absoluteStoragePath(renderedImagePath), { force: true }).catch(() => undefined);
    throw new Error(`复刻结果出现未提供单品，已拦截。${guard.reason}`);
  }
  const weather = await fetchWeatherSnapshot();
  const evaluation = await gemini.evaluateOutfit({
    outfitImagePath: absoluteStoragePath(renderedImagePath),
    mimeType: fileMimeFromPath(renderedImagePath),
    weatherText: `city=${weather.location.city}, temperature=${weather.temperatureC}C, apparent=${weather.apparentTemperatureC}C`,
    logicText: analysis.mimicStrategy
  });

  const outfit = await prisma.outfit.create({
    data: {
      name: `复刻-${analysis.title || title}`,
      garmentIdsJson: selected.map((item) => item.id),
      logicText: analysis.mimicStrategy,
      renderedImagePath,
      seasonFitScore: evaluation.seasonFitScore,
      colorHarmonyScore: evaluation.colorHarmonyScore,
      wearabilityScore: evaluation.wearabilityScore,
      practicalityScore: evaluation.practicalityScore,
      overallScore: evaluation.overallScore,
      evaluationText: evaluation.evaluationText,
      wearableReasonsJson: evaluation.wearableReasons,
      weakReasonsJson: evaluation.weakReasons,
      missingItemsJson: evaluation.missingItems
    }
  });

  const inspiration = await prisma.inspirationLook.create({
    data: {
      title: analysis.title || title,
      imagePath,
      colorAnalysisJson: {
        dominantColors: analysis.dominantColors,
        accentColors: analysis.accentColors,
        colorRelations: analysis.colorRelations
      },
      styleAnalysisText: analysis.styleAnalysisText,
      matchedGarmentIdsJson: selected.map((item) => item.id),
      mimicOutfitId: outfit.id
    }
  });

  return {
    inspirationId: inspiration.id,
    colorAnalysis: inspiration.colorAnalysisJson,
    styleAnalysis: inspiration.styleAnalysisText,
    mimicOutfitId: outfit.id
  };
}

export async function listInspirations() {
  return prisma.inspirationLook.findMany({ orderBy: { createdAt: "desc" } });
}


