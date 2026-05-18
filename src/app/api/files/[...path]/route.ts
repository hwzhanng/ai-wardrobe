import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { absoluteStoragePath, readStorageFile } from "@/lib/storage";

export const runtime = "nodejs";

function mimeFromRelativePath(value: string): string {
  const lower = value.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

export async function GET(_request: Request, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path } = await context.params;
    if (path.some((segment) => segment === ".." || segment.includes("\\"))) {
      return NextResponse.json({ ok: false, message: "路径不合法。" }, { status: 400 });
    }
    const relative = path.join("/");
    const fullPath = absoluteStoragePath(relative);
    await stat(fullPath);
    const data = await readStorageFile(relative);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": mimeFromRelativePath(relative),
        "Cache-Control": "private, max-age=3600"
      }
    });
  } catch {
    return NextResponse.json({ ok: false, message: "文件不存在。" }, { status: 404 });
  }
}
