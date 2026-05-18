import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { GoogleGenAI, createPartFromUri, type Content, type GenerateContentResponse } from "@google/genai";
import type { Garment } from "@prisma/client";
import { getEnv, requireGeminiKey } from "@/lib/env";
import { toPortraitFrame } from "@/lib/image";
import { parseModelJson } from "@/lib/json";
import {
  garmentAnalysisSchema,
  inspirationAnalysisSchema,
  outfitEvaluationSchema,
  outfitRenderGuardSchema,
  outfitSelectionSchema,
  wardrobeAuditSchema,
  type GarmentAnalysis,
  type InspirationAnalysis,
  type OutfitEvaluation,
  type OutfitRenderGuard,
  type OutfitSelection,
  type WardrobeAudit
} from "@/types/ai";

const jsonSchemaGarment = {
  type: "object",
  properties: {
    category: { type: "string" },
    subCategory: { type: "string" },
    colorPrimary: { type: "string" },
    colorPalette: { type: "array", items: { type: "string" } },
    pattern: { type: "string" },
    material: { type: "string" },
    thicknessLevel: { type: "integer", minimum: 1, maximum: 5 },
    seasonTags: { type: "array", items: { type: "string", enum: ["spring", "summer", "autumn", "winter"] } },
    styleTags: { type: "array", items: { type: "string" } },
    warmthScore: { type: "integer", minimum: 1, maximum: 100 },
    formality: { type: "integer", minimum: 1, maximum: 5 },
    analysisText: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    isBasicCandidate: { type: "boolean" },
    basicReason: { type: "string" }
  },
  required: ["category", "colorPrimary", "thicknessLevel", "seasonTags", "styleTags", "analysisText", "isBasicCandidate", "basicReason"]
};

const jsonSchemaSelection = {
  type: "object",
  properties: {
    name: { type: "string" },
    selectedGarmentIds: { type: "array", items: { type: "string" }, minItems: 1 },
    logicText: { type: "string" },
    styleHint: { type: "string" },
    layerPlan: { type: "array", items: { type: "string" } },
    mustHaveCategories: { type: "array", items: { type: "string" } }
  },
  required: ["name", "selectedGarmentIds", "logicText"]
};

const jsonSchemaEvaluation = {
  type: "object",
  properties: {
    seasonFitScore: { type: "integer", minimum: 1, maximum: 100 },
    colorHarmonyScore: { type: "integer", minimum: 1, maximum: 100 },
    wearabilityScore: { type: "integer", minimum: 1, maximum: 100 },
    practicalityScore: { type: "integer", minimum: 1, maximum: 100 },
    overallScore: { type: "integer", minimum: 1, maximum: 100 },
    evaluationText: { type: "string" },
    improvementTips: { type: "array", items: { type: "string" } },
    wearableReasons: { type: "array", items: { type: "string" } },
    weakReasons: { type: "array", items: { type: "string" } },
    missingItems: { type: "array", items: { type: "string" } }
  },
  required: [
    "seasonFitScore",
    "colorHarmonyScore",
    "wearabilityScore",
    "practicalityScore",
    "overallScore",
    "evaluationText",
    "wearableReasons",
    "weakReasons",
    "missingItems"
  ]
};

const jsonSchemaInspiration = {
  type: "object",
  properties: {
    title: { type: "string" },
    dominantColors: { type: "array", items: { type: "string" } },
    accentColors: { type: "array", items: { type: "string" } },
    colorRelations: { type: "string" },
    styleAnalysisText: { type: "string" },
    mimicStrategy: { type: "string" }
  },
  required: ["title", "dominantColors", "accentColors", "colorRelations", "styleAnalysisText", "mimicStrategy"]
};

const jsonSchemaWardrobeAudit = {
  type: "object",
  properties: {
    wardrobeStyleSummary: { type: "string" },
    styleArchetypes: { type: "array", items: { type: "string" } },
    keyStrengths: { type: "array", items: { type: "string" } },
    riskPoints: { type: "array", items: { type: "string" } },
    missingBasics: { type: "array", items: { type: "string" } },
    seasonAdvice: {
      type: "object",
      properties: {
        summer: { type: "string" },
        transition: { type: "string" },
        winter: { type: "string" }
      },
      required: ["summer", "transition", "winter"]
    },
    comboInsights: {
      type: "array",
      items: {
        type: "object",
        properties: {
          comboId: { type: "string" },
          title: { type: "string" },
          occasion: { type: "string" },
          whyGood: { type: "string" },
          whyNotGood: { type: "string" },
          improvement: { type: "string" }
        },
        required: ["comboId", "title", "occasion", "whyGood", "whyNotGood", "improvement"]
      }
    }
  },
  required: ["wardrobeStyleSummary", "styleArchetypes", "keyStrengths", "riskPoints", "missingBasics", "seasonAdvice", "comboInsights"]
};

