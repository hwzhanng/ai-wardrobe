import { GarmentColorFamily, GarmentMajorCategory, GarmentStyle } from "@prisma/client";
import { z } from "zod";
import { fail, ok } from "@/lib/http";
import { confirmGarment } from "@/services/garment-service";

export const runtime = "nodejs";

const bodySchema = z.object({
  majorCategory: z.enum(Object.values(GarmentMajorCategory) as [GarmentMajorCategory, ...GarmentMajorCategory[]]).optional(),
  subCategory: z.string().min(1).max(40).optional(),
  thicknessLevel: z.number().int().min(1).max(5).optional(),
  seasonTags: z.array(z.enum(["spring", "summer", "autumn", "winter"])).optional(),
  colorFamily: z.enum(Object.values(GarmentColorFamily) as [GarmentColorFamily, ...GarmentColorFamily[]]).optional(),
  styleLabel: z.enum(Object.values(GarmentStyle) as [GarmentStyle, ...GarmentStyle[]]).optional(),
  isBasic: z.boolean().optional()
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = bodySchema.parse(await request.json());

    await confirmGarment(id, {
      majorCategory: body.majorCategory,
      subCategory: body.subCategory,
      thicknessLevel: body.thicknessLevel,
      seasonTags: body.seasonTags,
      colorFamily: body.colorFamily,
      styleLabel: body.styleLabel,
      isBasic: body.isBasic
    });
    return ok({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "衣物确认失败。", 400);
  }
}
