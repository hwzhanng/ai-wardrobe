import PQueue from "p-queue";
import { JobStatus, JobType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const queue = new PQueue({ concurrency: 1 });
const DEFAULT_JOB_TIMEOUT_MS = 4 * 60 * 1000;

type JobRunner<T> = () => Promise<T>;

function runWithTimeout<T>(runner: JobRunner<T>, timeoutMs = DEFAULT_JOB_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Job timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    runner()
      .then((result) => {
        clearTimeout(timer);
        resolve(result);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function recoverOrphanJobs() {
  try {
    await prisma.job.updateMany({
      where: {
        status: {
          in: [JobStatus.pending, JobStatus.running]
        }
      },
      data: {
        status: JobStatus.failed,
        errorText: "Job interrupted by service restart."
      }
    });
  } catch {
    // Ignore boot-time recovery failure to avoid blocking app startup.
  }
}

void recoverOrphanJobs();

export async function createJob(type: JobType, inputJson?: unknown) {
  return prisma.job.create({
    data: {
      type,
      inputJson: inputJson ?? undefined,
      status: JobStatus.pending
    }
  });
}

export function enqueueJob<T>(jobId: string, runner: JobRunner<T>) {
  queue.add(async () => {
    await prisma.job.update({ where: { id: jobId }, data: { status: JobStatus.running, errorText: null } });
    try {
      const result = await runWithTimeout(runner);
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.done,
          resultJson: result as object
        }
      });
    } catch (error) {
      await prisma.job.update({
        where: { id: jobId },
        data: {
          status: JobStatus.failed,
          errorText: error instanceof Error ? error.message : "Unknown error"
        }
      });
    }
  });
}

export function queueSize() {
  return queue.size;
}