const jsonSchemaOutfitRenderGuard = {
  type: "object",
  properties: {
    hasOnlyProvidedGarments: { type: "boolean" },
    extraItems: { type: "array", items: { type: "string" } },
    reason: { type: "string" }
  },
  required: ["hasOnlyProvidedGarments", "extraItems", "reason"]
};

interface CachedWardrobeEntry {
  name: string;
  hash: string;
  createdAt: number;
}

export interface RenderResult {
  imageBuffer: Buffer;
  mimeType: string;
  text: string;
  fallbackUsed: boolean;
}

const CJK_RE = /[\u4e00-\u9fff]/;
const LATIN_RE = /[A-Za-z]/g;

function isMostlyNonChinese(value: string) {
  const text = value.trim();
  if (text.length === 0) return true;
  const latinCount = (text.match(LATIN_RE) ?? []).length;
  const hasChinese = CJK_RE.test(text);
  if (!hasChinese && latinCount >= 3) return true;
  return hasChinese ? latinCount / Math.max(1, text.length) > 0.55 : false;
}

function normalizeChinesePunctuation(value: string) {
  return value.replace(/;/g, "；").replace(/:/g, "：").replace(/,\s*/g, "，").replace(/\s{2,}/g, " ").trim();
}

function preferChineseText(value: string | undefined, fallback: string) {
  const raw = normalizeChinesePunctuation(String(value ?? "").trim());
  if (!raw) return fallback;
  return isMostlyNonChinese(raw) ? fallback : raw;
}

function preferChineseList(values: string[] | undefined, fallback: string[]) {
  const list = (values ?? [])
    .map((item) => normalizeChinesePunctuation(item))
    .filter((item) => item.length > 0)
    .filter((item) => !isMostlyNonChinese(item));
  return list.length > 0 ? list : fallback;
}

function localizeColorTerm(value: string) {
  const raw = String(value).trim();
  if (!raw) return "";
  if (CJK_RE.test(raw)) return raw;
  const lower = raw.toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/black|charcoal|graphite/, "黑色"],
    [/white|ivory/, "白色"],
    [/grey|gray|slate/, "灰色"],
    [/blue|navy|indigo|denim/, "蓝色"],
    [/green|olive/, "绿色"],
    [/brown|khaki|camel|tan/, "棕卡其色"],
    [/red|burgundy|maroon/, "红色"],
    [/orange|rust/, "橙色"],
    [/yellow|mustard|gold/, "黄色"],
    [/purple|violet|lavender/, "紫色"],
    [/pink|rose/, "粉色"],
    [/beige|cream/, "米白色"]
  ];
  for (const [pattern, label] of rules) {
    if (pattern.test(lower)) return label;
  }
  return "其他色";
}

function localizeColorList(values: string[] | undefined, fallback: string[]) {
  const mapped = (values ?? []).map((item) => localizeColorTerm(item)).filter((item) => item.length > 0);
  const unique = Array.from(new Set(mapped));
  return unique.length > 0 ? unique : fallback;
}

class GeminiService {
  private readonly env = getEnv();
  private readonly client = new GoogleGenAI({ apiKey: requireGeminiKey() });
  private readonly uploadedFileUriByHash = new Map<string, string>();
  private wardrobeCache: CachedWardrobeEntry | null = null;

  async testConnection() {
    const response = await this.client.models.countTokens({ model: this.env.GEMINI_TEXT_MODEL, contents: "ping" });
    return {
      ok: true,
      model: this.env.GEMINI_TEXT_MODEL,
      text: `countTokens ok (${response.totalTokens ?? 0} tokens)`
    };
  }

  private extractText(response: GenerateContentResponse): string {
    if (response.text && response.text.trim().length > 0) return response.text;
    const parts = response.candidates?.[0]?.content?.parts ?? [];
    return parts
      .map((part) => part.text)
      .filter((text): text is string => Boolean(text))
      .join("\n")
      .trim();
  }

