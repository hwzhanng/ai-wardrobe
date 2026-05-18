import { z } from "zod";

export const garmentAnalysisSchema = z.object({
  category: z.string(),
  subCategory: z.string().optional(),
  colorPrimary: z.string(),
  colorPalette: z.array(z.string()).default([]),
  pattern: z.string().optional(),
  material: z.string().optional(),
  thicknessLevel: z.number().int().min(1).max(5),
  seasonTags: z.array(z.enum(["spring", "summer", "autumn", "winter"])).default([]),
  styleTags: z.array(z.string()).default([]),
  warmthScore: z.number().int().min(1).max(100).default(50),
  formality: z.number().int().min(1).max(5).default(3),
  analysisText: z.string().default(""),
  confidence: z.number().min(0).max(1).optional(),
  isBasicCandidate: z.boolean().default(false),
  basicReason: z.string().default("")
});

export const outfitSelectionSchema = z.object({
  name: z.string(),
  selectedGarmentIds: z.array(z.string()).min(1),
  logicText: z.string(),
  styleHint: z.string().optional(),
  layerPlan: z.array(z.string()).default([]),
  mustHaveCategories: z.array(z.string()).default([])
});

export const outfitEvaluationSchema = z.object({
  seasonFitScore: z.number().int().min(1).max(100),
  colorHarmonyScore: z.number().int().min(1).max(100),
  wearabilityScore: z.number().int().min(1).max(100),
  practicalityScore: z.number().int().min(1).max(100),
  overallScore: z.number().int().min(1).max(100),
  evaluationText: z.string(),
  improvementTips: z.array(z.string()).default([]),
  wearableReasons: z.array(z.string()).default([]),
  weakReasons: z.array(z.string()).default([]),
  missingItems: z.array(z.string()).default([])
});

export const inspirationAnalysisSchema = z.object({
  title: z.string().default("博主穿搭"),
  dominantColors: z.array(z.string()).default([]),
  accentColors: z.array(z.string()).default([]),
  colorRelations: z.string().default(""),
  styleAnalysisText: z.string().default(""),
  mimicStrategy: z.string().default("")
});

export const wardrobeAuditSchema = z.object({
  wardrobeStyleSummary: z.string().default(""),
  styleArchetypes: z.array(z.string()).default([]),
  keyStrengths: z.array(z.string()).default([]),
  riskPoints: z.array(z.string()).default([]),
  missingBasics: z.array(z.string()).default([]),
  seasonAdvice: z.object({
    summer: z.string().default(""),
    transition: z.string().default(""),
    winter: z.string().default("")
  }),
  comboInsights: z
    .array(
      z.object({
        comboId: z.string(),
        title: z.string(),
        occasion: z.string().default(""),
        whyGood: z.string().default(""),
        whyNotGood: z.string().default(""),
        improvement: z.string().default("")
      })
    )
    .default([])
});

export const outfitRenderGuardSchema = z.object({
  hasOnlyProvidedGarments: z.boolean().default(false),
  extraItems: z.array(z.string()).default([]),
  reason: z.string().default("")
});

export type GarmentAnalysis = z.infer<typeof garmentAnalysisSchema>;
export type OutfitSelection = z.infer<typeof outfitSelectionSchema>;
export type OutfitEvaluation = z.infer<typeof outfitEvaluationSchema>;
export type InspirationAnalysis = z.infer<typeof inspirationAnalysisSchema>;
export type WardrobeAudit = z.infer<typeof wardrobeAuditSchema>;
export type OutfitRenderGuard = z.infer<typeof outfitRenderGuardSchema>;
