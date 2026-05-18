import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const outfit = await prisma.outfit.findUnique({ where: { id } });
    if (!outfit) return fail("未找到搭配。", 404);
    return ok(outfit);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取搭配详情失败。", 500);
  }
}
