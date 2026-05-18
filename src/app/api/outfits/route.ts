import { fail, ok } from "@/lib/http";
import { listOutfits } from "@/services/outfit-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const favoriteOnly = searchParams.get("favorite") === "1";
    const outfits = await listOutfits({ favoriteOnly });
    return ok(outfits);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取搭配列表失败。", 500);
  }
}
