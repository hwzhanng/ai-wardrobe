import { z } from "zod";
import { getEnv, hasGeminiKey, resetEnvCache } from "@/lib/env";
import { upsertEnvLocal } from "@/lib/env-local";
import { fail, ok } from "@/lib/http";
import { resetGeminiService } from "@/services/gemini-client";

export const runtime = "nodejs";

export async function GET() {
  const env = getEnv();
  const key = env.GEMINI_API_KEY ?? "";
  const maskedKey = key ? `${"*".repeat(Math.max(0, key.length - 4))}${key.slice(-4)}` : "";
  return ok({
    hasGeminiKey: hasGeminiKey(),
    maskedKey,
    models: {
      text: env.GEMINI_TEXT_MODEL,
      image: env.GEMINI_IMAGE_MODEL,
      imageFallback: env.GEMINI_IMAGE_FALLBACK_MODEL
    },
    weather: {
      lat: env.WEATHER_LAT,
      lon: env.WEATHER_LON
    }
  });
}

const configSchema = z.object({
  geminiApiKey: z.string().optional(),
  textModel: z.string().optional(),
  imageModel: z.string().optional(),
  imageFallbackModel: z.string().optional(),
  weatherLat: z.string().optional(),
  weatherLon: z.string().optional()
});

export async function POST(request: Request) {
  try {
    const body = configSchema.parse(await request.json());
    const updates: Record<string, string> = {};

    if (typeof body.geminiApiKey === "string") updates.GEMINI_API_KEY = body.geminiApiKey.trim();
    if (typeof body.textModel === "string" && body.textModel.trim()) updates.GEMINI_TEXT_MODEL = body.textModel.trim();
    if (typeof body.imageModel === "string" && body.imageModel.trim()) updates.GEMINI_IMAGE_MODEL = body.imageModel.trim();
    if (typeof body.imageFallbackModel === "string" && body.imageFallbackModel.trim()) {
      updates.GEMINI_IMAGE_FALLBACK_MODEL = body.imageFallbackModel.trim();
    }
    if (typeof body.weatherLat === "string" && body.weatherLat.trim()) updates.WEATHER_LAT = body.weatherLat.trim();
    if (typeof body.weatherLon === "string" && body.weatherLon.trim()) updates.WEATHER_LON = body.weatherLon.trim();

    if (Object.keys(updates).length === 0) {
      return fail("未提供有效配置项。", 400);
    }

    await upsertEnvLocal(updates);
    for (const [key, value] of Object.entries(updates)) {
      process.env[key] = value;
    }
    resetEnvCache();
    resetGeminiService();
    return ok({ ok: true, updatedKeys: Object.keys(updates) });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "配置更新失败。", 400);
  }
}