  private extractImage(response: GenerateContentResponse): { data: string; mimeType: string } | null {
    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((part) => part.inlineData?.data);
    if (!imagePart?.inlineData?.data) return null;
    return {
      data: imagePart.inlineData.data,
      mimeType: imagePart.inlineData.mimeType ?? "image/png"
    };
  }

  private async uploadFilePart(filePath: string, mimeType: string) {
    const fileBuffer = await readFile(filePath);
    const hash = createHash("sha256").update(fileBuffer).digest("hex");
    const cachedUri = this.uploadedFileUriByHash.get(hash);
    if (cachedUri) {
      return createPartFromUri(cachedUri, mimeType);
    }

    const file = await this.client.files.upload({ file: filePath, config: { mimeType } });
    if (!file.uri) {
      throw new Error("Gemini Files API 未返回可用 URI。");
    }

    this.uploadedFileUriByHash.set(hash, file.uri);
    return createPartFromUri(file.uri, mimeType);
  }

  private async generateJson<T>(params: {
    model: string;
    contents: Content[];
    responseSchema: Record<string, unknown>;
    thinkingBudget?: number;
    cachedContent?: string;
  }): Promise<T> {
    const { model, contents, responseSchema, thinkingBudget, cachedContent } = params;

    try {
      const response = await this.client.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: "application/json",
          responseSchema,
          thinkingConfig: thinkingBudget ? { thinkingBudget } : undefined,
          cachedContent
        }
      });
      return parseModelJson<T>(this.extractText(response));
    } catch (error) {
      return this.generateJsonByRestFallback<T>({
        model,
        contents,
        responseSchema,
        thinkingBudget,
        cachedContent,
        originalError: error
      });
    }
  }

  private async generateJsonByRestFallback<T>(params: {
    model: string;
    contents: Content[];
    responseSchema: Record<string, unknown>;
    thinkingBudget?: number;
    cachedContent?: string;
    originalError: unknown;
  }): Promise<T> {
    const key = requireGeminiKey();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${key}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: params.contents,
        cachedContent: params.cachedContent,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: params.responseSchema,
          thinkingConfig: params.thinkingBudget ? { thinkingBudget: params.thinkingBudget } : undefined
        }
      })
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gemini SDK 与 REST 调用均失败: ${text}. 原始错误: ${String(params.originalError)}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text).filter(Boolean).join("\n") ?? "{}";
    return parseModelJson<T>(text);
  }

  private async ensureWardrobeCache(summaryText: string): Promise<string | null> {
    const hash = createHash("sha256").update(summaryText).digest("hex");
    const now = Date.now();
    if (this.wardrobeCache && this.wardrobeCache.hash === hash && now - this.wardrobeCache.createdAt < 55 * 60 * 1000) {
      return this.wardrobeCache.name;
    }

    try {
      const cache = await this.client.caches.create({
        model: this.env.GEMINI_TEXT_MODEL,
        config: {
          displayName: `wardrobe-cache-${hash.slice(0, 8)}`,
          ttl: "3600s",
          contents: [{ role: "user", parts: [{ text: summaryText }] }]
        }
      });
      if (!cache.name) return null;
      this.wardrobeCache = { name: cache.name, hash, createdAt: now };
      return cache.name;
    } catch {
      return null;
    }
  }

  async analyzeGarment(filePath: string, mimeType: string, name: string): Promise<GarmentAnalysis> {
    const filePart = await this.uploadFilePart(filePath, mimeType);
    const payload = await this.generateJson<GarmentAnalysis>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是专业服装分析师。",
                "只返回严格 JSON，不要 Markdown，不要额外字段。",
                "分析单件衣物：类别、颜色、材质、厚薄、季节、风格与基础款判断。",
                `衣物名称参考：${name}`,
                "thicknessLevel 必须是 1-5。",
                "seasonTags 仅允许 spring/summer/autumn/winter。",
                "analysisText 与 basicReason 必须为简体中文。",
                "除枚举值和数字外，文本字段必须尽量使用简体中文。"
              ].join("\n")
            },
            filePart
          ]
        }
      ],
      responseSchema: jsonSchemaGarment,
      thinkingBudget: 512
    });

    const parsed = garmentAnalysisSchema.parse(payload);
    return {
      ...parsed,
      analysisText: preferChineseText(parsed.analysisText, "这是一件适合日常穿搭的单品，可根据季节进行组合。"),
      basicReason: preferChineseText(
        parsed.basicReason,
        parsed.isBasicCandidate ? "该单品属于高频基础款，适合长期复用。" : "该单品更偏风格款，不建议作为基础款。"
      )
    };
  }

  async normalizeGarmentImage(filePath: string, mimeType: string, analysis: GarmentAnalysis): Promise<RenderResult> {
    const filePart = await this.uploadFilePart(filePath, mimeType);
    const prompt = [
      "Create a clean wardrobe-standard product image from the source garment photo.",
      "Keep silhouette, color, material and details faithful to the source.",
      "Single garment only. No model, no mannequin, no accessories.",
      "Background must be smooth neutral studio gray.",
      "Composition target: portrait 3:4, centered garment with generous margins.",
      `Garment notes: ${analysis.analysisText}`
    ].join("\n");

    const attempt = async (model: string) => {
      const response = await this.client.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }, filePart] }],
        config: { responseModalities: ["TEXT", "IMAGE"] }
      });
      const image = this.extractImage(response);
      if (!image) throw new Error("模型未返回图片数据。");
      const framed = await toPortraitFrame(Buffer.from(image.data, "base64"), "#efebe4");
      return {
        imageBuffer: framed.buffer,
        mimeType: framed.mimeType,
        text: this.extractText(response),
        fallbackUsed: false
      } satisfies RenderResult;
    };

    try {
      return await attempt(this.env.GEMINI_IMAGE_MODEL);
    } catch {
      try {
        return await attempt(this.env.GEMINI_IMAGE_MODEL);
      } catch {
        const fallback = await attempt(this.env.GEMINI_IMAGE_FALLBACK_MODEL);
        return { ...fallback, fallbackUsed: true };
      }
    }
  }

  async planOutfitFromWardrobe(params: {
    garments: Garment[];
    weatherText: string;
    inspirationHint?: string;
    visualBoards?: Array<{ imagePath: string; mimeType: string; label: string; count: number }>;
    avoidGarmentIds?: string[];
  }): Promise<OutfitSelection> {
    const wardrobeSummary = params.garments
      .map((garment) => {
        const colors = JSON.stringify(garment.colorPaletteJson ?? []);
        const seasons = JSON.stringify(garment.seasonTagsJson ?? []);
        const styles = JSON.stringify(garment.styleTagsJson ?? []);
        return `ID=${garment.id};name=${garment.name};category=${garment.category};sub=${garment.subCategory};major=${garment.majorCategory};color=${garment.colorPrimary};colorFamily=${garment.colorFamily};palette=${colors};thickness=${garment.thicknessLevel};season=${seasons};style=${styles};isBasic=${garment.isBasic};preference=${garment.preference}`;
      })
      .join("\n");

    const cacheName = await this.ensureWardrobeCache(`Wardrobe dataset:\n${wardrobeSummary}`);
    const boardParts: Array<{ text: string } | ReturnType<typeof createPartFromUri>> = [];
    for (const board of params.visualBoards ?? []) {
      const boardPart = await this.uploadFilePart(board.imagePath, board.mimeType);
      boardParts.push({ text: `衣橱拼图：${board.label}（共 ${board.count} 件）` });
      boardParts.push(boardPart);
    }

    const payload = await this.generateJson<OutfitSelection>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是资深男士穿搭顾问。",
                "只返回严格 JSON。",
                `天气约束：${params.weatherText}`,
                params.inspirationHint ? `风格参考：${params.inspirationHint}` : "",
                params.avoidGarmentIds && params.avoidGarmentIds.length > 0
                  ? `禁止使用这些衣物 ID：${params.avoidGarmentIds.join(", ")}`
                  : "",
                "请先做文字分层规划：打底层/上装层/下装层/外套层/鞋履层（不需要的层也要说明原因）。",
                "再从给定衣物中选择一套可直接穿出门的组合，优先保证功能完整与真实可穿性。",
                "必须满足：上装+下装+鞋履；若是 onepiece，可替代上装+下装。",
                "低温场景优先外套与打底，避免评估阶段出现“缺打底/缺外套/缺鞋履”。",
                "组合件数通常 3-5 件；如需要保暖可到 6 件。",
                "selectedGarmentIds 只能使用给定衣物 ID。",
                "name、logicText、styleHint、layerPlan 输出简体中文。",
                "mustHaveCategories 用 majorCategory 名称输出，例如 top/bottom/outerwear/shoes/onepiece。"
              ]
                .filter(Boolean)
                .join("\n")
            },
            ...boardParts,
            { text: `Garment list:\n${wardrobeSummary}` }
          ]
        }
      ],
      responseSchema: jsonSchemaSelection,
      thinkingBudget: 1024,
      cachedContent: cacheName ?? undefined
    });

    const parsed = outfitSelectionSchema.parse(payload);
    return {
      ...parsed,
      name: preferChineseText(parsed.name, "今日实穿搭配"),
      logicText: preferChineseText(parsed.logicText, "根据天气优先保证可穿性与厚薄匹配，再优化颜色与风格。"),
      styleHint: parsed.styleHint ? preferChineseText(parsed.styleHint, "简洁日常，优先实穿。") : undefined,
      layerPlan: preferChineseList(parsed.layerPlan, ["先保证打底与主体层，再补足外套与鞋履。"]),
      mustHaveCategories: (parsed.mustHaveCategories ?? []).map((item) => String(item))
    };
  }

  async reviseOutfitSelection(params: {
    garments: Garment[];
    weatherText: string;
    draftSelection: OutfitSelection;
    revisionHint?: string;
  }): Promise<OutfitSelection> {
    const wardrobeSummary = params.garments
      .map((garment) => {
        const seasons = JSON.stringify(garment.seasonTagsJson ?? []);
        return `ID=${garment.id};name=${garment.name};major=${garment.majorCategory};sub=${garment.subCategory};thickness=${garment.thicknessLevel};season=${seasons};isBasic=${garment.isBasic};preference=${garment.preference}`;
      })
      .join("\n");

    const payload = await this.generateJson<OutfitSelection>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是穿搭质检顾问，负责把草案调整为“可直接穿出门”的最终方案。",
                "只返回严格 JSON。",
                `天气约束：${params.weatherText}`,
                params.revisionHint ? `修正提示：${params.revisionHint}` : "",
                `当前草案名称：${params.draftSelection.name}`,
                `当前草案单品 ID：${params.draftSelection.selectedGarmentIds.join(", ")}`,
                `当前草案逻辑：${params.draftSelection.logicText}`,
                "请检查：层次是否完整、是否缺打底/外套/鞋履、是否满足当前温度。",
                "若不完整，请直接在给定衣物中替换或补充，输出修正后的 selectedGarmentIds。",
                "必须满足：上装+下装+鞋履；若 onepiece 也必须有鞋履。"
              ]
                .filter(Boolean)
                .join("\n")
            },
            { text: `Garment list:\n${wardrobeSummary}` }
          ]
        }
      ],
      responseSchema: jsonSchemaSelection,
      thinkingBudget: 768
    });

    const parsed = outfitSelectionSchema.parse(payload);
    return {
      ...parsed,
      name: preferChineseText(parsed.name, params.draftSelection.name),
      logicText: preferChineseText(parsed.logicText, params.draftSelection.logicText),
      styleHint: parsed.styleHint ? preferChineseText(parsed.styleHint, params.draftSelection.styleHint ?? "实穿优先") : params.draftSelection.styleHint,
      layerPlan: preferChineseList(parsed.layerPlan, params.draftSelection.layerPlan ?? []),
      mustHaveCategories: (parsed.mustHaveCategories ?? []).map((item) => String(item))
    };
  }

  async renderOutfit(params: {
    garments: Array<{ imagePath: string; mimeType: string; name: string }>;
    prompt: string;
  }): Promise<RenderResult> {
    const parts: Array<{ text: string } | ReturnType<typeof createPartFromUri>> = [{ text: params.prompt }];
    for (const garment of params.garments) {
      const filePart = await this.uploadFilePart(garment.imagePath, garment.mimeType);
      parts.push({ text: `Garment: ${garment.name}` });
      parts.push(filePart);
    }

    const attempt = async (model: string) => {
      const response = await this.client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: [
                  "Generate one realistic full-body mannequin outfit composition.",
                  "Use only supplied garments; do not invent any extra item.",
                  "Keep layering, proportions and fabric behavior natural.",
                  "No duplicate limbs, no floating garment, no clipping artifacts."
                ].join("\n")
              },
              ...parts
            ]
          }
        ],
        config: { responseModalities: ["TEXT", "IMAGE"] }
      });

      const image = this.extractImage(response);
      if (!image) throw new Error("模型未返回图片数据。");
      const framed = await toPortraitFrame(Buffer.from(image.data, "base64"), "#f1ebe2");
      return {
        imageBuffer: framed.buffer,
        mimeType: framed.mimeType,
        text: this.extractText(response),
        fallbackUsed: false
      } satisfies RenderResult;
    };

    try {
      return await attempt(this.env.GEMINI_IMAGE_MODEL);
    } catch {
      try {
        return await attempt(this.env.GEMINI_IMAGE_MODEL);
      } catch {
        const fallback = await attempt(this.env.GEMINI_IMAGE_FALLBACK_MODEL);
        return { ...fallback, fallbackUsed: true };
      }
    }
  }

  async evaluateOutfit(params: {
    outfitImagePath: string;
    mimeType: string;
    weatherText: string;
    logicText: string;
  }): Promise<OutfitEvaluation> {
    const filePart = await this.uploadFilePart(params.outfitImagePath, params.mimeType);
    const payload = await this.generateJson<OutfitEvaluation>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是强调实穿性的穿搭评审。",
                "只返回严格 JSON。",
                `天气：${params.weatherText}`,
                `待评估逻辑：${params.logicText}`,
                "先评估真实可穿性，再评估配色与风格一致性。",
                "发现季节不匹配、层次冲突或功能性不足时必须扣分。",
                "evaluationText / wearableReasons / weakReasons / missingItems 必须使用中文。"
              ].join("\n")
            },
            filePart
          ]
        }
      ],
      responseSchema: jsonSchemaEvaluation,
      thinkingBudget: 768
    });

    const parsed = outfitEvaluationSchema.parse(payload);
    return {
      ...parsed,
      evaluationText: preferChineseText(parsed.evaluationText, `综合评分 ${parsed.overallScore} 分，建议先补齐关键单品再优化细节。`),
      improvementTips: preferChineseList(parsed.improvementTips, ["优先修正季节厚薄匹配，再优化配色层次。"]),
      wearableReasons: preferChineseList(parsed.wearableReasons, ["整体配色具备日常可穿性。"]),
      weakReasons: preferChineseList(parsed.weakReasons, ["部分层次与功能性仍有提升空间。"]),
      missingItems: preferChineseList(parsed.missingItems, ["可补充与当前温度匹配的外层或鞋履。"])
    };
  }

  async validateRenderedOutfit(params: {
    outfitImagePath: string;
    mimeType: string;
    providedGarmentNames: string[];
  }): Promise<OutfitRenderGuard> {
    const filePart = await this.uploadFilePart(params.outfitImagePath, params.mimeType);
    const payload = await this.generateJson<OutfitRenderGuard>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是严格的服装一致性审核员。",
                "只返回严格 JSON，不要 Markdown，不要额外字段。",
                "任务：检查图片中的穿搭是否只包含给定单品，禁止出现未提供衣物。",
                `允许单品（仅这些）：${params.providedGarmentNames.join("、")}`,
                "如果出现未提供的鞋子、外套、帽子、配饰或其他衣物，hasOnlyProvidedGarments 必须为 false。",
                "extraItems 填写检测到的额外单品名称（中文）。",
                "reason 用中文简短说明。"
              ].join("\n")
            },
            filePart
          ]
        }
      ],
      responseSchema: jsonSchemaOutfitRenderGuard,
      thinkingBudget: 384
    });

    const parsed = outfitRenderGuardSchema.parse(payload);
    return {
      ...parsed,
      extraItems: preferChineseList(parsed.extraItems, []),
      reason: preferChineseText(parsed.reason, parsed.hasOnlyProvidedGarments ? "图片中未发现额外单品。" : "检测到存在未提供单品。")
    };
  }

  async analyzeInspiration(filePath: string, mimeType: string): Promise<InspirationAnalysis> {
    const filePart = await this.uploadFilePart(filePath, mimeType);
    const payload = await this.generateJson<InspirationAnalysis>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是穿搭参考分析师。",
                "只返回严格 JSON。",
                "请分析该造型的主色、点缀色、配色关系、风格特征与复刻策略。",
                "复刻策略要说明如何用有限私人衣橱实现借鉴。",
                "title / colorRelations / styleAnalysisText / mimicStrategy 必须为简体中文。"
              ].join("\n")
            },
            filePart
          ]
        }
      ],
      responseSchema: jsonSchemaInspiration,
      thinkingBudget: 768
    });

    const parsed = inspirationAnalysisSchema.parse(payload);
    return {
      ...parsed,
      dominantColors: localizeColorList(parsed.dominantColors, ["黑色", "白色"]),
      accentColors: localizeColorList(parsed.accentColors, ["灰色"]),
      title: preferChineseText(parsed.title, "博主穿搭分析"),
      colorRelations: preferChineseText(parsed.colorRelations, "整体以基础色为主，点缀色增强层次。"),
      styleAnalysisText: preferChineseText(parsed.styleAnalysisText, "风格偏日常实穿，强调配色统一与轮廓平衡。"),
      mimicStrategy: preferChineseText(parsed.mimicStrategy, "先匹配主色和轮廓，再用基础款补齐层次，最后优化细节单品。")
    };
  }

  async auditWardrobeCombinations(params: {
    seasonMode: "summer" | "transition" | "winter";
    wardrobeSummary: string;
    combosSummary: string;
  }): Promise<WardrobeAudit> {
    const cacheName = await this.ensureWardrobeCache(`Wardrobe audit dataset:\n${params.wardrobeSummary}`);
    const payload = await this.generateJson<WardrobeAudit>({
      model: this.env.GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "你是资深男士衣橱策略顾问，目标是日常真实可穿。",
                "只返回严格 JSON。",
                `当前季节模式：${params.seasonMode}。`,
                "wardrobeStyleSummary 需简明可执行。",
                "styleArchetypes 归纳衣橱风格 DNA。",
                "riskPoints 指出重复问题与结构短板。",
                "missingBasics 给出具体可补充单品。",
                "seasonAdvice 提供 summer/transition/winter 三季建议。",
                "comboInsights 必须按 comboId 逐条评估。",
                "所有文本字段必须为简体中文。"
              ].join("\n")
            },
            { text: `Wardrobe:\n${params.wardrobeSummary}` },
            { text: `Candidate combos:\n${params.combosSummary}` }
          ]
        }
      ],
      responseSchema: jsonSchemaWardrobeAudit,
      thinkingBudget: 1024,
      cachedContent: cacheName ?? undefined
    });

    const parsed = wardrobeAuditSchema.parse(payload);
    return {
      ...parsed,
      wardrobeStyleSummary: preferChineseText(parsed.wardrobeStyleSummary, "当前衣橱具备基础实穿能力，建议围绕高复用单品稳定轮换。"),
      styleArchetypes: preferChineseList(parsed.styleArchetypes, ["基础通勤", "简洁休闲"]),
      keyStrengths: preferChineseList(parsed.keyStrengths, ["基础色占比合理，具备日常可穿性。"]),
      riskPoints: preferChineseList(parsed.riskPoints, ["季节覆盖与层次结构仍有优化空间。"]),
      missingBasics: preferChineseList(parsed.missingBasics, ["可补充一件高复用外层与一双通勤鞋履。"]),
      seasonAdvice: {
        summer: preferChineseText(parsed.seasonAdvice.summer, "夏季优先轻薄透气，减少厚重叠穿。"),
        transition: preferChineseText(parsed.seasonAdvice.transition, "春秋建议 2-4 厚度叠穿，用外套应对温差。"),
        winter: preferChineseText(parsed.seasonAdvice.winter, "冬季优先保暖外套与脚部保暖，确保整体防风。")
      },
      comboInsights: parsed.comboInsights.map((item, index) => ({
        ...item,
        title: preferChineseText(item.title, `组合建议 ${index + 1}`),
        occasion: preferChineseText(item.occasion, "通勤/日常"),
        whyGood: preferChineseText(item.whyGood, "该组合在当前季节下具备较好的可穿性。"),
        whyNotGood: preferChineseText(item.whyNotGood, "细节层次与功能性仍可继续加强。"),
        improvement: preferChineseText(item.improvement, "建议替换一件更匹配温度或配色的单品。")
      }))
    };
  }
}

let instance: GeminiService | null = null;

export function getGeminiService(): GeminiService {
  if (!instance) {
    instance = new GeminiService();
  }
  return instance;
}

export function resetGeminiService() {
  instance = null;
}
