import { hasGeminiKey } from "@/lib/env";
import { fail, ok } from "@/lib/http";
import { getGeminiService } from "@/services/gemini-client";

export const runtime = "nodejs";

export async function POST() {
  try {
    if (!hasGeminiKey()) {
      return fail("未配置 GEMINI_API_KEY。", 400);
    }
    const result = await getGeminiService().testConnection();
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Gemini 连通测试失败。", 500);
  }
}
