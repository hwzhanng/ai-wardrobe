import type { GarmentColorFamily, GarmentMajorCategory, GarmentPreference, GarmentStyle } from "@prisma/client";

export type SeasonTag = "spring" | "summer" | "autumn" | "winter";

export interface OptionItem<T extends string> {
  value: T;
  label: string;
}

export const MAJOR_CATEGORY_OPTIONS: OptionItem<GarmentMajorCategory>[] = [
  { value: "top", label: "上装" },
  { value: "bottom", label: "下装" },
  { value: "outerwear", label: "外套" },
  { value: "shoes", label: "鞋履" },
  { value: "onepiece", label: "连体/套装" },
  { value: "accessory", label: "配饰" },
  { value: "other", label: "其他" }
];

export const SUBCATEGORY_BY_MAJOR = {
  top: [
    { value: "tshirt", label: "T恤" },
    { value: "shirt", label: "衬衫" },
    { value: "polo", label: "Polo" },
    { value: "hoodie", label: "卫衣" },
    { value: "knit", label: "针织衫" },
    { value: "sweater", label: "毛衣" },
    { value: "tank", label: "背心" },
    { value: "other_top", label: "其他上装" }
  ],
  bottom: [
    { value: "jeans", label: "牛仔裤" },
    { value: "trousers", label: "西裤/长裤" },
    { value: "chinos", label: "休闲裤" },
    { value: "shorts", label: "短裤" },
    { value: "skirt", label: "裙装" },
    { value: "other_bottom", label: "其他下装" }
  ],
  outerwear: [
    { value: "blazer", label: "西装外套" },
    { value: "jacket", label: "夹克" },
    { value: "coat", label: "大衣" },
    { value: "down", label: "羽绒服" },
    { value: "windbreaker", label: "风衣/防风外套" },
    { value: "cardigan", label: "开衫" },
    { value: "vest", label: "马甲" },
    { value: "other_outerwear", label: "其他外套" }
  ],
  shoes: [
    { value: "sneakers", label: "运动鞋" },
    { value: "leather", label: "皮鞋" },
    { value: "boots", label: "靴子" },
    { value: "loafers", label: "乐福鞋" },
    { value: "sandals", label: "凉鞋" },
    { value: "other_shoes", label: "其他鞋履" }
  ],
  onepiece: [
    { value: "set", label: "套装" },
    { value: "jumpsuit", label: "连体裤" },
    { value: "dress", label: "连衣裙" },
    { value: "other_onepiece", label: "其他连体/套装" }
  ],
  accessory: [
    { value: "hat", label: "帽子" },
    { value: "bag", label: "包" },
    { value: "belt", label: "腰带" },
    { value: "scarf", label: "围巾" },
    { value: "watch", label: "手表" },
    { value: "other_accessory", label: "其他配饰" }
  ],
  other: [{ value: "other", label: "其他" }]
} as const satisfies Record<GarmentMajorCategory, OptionItem<string>[]>;

export const SEASON_OPTIONS: OptionItem<SeasonTag>[] = [
  { value: "spring", label: "春" },
  { value: "summer", label: "夏" },
  { value: "autumn", label: "秋" },
  { value: "winter", label: "冬" }
];

export const THICKNESS_OPTIONS: OptionItem<"1" | "2" | "3" | "4" | "5">[] = [
  { value: "1", label: "1 极薄" },
  { value: "2", label: "2 轻薄" },
  { value: "3", label: "3 适中" },
  { value: "4", label: "4 偏厚" },
  { value: "5", label: "5 厚重" }
];

export const COLOR_FAMILY_OPTIONS: OptionItem<GarmentColorFamily>[] = [
  { value: "black_gray", label: "黑灰" },
  { value: "white_beige", label: "白米" },
  { value: "blue", label: "蓝色" },
  { value: "green", label: "绿色" },
  { value: "brown_khaki", label: "棕卡其" },
  { value: "red_orange", label: "红橙" },
  { value: "yellow", label: "黄色" },
  { value: "purple", label: "紫色" },
  { value: "pink", label: "粉色" },
  { value: "multicolor", label: "多色" },
  { value: "other", label: "其他" }
];

export const STYLE_OPTIONS: OptionItem<GarmentStyle>[] = [
  { value: "minimal", label: "极简" },
  { value: "casual", label: "休闲" },
  { value: "smart_casual", label: "轻商务" },
  { value: "formal", label: "正式" },
  { value: "street", label: "街头" },
  { value: "outdoor", label: "户外" },
  { value: "sport", label: "运动" },
  { value: "vintage", label: "复古" }
];

