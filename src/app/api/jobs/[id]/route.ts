import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const job = await prisma.job.findUnique({ where: { id } });
    if (!job) {
      return fail("未找到任务。", 404);
    }
    return ok(job);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取任务失败。", 500);
  }
}
