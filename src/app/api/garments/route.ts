import {
  GarmentColorFamily,
  GarmentMajorCategory,
  GarmentPreference,
  GarmentStatus,
  SourceType
} from "@prisma/client";
import { fail, ok } from "@/lib/http";
import { listGarments } from "@/services/garment-service";

export const runtime = "nodejs";

function parseEnumValue<T extends string>(value: string | null, candidates: readonly T[]): T | undefined {
  if (!value) return undefined;
  return (candidates as readonly string[]).includes(value) ? (value as T) : undefined;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const majorCategory = parseEnumValue(searchParams.get("majorCategory"), Object.values(GarmentMajorCategory));
    const subCategory = searchParams.get("subCategory") ?? undefined;
    const season = searchParams.get("season") ?? undefined;
    const colorFamily = parseEnumValue(searchParams.get("colorFamily"), Object.values(GarmentColorFamily));
    const status = parseEnumValue(searchParams.get("status"), Object.values(GarmentStatus));
    const sourceType = parseEnumValue(searchParams.get("sourceType"), Object.values(SourceType));
    const preference = parseEnumValue(searchParams.get("preference"), Object.values(GarmentPreference));

    const garments = await listGarments({
      majorCategory,
      subCategory,
      season,
      colorFamily,
      status,
      sourceType,
      preference
    });

    return ok(garments);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取衣橱列表失败。", 500);
  }
}
