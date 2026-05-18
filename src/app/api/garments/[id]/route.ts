import { fail, ok } from "@/lib/http";
import { deleteGarment } from "@/services/garment-service";

export const runtime = "nodejs";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const result = await deleteGarment(id);
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "删除衣物失败。", 400);
  }
}
