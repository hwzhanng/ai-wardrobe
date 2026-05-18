import { fail, ok } from "@/lib/http";
import { reprocessGarment } from "@/services/garment-service";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const result = await reprocessGarment(id);
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "重试处理失败。", 400);
  }
}
