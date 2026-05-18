import { z } from "zod";
import { fail, ok } from "@/lib/http";
import { analyzeWardrobe } from "@/services/wardrobe-analysis-service";

export const runtime = "nodejs";

const bodySchema = z.object({
  seasonMode: z.enum(["summer", "transition", "winter"]).default("transition"),
  forceRefresh: z.boolean().optional().default(false)
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const result = await analyzeWardrobe({
      seasonMode: body.seasonMode,
      forceRefresh: body.forceRefresh
    });
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "衣橱分析失败。", 400);
  }
}
