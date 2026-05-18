import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { toPortraitFrame } from "../src/lib/image";

function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const content = readFileSync(filePath, "utf8");
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const i = trimmed.indexOf("=");
    const key = trimmed.slice(0, i).trim();
    let value = trimmed.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

async function main() {
  const cwd = process.cwd();
  const envLocal = parseEnvFile(path.join(cwd, ".env.local"));
  const env = { ...parseEnvFile(path.join(cwd, ".env")), ...envLocal, ...process.env };

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY");
  }

  const imageModel = env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image-preview";
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    "Create a premium studio mannequin reference image for outfit compositing.",
    "Subject: adult male mannequin based on real proportions around 182cm height, 75kg weight, slim-athletic frame.",
    "Pose: front-facing full body, neutral stance, arms slightly away from torso, feet shoulder-width.",
    "Appearance: matte premium dress-form mannequin with neutral ivory tone, no facial details, no hair, no logos, no text.",
    "Wardrobe baseline: tight neutral bodysuit in light warm gray to preserve modesty and provide stable silhouette.",
    "Anatomy constraints: realistic limb length, no extra limbs, no missing fingers, no deformations.",
    "Background: smooth light gray seamless studio backdrop.",
    "Lighting: soft high-end editorial studio light, even and shadow-controlled.",
    "Composition: full body fully visible, centered, portrait 3:4 ratio.",
    "Output should be natural, minimal, and optimized as a reusable baseline for virtual try-on transitions."
  ].join("\n");

  const response = await ai.models.generateContent({
    model: imageModel,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      responseModalities: ["TEXT", "IMAGE"]
    }
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((part) => part.inlineData?.data);
  if (!imagePart?.inlineData?.data) {
    throw new Error("No image returned by Gemini");
  }

  const raw = Buffer.from(imagePart.inlineData.data, "base64");
  const framed = await toPortraitFrame(raw, "#ece7df");
  const outputPath = path.join(cwd, "public", "images", "mannequin-base-182-75.png");
  writeFileSync(outputPath, framed.buffer);
  console.log(`Saved: ${outputPath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
