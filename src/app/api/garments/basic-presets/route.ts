import { fail, ok } from "@/lib/http";
import { listBasicPresets } from "@/services/garment-service";

export const runtime = "nodejs";

export async function GET() {
  try {
    return ok(listBasicPresets());
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取基础款列表失败。", 500);
  }
}
