import { fail, ok } from "@/lib/http";
import { listInspirations } from "@/services/inspiration-service";

export const runtime = "nodejs";

export async function GET() {
  try {
    const rows = await listInspirations();
    return ok(rows);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取博主借鉴列表失败。", 500);
  }
}
