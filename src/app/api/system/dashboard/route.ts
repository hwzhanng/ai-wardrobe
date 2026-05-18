import { GarmentStatus } from "@prisma/client";
import { fail, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { recommendedThicknessRange, seasonFromTemperature } from "@/lib/season";
import { inferMajorCategory, seasonLabel } from "@/lib/taxonomy";
import { fetchWeatherSnapshot } from "@/lib/weather";

export const runtime = "nodejs";

type GapLevel = "high" | "medium";

function weatherCodeLabel(code: number): string {
  if (code === 0) return "晴";
  if (code === 1 || code === 2) return "少云";
  if (code === 3) return "多云";
  if (code === 45 || code === 48) return "有雾";
  if ([51, 53, 55, 56, 57].includes(code)) return "毛毛雨";
  if ([61, 63, 65, 66, 67].includes(code)) return "下雨";
  if ([71, 73, 75, 77].includes(code)) return "下雪";
  if ([80, 81, 82].includes(code)) return "阵雨";
  if ([95, 96, 99].includes(code)) return "雷暴";
  return "未知";
}

function buildPresetSuggestions(season: string, minThickness: number, maxThickness: number) {
  const common = [
    {
      title: "通勤稳定",
      combo: "上装 + 下装 + 鞋履",
      note: `优先厚度 ${minThickness}-${maxThickness}，颜色以中性色为主。`
    },
    {
      title: "周末轻松",
      combo: "针织/卫衣 + 休闲裤 + 运动鞋",
      note: "可加入一件亮色单品提升层次。"
    }
  ];

  if (season === "summer") {
    return [
      ...common,
      { title: "高温轻薄", combo: "短袖上装 + 轻薄下装 + 透气鞋", note: "避免厚重外套和高保暖材质。" }
    ];
  }
  if (season === "winter") {
    return [
      ...common,
      { title: "保暖分层", combo: "内搭 + 外套 + 长裤 + 保暖鞋", note: "优先厚度 4-5，注意防风与保暖。" }
    ];
  }
  return [
    ...common,
    { title: "过渡季层次", combo: "长袖上装 + 轻外套 + 下装 + 鞋履", note: "用厚度 2-4 做灵活增减。" }
  ];
}

function buildWardrobeGaps(params: {
  ready: Array<{ majorCategory: string | null; category: string | null; subCategory: string | null; seasonTagsJson: unknown }>;
  season: "spring" | "summer" | "autumn" | "winter";
}) {
  const byMajor = new Map<string, number>();
  for (const item of params.ready) {
    const key = item.majorCategory ?? inferMajorCategory(item.category, item.subCategory);
    byMajor.set(key, (byMajor.get(key) ?? 0) + 1);
  }

  const gaps: Array<{ level: GapLevel; title: string; detail: string }> = [];
  const topCount = byMajor.get("top") ?? 0;
  const bottomCount = byMajor.get("bottom") ?? 0;
  const shoesCount = byMajor.get("shoes") ?? 0;
  const outerwearCount = byMajor.get("outerwear") ?? 0;

  if (topCount < 3) gaps.push({ level: "high", title: "上装偏少", detail: "建议补充 2-3 件可互搭上装。" });
  if (bottomCount < 2) gaps.push({ level: "high", title: "下装偏少", detail: "建议补充基础下装，提高搭配稳定性。" });
  if (shoesCount < 2) gaps.push({ level: "high", title: "鞋履偏少", detail: "建议补充至少 1 双通勤鞋或运动鞋。" });
  if (params.season === "winter" && outerwearCount < 2) {
    gaps.push({ level: "high", title: "冬季外套不足", detail: "建议补充保暖外套（厚度 4-5）。" });
  }

  const seasonalShoes = params.ready.filter((item) => {
    const major = item.majorCategory ?? inferMajorCategory(item.category, item.subCategory);
    if (major !== "shoes") return false;
    const seasons = Array.isArray(item.seasonTagsJson) ? item.seasonTagsJson.map(String) : [];
    return seasons.length === 0 || seasons.includes(params.season);
  });

  if (seasonalShoes.length === 0) {
    gaps.push({ level: "medium", title: `${seasonLabel(params.season)}季鞋履缺口`, detail: "当前季节缺少可穿鞋履。" });
  }

  return gaps;
}

export async function GET() {
  try {
    const [weather, garments, recentOutfits, favorites, outfitsTotal] = await Promise.all([
      fetchWeatherSnapshot(),
      prisma.garment.findMany({
        select: {
          id: true,
          category: true,
          subCategory: true,
          majorCategory: true,
          preference: true,
          seasonTagsJson: true,
          status: true
        }
      }),
      prisma.outfit.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          name: true,
          overallScore: true,
          renderedImagePath: true,
          createdAt: true
        }
      }),
      prisma.outfit.count({ where: { isFavorite: true } }),
      prisma.outfit.count()
    ]);

    const season = seasonFromTemperature(weather.apparentTemperatureC);
    const thicknessRange = recommendedThicknessRange(weather.apparentTemperatureC);

    const categoryStats = {
      top: 0,
      bottom: 0,
      outerwear: 0,
      shoes: 0,
      onepiece: 0,
      accessory: 0,
      other: 0
    };

    for (const garment of garments) {
      const key = garment.majorCategory ?? inferMajorCategory(garment.category, garment.subCategory);
      if (key in categoryStats) {
        categoryStats[key as keyof typeof categoryStats] += 1;
      }
    }

    const readyGarments = garments.filter((item) => item.status === GarmentStatus.ready);
    const likes = readyGarments.filter((item) => item.preference === "like").length;
    const dislikes = readyGarments.filter((item) => item.preference === "dislike" || item.preference === "never").length;

    return ok({
      weather: {
        temperatureC: weather.temperatureC,
        apparentTemperatureC: weather.apparentTemperatureC,
        weatherCode: weather.weatherCode,
        weatherLabel: weatherCodeLabel(weather.weatherCode),
        season,
        seasonLabel: seasonLabel(season),
        thicknessRange,
        city: weather.location.city,
        admin1: weather.location.admin1,
        country: weather.location.country
      },
      stats: {
        garmentsTotal: garments.length,
        garmentsReady: readyGarments.length,
        garmentsDraft: garments.filter((item) => item.status === GarmentStatus.draft).length,
        outfitsTotal,
        favorites,
        likes,
        dislikes
      },
      categoryStats,
      presetSuggestions: buildPresetSuggestions(season, thicknessRange.min, thicknessRange.max),
      wardrobeGaps: buildWardrobeGaps({ ready: readyGarments, season }),
      recentOutfits
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "读取首页仪表盘数据失败。", 500);
  }
}
