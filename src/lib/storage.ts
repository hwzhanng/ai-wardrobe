import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const baseStoragePath = path.join(process.cwd(), "storage");

const buckets = {
  garments: path.join(baseStoragePath, "garments"),
  normalized: path.join(baseStoragePath, "normalized"),
  outfits: path.join(baseStoragePath, "outfits"),
  inspirations: path.join(baseStoragePath, "inspirations")
} as const;

export type StorageBucket = keyof typeof buckets;

export async function ensureStorageDirectories() {
  await Promise.all(Object.values(buckets).map((dir) => mkdir(dir, { recursive: true })));
}

function normalizeExtension(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  return "bin";
}

export async function storeBuffer(
  bucket: StorageBucket,
  buffer: Buffer,
  mimeType: string,
  prefix: string
): Promise<string> {
  await ensureStorageDirectories();
  const ext = normalizeExtension(mimeType);
  const fileName = `${prefix}-${randomUUID()}.${ext}`;
  const fullPath = path.join(buckets[bucket], fileName);
  await writeFile(fullPath, buffer);
  return path.join(bucket, fileName).replaceAll("\\", "/");
}

export function absoluteStoragePath(relativePath: string): string {
  return path.join(baseStoragePath, relativePath);
}

export async function readStorageFile(relativePath: string): Promise<Buffer> {
  return readFile(absoluteStoragePath(relativePath));
}