export const PREFERENCE_OPTIONS: OptionItem<GarmentPreference>[] = [
  { value: "like", label: "喜欢" },
  { value: "neutral", label: "一般" },
  { value: "dislike", label: "不喜欢" },
  { value: "never", label: "不穿" }
];

const majorLabelMap = new Map(MAJOR_CATEGORY_OPTIONS.map((item) => [item.value, item.label]));
const colorLabelMap = new Map(COLOR_FAMILY_OPTIONS.map((item) => [item.value, item.label]));
const styleLabelMap = new Map(STYLE_OPTIONS.map((item) => [item.value, item.label]));
const preferenceLabelMap = new Map(PREFERENCE_OPTIONS.map((item) => [item.value, item.label]));
const seasonLabelMap = new Map(SEASON_OPTIONS.map((item) => [item.value, item.label]));

export function majorCategoryLabel(value: GarmentMajorCategory | null | undefined) {
  return value ? majorLabelMap.get(value) ?? value : "未分类";
}

export function colorFamilyLabel(value: GarmentColorFamily | null | undefined) {
  return value ? colorLabelMap.get(value) ?? value : "未分类";
}

export function styleLabelText(value: GarmentStyle | null | undefined) {
  return value ? styleLabelMap.get(value) ?? value : "未分类";
}

export function preferenceLabel(value: GarmentPreference | null | undefined) {
  return value ? preferenceLabelMap.get(value) ?? value : "一般";
}

export function seasonLabel(value: SeasonTag) {
  return seasonLabelMap.get(value) ?? value;
}

export function clampThickness(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 3;
  if (parsed < 1) return 1;
  if (parsed > 5) return 5;
  return Math.round(parsed);
}

export function normalizeSeasonTags(input: unknown): SeasonTag[] {
  const raw = Array.isArray(input) ? input.map(String) : [];
  const valid = raw.filter((item): item is SeasonTag => item === "spring" || item === "summer" || item === "autumn" || item === "winter");
  return Array.from(new Set(valid));
}

export function inferMajorCategory(category: string | null | undefined, subCategory: string | null | undefined): GarmentMajorCategory {
  const text = `${category ?? ""} ${subCategory ?? ""}`.toLowerCase();
  if (/(shoe|sneaker|boot|loafer|heel|sandal|鞋|靴)/.test(text)) return "shoes";
  if (/(pant|jean|trouser|short|skirt|下装|裤|裙)/.test(text)) return "bottom";
  if (/(jacket|coat|outer|blazer|hoodie|cardigan|windbreaker|parka|down|外套|大衣|羽绒)/.test(text)) return "outerwear";
  if (/(shirt|tee|t-shirt|tshirt|top|sweater|knit|polo|blouse|tank|上装|衬衫|针织|卫衣)/.test(text)) return "top";
  if (/(dress|jumpsuit|onepiece|连衣|连体|套装)/.test(text)) return "onepiece";
  if (/(hat|cap|bag|belt|scarf|accessory|帽|包|腰带|围巾|配饰)/.test(text)) return "accessory";
  return "other";
}

