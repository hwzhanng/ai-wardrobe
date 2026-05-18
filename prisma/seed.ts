import { PrismaClient, SourceType } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const count = await prisma.garment.count();
  if (count > 0) return;

  await prisma.garment.createMany({
    data: [
      {
        name: "示例白T",
        sourceType: SourceType.user_photo,
        originalImagePath: "",
        category: "top",
        thicknessLevel: 1,
        seasonTagsJson: ["spring", "summer"],
        status: "draft"
      },
      {
        name: "示例牛仔裤",
        sourceType: SourceType.user_photo,
        originalImagePath: "",
        category: "bottom",
        thicknessLevel: 2,
        seasonTagsJson: ["spring", "autumn"],
        status: "draft"
      }
    ]
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
