import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const envLocalPath = path.join(process.cwd(), ".env.local");

function parseEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function formatEnv(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export async function readEnvLocal(): Promise<Record<string, string>> {
  try {
    const content = await readFile(envLocalPath, "utf8");
    return parseEnv(content);
  } catch {
    return {};
  }
}

export async function upsertEnvLocal(updates: Record<string, string>) {
  const current = await readEnvLocal();
  const merged = { ...current, ...updates };
  const lines = Object.entries(merged)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${formatEnv(String(value))}`);
  await writeFile(envLocalPath, `${lines.join("\n")}\n`, "utf8");
}
