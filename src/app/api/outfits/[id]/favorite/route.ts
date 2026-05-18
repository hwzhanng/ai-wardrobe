import { fail, ok } from "@/lib/http";
import { toggleFavorite } from "@/services/outfit-service";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const favorite = Boolean(body.favorite);
    await toggleFavorite(id, favorite);
    return ok({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "更新收藏状态失败。", 400);
  }
}
