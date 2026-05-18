import sharp from "sharp";

const TARGET_WIDTH = 1200;
const TARGET_HEIGHT = 1600;

export async function toPortraitFrame(input: Buffer, background = "#f4ede3") {
  const output = await sharp(input)
    .rotate()
    .resize(TARGET_WIDTH, TARGET_HEIGHT, {
      fit: "contain",
      background
    })
    .png({ quality: 96 })
    .toBuffer();

  return {
    buffer: output,
    mimeType: "image/png" as const,
    width: TARGET_WIDTH,
    height: TARGET_HEIGHT
  };
}
