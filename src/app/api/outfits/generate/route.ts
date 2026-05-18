import { JobType } from "@prisma/client";
import { createJob, enqueueJob } from "@/lib/job-queue";
import { fail, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { generateOutfit } from "@/services/outfit-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const tempOverride = Number.isFinite(body.tempOverride) ? Number(body.tempOverride) : undefined;
    const inspirationHint = typeof body.inspirationHint === "string" ? body.inspirationHint : undefined;
    const excludeGarmentIds = Array.isArray(body.excludeGarmentIds) ? body.excludeGarmentIds.map(String) : undefined;
    const selectedGarmentIds = Array.isArray(body.selectedGarmentIds) ? body.selectedGarmentIds.map(String) : undefined;
    const asyncMode = Boolean(body.async);

    if (!asyncMode) {
      const result = await generateOutfit({ tempOverride, inspirationHint, excludeGarmentIds, selectedGarmentIds });
      return ok(result);
    }

    const job = await createJob(JobType.outfit_generate, {
      tempOverride,
      inspirationHint,
      excludeGarmentIds,
      selectedGarmentIds
    });

    enqueueJob(job.id, async () => {
      const result = await generateOutfit({
        tempOverride,
        inspirationHint,
        excludeGarmentIds,
        selectedGarmentIds,
        onProgress: async (progress) => {
          try {
            await prisma.job.update({
              where: { id: job.id },
              data: {
                resultJson: {
                  progress,
                  updatedAt: new Date().toISOString()
                } as object
              }
            });
          } catch {
            // 进度写入失败不影响主任务
          }
        }
      });
      return result;
    });

    return ok({ async: true, jobId: job.id });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "搭配生成失败。", 400);
  }
}
