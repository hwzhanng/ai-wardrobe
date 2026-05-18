import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().default("file:./dev.db"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_TEXT_MODEL: z.string().default("gemini-3.1-pro-preview"),
  GEMINI_IMAGE_MODEL: z.string().default("gemini-3.1-flash-image-preview"),
  GEMINI_IMAGE_FALLBACK_MODEL: z.string().default("gemini-3-pro-image-preview"),
  APP_PORT: z.string().default("3000"),
  WEATHER_LAT: z.string().default("31.2304"),
  WEATHER_LON: z.string().default("121.4737")
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  cachedEnv = envSchema.parse(process.env);
  return cachedEnv;
}

export function resetEnvCache() {
  cachedEnv = null;
}

export function hasGeminiKey(): boolean {
  const key = getEnv().GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0);
}

export function requireGeminiKey(): string {
  const key = getEnv().GEMINI_API_KEY;
  if (!key || !key.trim()) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  return key;
}