export function inferSubCategory(majorCategory: GarmentMajorCategory, category: string | null | undefined, subCategory: string | null | undefined) {
  const text = `${category ?? ""} ${subCategory ?? ""}`.toLowerCase();
  const candidates = SUBCATEGORY_BY_MAJOR[majorCategory];
  const pick = (value: string) => candidates.find((item) => item.value === value)?.value ?? candidates[0]?.value ?? "other";

  if (majorCategory === "top") {
    if (/(t-?shirt|tee|短袖|t恤)/.test(text)) return pick("tshirt");
    if (/(shirt|衬衫)/.test(text)) return pick("shirt");
    if (/(polo)/.test(text)) return pick("polo");
    if (/(hoodie|卫衣)/.test(text)) return pick("hoodie");
    if (/(knit|针织)/.test(text)) return pick("knit");
    if (/(sweater|毛衣)/.test(text)) return pick("sweater");
    if (/(tank|背心)/.test(text)) return pick("tank");
    return pick("other_top");
  }
  if (majorCategory === "bottom") {
    if (/(jean|牛仔)/.test(text)) return pick("jeans");
    if (/(chino|休闲裤)/.test(text)) return pick("chinos");
    if (/(short|短裤)/.test(text)) return pick("shorts");
    if (/(skirt|裙)/.test(text)) return pick("skirt");
    if (/(trouser|西裤|长裤)/.test(text)) return pick("trousers");
    return pick("other_bottom");
  }
  if (majorCategory === "outerwear") {
    if (/(blazer|西装外套)/.test(text)) return pick("blazer");
    if (/(jacket|夹克)/.test(text)) return pick("jacket");
    if (/(coat|大衣)/.test(text)) return pick("coat");
    if (/(down|羽绒)/.test(text)) return pick("down");
    if (/(windbreaker|风衣|防风)/.test(text)) return pick("windbreaker");
    if (/(cardigan|开衫)/.test(text)) return pick("cardigan");
    if (/(vest|马甲)/.test(text)) return pick("vest");
    return pick("other_outerwear");
  }
  if (majorCategory === "shoes") {
    if (/(sneaker|运动鞋)/.test(text)) return pick("sneakers");
    if (/(leather|oxford|derby|皮鞋)/.test(text)) return pick("leather");
    if (/(boot|靴)/.test(text)) return pick("boots");
    if (/(loafer|乐福)/.test(text)) return pick("loafers");
    if (/(sandal|凉鞋)/.test(text)) return pick("sandals");
    return pick("other_shoes");
  }
  if (majorCategory === "onepiece") {
    if (/(set|套装)/.test(text)) return pick("set");
    if (/(jumpsuit|连体裤)/.test(text)) return pick("jumpsuit");
    if (/(dress|连衣裙)/.test(text)) return pick("dress");
    return pick("other_onepiece");
  }
  if (majorCategory === "accessory") {
    if (/(hat|cap|帽)/.test(text)) return pick("hat");
    if (/(bag|包)/.test(text)) return pick("bag");
    if (/(belt|腰带)/.test(text)) return pick("belt");
    if (/(scarf|围巾)/.test(text)) return pick("scarf");
    if (/(watch|手表)/.test(text)) return pick("watch");
    return pick("other_accessory");
  }
  return "other";
}

export function inferColorFamily(colorPrimary: string | null | undefined, colorPalette: unknown): GarmentColorFamily {
  const paletteText = Array.isArray(colorPalette) ? colorPalette.map(String).join(" ") : "";
  const text = `${colorPrimary ?? ""} ${paletteText}`.toLowerCase();
  if (/(black|charcoal|gray|grey|黑|灰)/.test(text)) return "black_gray";
  if (/(white|ivory|cream|beige|白|米|杏)/.test(text)) return "white_beige";
  if (/(blue|navy|denim|蓝)/.test(text)) return "blue";
  if (/(green|olive|军绿|绿)/.test(text)) return "green";
  if (/(brown|khaki|camel|tan|棕|卡其)/.test(text)) return "brown_khaki";
  if (/(red|orange|wine|burgundy|红|橙)/.test(text)) return "red_orange";
  if (/(yellow|mustard|黄)/.test(text)) return "yellow";
  if (/(purple|violet|紫)/.test(text)) return "purple";
  if (/(pink|粉)/.test(text)) return "pink";
  if (/(multi|彩|拼色)/.test(text)) return "multicolor";
  return "other";
}

export function inferStyle(styleTags: unknown, analysisText: string | null | undefined): GarmentStyle {
  const tags = Array.isArray(styleTags) ? styleTags.map(String).join(" ") : "";
  const text = `${tags} ${analysisText ?? ""}`.toLowerCase();
  if (/(minimal|clean|极简)/.test(text)) return "minimal";
  if (/(formal|tailor|商务正装|正式)/.test(text)) return "formal";
  if (/(smart casual|轻商务)/.test(text)) return "smart_casual";
  if (/(street|街头)/.test(text)) return "street";
  if (/(outdoor|机能|户外)/.test(text)) return "outdoor";
  if (/(sport|athletic|运动)/.test(text)) return "sport";
  if (/(vintage|复古)/.test(text)) return "vintage";
  if (/(casual|休闲)/.test(text)) return "casual";
  return "casual";
}

export function thicknessBandLabel(value: number | null | undefined) {
  if (!value || value <= 2) return "轻薄";
  if (value === 3) return "适中";
  return "厚重";
}

export function subCategoryLabel(majorCategory: GarmentMajorCategory | null | undefined, subCategory: string | null | undefined) {
  if (!majorCategory || !subCategory) return "未分类";
  const options = SUBCATEGORY_BY_MAJOR[majorCategory] ?? [];
  return options.find((item) => item.value === subCategory)?.label ?? subCategory;
}
