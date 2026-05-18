import { GarmentPreference } from "@prisma/client";
import { z } from "zod";
import { fail, ok } from "@/lib/http";
import { updateGarmentPreference } from "@/services/garment-service";

export const runtime = "nodejs";

const bodySchema = z.object({
  preference: z.enum(Object.values(GarmentPreference) as [GarmentPreference, ...GarmentPreference[]])
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = bodySchema.parse(await request.json());
    await updateGarmentPreference(id, body.preference);
    return ok({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "更新偏好失败。", 400);
  }
}
