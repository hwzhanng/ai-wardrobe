import { fail, ok } from "@/lib/http";
import { processInspirationUpload } from "@/services/inspiration-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const result = await processInspirationUpload(formData);
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "博主图处理失败。", 400);
  }
}
