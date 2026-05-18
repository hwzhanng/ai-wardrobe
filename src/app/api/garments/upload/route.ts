import { fail, ok } from "@/lib/http";
import { uploadGarmentFromForm } from "@/services/garment-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const result = await uploadGarmentFromForm(formData);
    return ok(result);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "衣物上传失败。", 400);
  }
}
