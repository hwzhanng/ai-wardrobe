"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  COLOR_FAMILY_OPTIONS,
  MAJOR_CATEGORY_OPTIONS,
  PREFERENCE_OPTIONS,
  SEASON_OPTIONS,
  STYLE_OPTIONS,
  SUBCATEGORY_BY_MAJOR,
  THICKNESS_OPTIONS,
  inferMajorCategory,
  majorCategoryLabel,
  subCategoryLabel,
  thicknessBandLabel
} from "@/lib/taxonomy";
import { OutfitReveal } from "@/components/outfit-reveal";

type Garment = {
  id: string;
  name: string;
  category: string | null;
  subCategory: string | null;
  majorCategory: "top" | "bottom" | "outerwear" | "shoes" | "onepiece" | "accessory" | "other" | null;
  colorFamily: string | null;
  styleLabel: string | null;
  thicknessLevel: number | null;
  seasonTagsJson: unknown;
  sourceType: "user_photo" | "merchant_photo";
  preference: "like" | "neutral" | "dislike" | "never";
  isBasic: boolean;
  status: "draft" | "ready" | "failed";
  processingProgress: number;
  estimatedSecondsRemaining: number;
  failureReason: string | null;
  originalImagePath: string;
  normalizedImagePath: string | null;
};

type BasicPreset = {
  code: string;
  name: string;
  majorCategory: string;
  thicknessLevel: number;
};

type AnalysisResult = {
  seasonMode: "summer" | "transition" | "winter";
  generatedAt: string;
  wardrobeHash: string;
  cached: boolean;
  profile: {
    totalItems: number;
    basicItems: number;
    majorStats: Array<[string, number]>;
    colorStats: Array<[string, number]>;
    styleStats: Array<[string, number]>;
  };
  analysis: {
    wardrobeStyleSummary: string;
    styleArchetypes: string[];
    keyStrengths: string[];
    riskPoints: string[];
    missingBasics: string[];
    seasonAdvice: { summer: string; transition: string; winter: string };
  };
  combos: Array<{
    id: string;
    garmentIds: string[];
    scores: { overall: number; season: number; color: number; practicality: number; preference: number };
    items: Array<{ id: string; name: string; majorCategory: string; isBasic: boolean }>;
    insight: { title: string; whyGood: string; whyNotGood: string; improvement: string } | null;
  }>;
};

type GenerateResult = {
  outfitId: string;
  renderedImagePath: string;
  createdAt?: string;
  isFavorite?: boolean;
  scores: {
    seasonFitScore?: number;
    colorHarmonyScore?: number;
    wearabilityScore?: number;
    practicalityScore?: number;
    overallScore: number;
  };
  logicText: string;
  wearableReasons?: string[];
  weakReasons?: string[];
  missingItems?: string[];
};

type OutfitRecord = {
  id: string;
  name: string;
  logicText: string | null;
  renderedImagePath: string | null;
  overallScore: number | null;
  seasonFitScore: number | null;
  colorHarmonyScore: number | null;
  wearabilityScore: number | null;
  practicalityScore: number | null;
  isFavorite: boolean;
  wearableReasonsJson: unknown;
  weakReasonsJson: unknown;
  missingItemsJson: unknown;
  createdAt: string;
};

function majorOf(item: Garment) {
  return item.majorCategory ?? inferMajorCategory(item.category, item.subCategory);
}

function toArray(v: unknown) {
  return Array.isArray(v) ? v.map(String) : [];
}

function outfitToPreview(item: OutfitRecord): GenerateResult | null {
  if (!item.renderedImagePath) return null;
  return {
    outfitId: item.id,
    renderedImagePath: item.renderedImagePath,
    createdAt: item.createdAt,
    isFavorite: item.isFavorite,
    logicText: item.logicText ?? "历史搭配回显",
    scores: {
      seasonFitScore: item.seasonFitScore ?? undefined,
      colorHarmonyScore: item.colorHarmonyScore ?? undefined,
      wearabilityScore: item.wearabilityScore ?? undefined,
      practicalityScore: item.practicalityScore ?? undefined,
      overallScore: item.overallScore ?? 0
    },
    wearableReasons: toArray(item.wearableReasonsJson),
    weakReasons: toArray(item.weakReasonsJson),
    missingItems: toArray(item.missingItemsJson)
  };
}

function seasonModeLabel(mode: "summer" | "transition" | "winter") {
  if (mode === "summer") return "夏季";
  if (mode === "winter") return "冬季";
  return "春秋";
}

function seasonAdviceText(mode: "summer" | "transition" | "winter") {
  if (mode === "summer") return "建议厚度 1-2，优先透气与轻薄。";
  if (mode === "winter") return "建议厚度 3-5，优先外套与脚部保暖。";
  return "建议厚度 2-4，预留可脱穿叠搭层。";
}

function statusLabel(status: Garment["status"]) {
  if (status === "ready") return "可用";
  if (status === "failed") return "处理失败";
  return "处理中";
}

const majorOrder = ["top", "bottom", "outerwear", "shoes", "onepiece", "accessory", "other"] as const;

export default function WardrobePage() {
  const [garments, setGarments] = useState<Garment[]>([]);
  const [basicPresets, setBasicPresets] = useState<BasicPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [addMode, setAddMode] = useState<"photo" | "basic">("photo");
  const [name, setName] = useState("");
  const [sourceType, setSourceType] = useState<"user_photo" | "merchant_photo">("user_photo");
  const [file, setFile] = useState<File | null>(null);
  const [basicCode, setBasicCode] = useState("");
  const [uploading, setUploading] = useState(false);

  const [seasonMode, setSeasonMode] = useState<"summer" | "transition" | "winter">("transition");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [generatingCombo, setGeneratingCombo] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingFavoriteId, setTogglingFavoriteId] = useState<string | null>(null);
  const [recentOutfits, setRecentOutfits] = useState<OutfitRecord[]>([]);
  const [loadingOutfits, setLoadingOutfits] = useState(true);
  const [comboPreview, setComboPreview] = useState<GenerateResult | null>(null);

  const [filterMajor, setFilterMajor] = useState<string>("all");
  const [filterSeason, setFilterSeason] = useState<string>("all");
  const [filterBasic, setFilterBasic] = useState<string>("all");
  const [filterColor, setFilterColor] = useState<string>("all");
  const [filterPreference, setFilterPreference] = useState<string>("all");
  const [basicExpanded, setBasicExpanded] = useState<Record<string, boolean>>({});

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMajor, setEditMajor] = useState<string>("top");
  const [editSub, setEditSub] = useState<string>("tshirt");
  const [editThickness, setEditThickness] = useState<number>(3);
  const [editColor, setEditColor] = useState<string>("other");
  const [editStyle, setEditStyle] = useState<string>("casual");
  const [editIsBasic, setEditIsBasic] = useState(false);
  const [editSeasons, setEditSeasons] = useState<Array<"spring" | "summer" | "autumn" | "winter">>([]);

  const loadOutfits = async (preservePreview = true) => {
    setLoadingOutfits(true);
    const res = await fetch("/api/outfits", { cache: "no-store" });
    const data = (await res.json()) as OutfitRecord[];
    setRecentOutfits(data);
    setLoadingOutfits(false);

    if (preservePreview && comboPreview) return;
    const firstPreview = data.map(outfitToPreview).find((item): item is GenerateResult => Boolean(item));
    setComboPreview(firstPreview ?? null);
  };

  const load = async () => {
    setLoading(true);
    const [garmentRes, presetRes, outfitRes] = await Promise.all([
      fetch("/api/garments", { cache: "no-store" }),
      fetch("/api/garments/basic-presets", { cache: "no-store" }),
      fetch("/api/outfits", { cache: "no-store" })
    ]);
    const garmentData = (await garmentRes.json()) as Garment[];
    const presetData = (await presetRes.json()) as BasicPreset[];
    const outfitData = (await outfitRes.json()) as OutfitRecord[];
    setGarments(garmentData);
    setBasicPresets(presetData);
    setRecentOutfits(outfitData);
    if (presetData.length > 0 && !basicCode) {
      setBasicCode(presetData[0].code);
    }
    if (!comboPreview) {
      const firstPreview = outfitData.map(outfitToPreview).find((item): item is GenerateResult => Boolean(item));
      setComboPreview(firstPreview ?? null);
    }
    setLoading(false);
    setLoadingOutfits(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!editingId) return undefined;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditingId(null);
    };
    window.addEventListener("keydown", onKeydown);
    return () => window.removeEventListener("keydown", onKeydown);
  }, [editingId]);

  const upload = async () => {
    if (addMode === "photo" && !file) {
      setMessage("请先选择图片。");
      return;
    }
    if (addMode === "basic" && !basicCode) {
      setMessage("请先选择基础款。");
      return;
    }

    setUploading(true);
    setMessage("");
    const form = new FormData();
    form.append("name", name || (file?.name ?? ""));
    form.append("sourceType", sourceType);
    if (addMode === "photo" && file) form.append("file", file);
    if (addMode === "basic") form.append("basicPresetCode", basicCode);

    const res = await fetch("/api/garments/upload", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) {
      setMessage(`添加失败：${data.message ?? "未知错误"}`);
    } else {
      setMessage(data.jobId ? `已入队：${data.jobId}` : "基础款已添加");
      setFile(null);
      setName("");
      await load();
    }
    setUploading(false);
  };

  const analyzeWardrobe = async (forceRefresh = false) => {
    setAnalyzing(true);
    setMessage("");
    try {
      const res = await fetch("/api/outfits/analyze-wardrobe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seasonMode, forceRefresh })
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(`分析失败：${data.message ?? "未知错误"}`);
      } else {
        setAnalysis(data as AnalysisResult);
      }
    } catch (error) {
      setMessage(`分析失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setAnalyzing(false);
    }
  };

  const generateFromCombo = async (comboId: string, garmentIds: string[]) => {
    setGeneratingCombo(comboId);
    setMessage("");
    try {
      const res = await fetch("/api/outfits/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ async: true, selectedGarmentIds: garmentIds })
      });
      const data = await res.json();
      if (!res.ok || !data.jobId) {
        setMessage(`渲染失败：${data.message ?? "未知错误"}`);
      } else {
        let generated: GenerateResult | null = null;
        while (true) {
          const jobRes = await fetch(`/api/jobs/${data.jobId}`, { cache: "no-store" });
          const job = (await jobRes.json()) as {
            status: "pending" | "running" | "done" | "failed";
            resultJson: unknown;
            errorText: string | null;
          };
          const progress = (job.resultJson as { progress?: { message?: string } } | null)?.progress;
          if (progress?.message) {
            setMessage(`渲染中：${progress.message}`);
          }
          if (job.status === "done") {
            generated = job.resultJson as GenerateResult;
            break;
          }
          if (job.status === "failed") {
            throw new Error(job.errorText || "任务执行失败");
          }
          await new Promise((resolve) => setTimeout(resolve, 900));
        }
        if (!generated) throw new Error("结果为空");
        setComboPreview(generated);
        setMessage("效果图已生成并写入历史搭配。");
        await loadOutfits(true);
      }
    } catch (error) {
      setMessage(`渲染失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setGeneratingCombo(null);
    }
  };

  const setPreference = async (id: string, preference: Garment["preference"]) => {
    const res = await fetch(`/api/garments/${id}/preference`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preference })
    });
    if (!res.ok) {
      const data = await res.json();
      setMessage(`偏好更新失败：${data.message ?? "未知错误"}`);
      return;
    }
    await load();
  };

  const deleteItem = async (item: Garment) => {
    const shouldDelete = window.confirm(`确认删除「${item.name}」吗？此操作不可撤销。`);
    if (!shouldDelete) return;

    setDeletingId(item.id);
    try {
      const res = await fetch(`/api/garments/${item.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(`删除失败：${data.message ?? "未知错误"}`);
        return;
      }

      if (editingId === item.id) {
        setEditingId(null);
      }
      setAnalysis(null);
      setComboPreview(null);
      setMessage("衣物已删除。");
      await load();
    } catch (error) {
      setMessage(`删除失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setDeletingId(null);
    }
  };

  const openHistoryPreview = (item: OutfitRecord) => {
    const preview = outfitToPreview(item);
    if (!preview) {
      setMessage("该历史搭配暂无效果图。");
      return;
    }
    setComboPreview(preview);
    setMessage(`已加载历史搭配：${item.name}`);
  };

  const toggleFavorite = async (outfitId: string, target?: boolean) => {
    const current = recentOutfits.find((item) => item.id === outfitId);
    const nextValue = typeof target === "boolean" ? target : !current?.isFavorite;
    setTogglingFavoriteId(outfitId);
    try {
      const res = await fetch(`/api/outfits/${outfitId}/favorite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite: nextValue })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(`收藏更新失败：${data.message ?? "未知错误"}`);
        return;
      }
      setRecentOutfits((prev) => prev.map((item) => (item.id === outfitId ? { ...item, isFavorite: nextValue } : item)));
      setComboPreview((prev) => (prev && prev.outfitId === outfitId ? { ...prev, isFavorite: nextValue } : prev));
      setMessage(nextValue ? "已加入收藏。" : "已取消收藏。");
    } catch (error) {
      setMessage(`收藏更新失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setTogglingFavoriteId(null);
    }
  };

  const openEditor = (item: Garment) => {
    setEditingId(item.id);
    const major = majorOf(item);
    const sub = item.subCategory ?? (SUBCATEGORY_BY_MAJOR[major]?.[0]?.value ?? "other");
    setEditMajor(major);
    setEditSub(sub);
    setEditThickness(item.thicknessLevel ?? 3);
    setEditColor(item.colorFamily ?? "other");
    setEditStyle(item.styleLabel ?? "casual");
    setEditIsBasic(item.isBasic);
    setEditSeasons(
      toArray(item.seasonTagsJson).filter(
        (x): x is "spring" | "summer" | "autumn" | "winter" => ["spring", "summer", "autumn", "winter"].includes(x)
      )
    );
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const res = await fetch(`/api/garments/${editingId}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        majorCategory: editMajor,
        subCategory: editSub,
        thicknessLevel: editThickness,
        seasonTags: editSeasons,
        colorFamily: editColor,
        styleLabel: editStyle,
        isBasic: editIsBasic
      })
    });
    if (!res.ok) {
      const data = await res.json();
      setMessage(`保存失败：${data.message ?? "未知错误"}`);
      return;
    }
    setEditingId(null);
    await load();
  };

  const filtered = useMemo(() => {
    return garments.filter((item) => {
      if (filterMajor !== "all" && majorOf(item) !== filterMajor) return false;
      if (filterSeason !== "all" && !toArray(item.seasonTagsJson).includes(filterSeason)) return false;
      if (filterBasic === "basic" && !item.isBasic) return false;
      if (filterBasic === "nonbasic" && item.isBasic) return false;
      if (filterColor !== "all" && (item.colorFamily ?? "other") !== filterColor) return false;
      if (filterPreference !== "all" && item.preference !== filterPreference) return false;
      return true;
    });
  }, [garments, filterMajor, filterSeason, filterBasic, filterColor, filterPreference]);

  const groupedGarments = useMemo(() => {
    const grouped = new Map<string, Garment[]>();
    for (const item of filtered) {
      const key = majorOf(item);
      const list = grouped.get(key) ?? [];
      list.push(item);
      grouped.set(key, list);
    }

    return majorOrder
      .map((major) => {
        const items = grouped.get(major) ?? [];
        return {
          major,
          regularItems: items.filter((item) => !item.isBasic),
          basicItems: items.filter((item) => item.isBasic)
        };
      })
      .filter((group) => group.regularItems.length + group.basicItems.length > 0);
  }, [filtered]);

  const pendingCount = garments.filter((item) => item.status !== "ready").length;
  const failedCount = garments.filter((item) => item.status === "failed").length;
  const readyCount = garments.filter((item) => item.status === "ready").length;

  const strategyTips = useMemo(() => {
    const seasonAdvice = analysis?.analysis.seasonAdvice[analysis.seasonMode] ?? seasonAdviceText(seasonMode);
    const topColors = (analysis?.profile.colorStats ?? []).slice(0, 3).map(([name]) => {
      const found = COLOR_FAMILY_OPTIONS.find((x) => x.value === name);
      return found?.label ?? name;
    });
    return {
      seasonAdvice,
      missingBasics: analysis?.analysis.missingBasics ?? [],
      topColors
    };
  }, [analysis, seasonMode]);

  const toggleBasicGroup = (major: string) => {
    setBasicExpanded((prev) => ({ ...prev, [major]: !prev[major] }));
  };

  const renderGarmentCard = (item: Garment) => {
    const imagePath = item.normalizedImagePath ?? item.originalImagePath;
    return (
      <article key={item.id} className="garment-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="preview" src={`/api/files/${imagePath}`} alt={item.name} />
        <h3>{item.name}</h3>
        <p>子类：{subCategoryLabel(majorOf(item), item.subCategory)}</p>
        <p>厚薄：{item.thicknessLevel ?? "-"}（{thicknessBandLabel(item.thicknessLevel)}）</p>
        <p>季节：{toArray(item.seasonTagsJson).join("/") || "-"}</p>
        <div className="stack">
          <span className="pill">{item.isBasic ? "基础款" : "常规款"}</span>
          <span className="pill">{statusLabel(item.status)}</span>
          <span className="pill">偏好：{PREFERENCE_OPTIONS.find((x) => x.value === item.preference)?.label ?? item.preference}</span>
        </div>

        {item.status !== "ready" ? (
          <small>
            进度 {item.processingProgress}% · 预计剩余 {item.estimatedSecondsRemaining} 秒
            {item.failureReason ? ` · 原因：${item.failureReason}` : ""}
          </small>
        ) : null}

        <div className="stack">
          {PREFERENCE_OPTIONS.map((pref) => (
            <button
              key={pref.value}
              className="secondary"
              disabled={pref.value === item.preference}
              onClick={() => void setPreference(item.id, pref.value as Garment["preference"])}
            >
              {pref.label}
            </button>
          ))}
        </div>

        <div className="stack">
          <button className="secondary" onClick={() => openEditor(item)}>编辑分类</button>
          <button
            className="danger"
            onClick={() => void deleteItem(item)}
            disabled={deletingId === item.id}
          >
            {deletingId === item.id ? "删除中..." : "删除"}
          </button>
        </div>
      </article>
    );
  };

  return (
    <section className="grid wardrobe-shell">
      <article className="card wardrobe-uploader">
        <div className="board-header">
          <h2>衣物入库</h2>
          <div className="stack">
            <span className="pill">总衣物：{garments.length}</span>
            <span className="pill">可用：{readyCount}</span>
            <span className="pill">处理中：{pendingCount}</span>
          </div>
        </div>

        <div className="stack">
          <button className={addMode === "photo" ? "" : "secondary"} onClick={() => setAddMode("photo")}>图片上传</button>
          <button className={addMode === "basic" ? "" : "secondary"} onClick={() => setAddMode("basic")}>基础款快速添加</button>
        </div>

        {addMode === "photo" ? (
          <div className="grid grid-3">
            <div>
              <label>衣物名称</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：灰色针织上衣" />
            </div>
            <div>
              <label>来源</label>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value as "user_photo" | "merchant_photo")}> 
                <option value="user_photo">自己拍照</option>
                <option value="merchant_photo">商家图片</option>
              </select>
            </div>
            <div>
              <label>图片</label>
              <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
          </div>
        ) : (
          <div className="grid grid-3">
            <div>
              <label>基础款</label>
              <select value={basicCode} onChange={(e) => setBasicCode(e.target.value)}>
                {basicPresets.map((item) => (
                  <option key={item.code} value={item.code}>{item.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label>自定义名称（可选）</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：常穿白T" />
            </div>
            <div>
              <label>来源</label>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value as "user_photo" | "merchant_photo")}> 
                <option value="user_photo">自己持有</option>
                <option value="merchant_photo">参考款</option>
              </select>
            </div>
          </div>
        )}

        <div className="stack">
          <button onClick={upload} disabled={uploading}>{uploading ? "处理中..." : "确认添加"}</button>
          <span className="pill">基础款：{garments.filter((x) => x.isBasic).length}</span>
          <span className="pill">失败：{failedCount}</span>
        </div>
        {message ? <p>{message}</p> : null}
      </article>

      <div className="wardrobe-workbench">
        <div className="wardrobe-main">
          <article className="card analysis-surface">
            <div className="board-header">
              <h2>衣橱一键大分析</h2>
              <div className="stack">
                <button className={seasonMode === "summer" ? "" : "secondary"} onClick={() => setSeasonMode("summer")}>夏季</button>
                <button className={seasonMode === "transition" ? "" : "secondary"} onClick={() => setSeasonMode("transition")}>春秋</button>
                <button className={seasonMode === "winter" ? "" : "secondary"} onClick={() => setSeasonMode("winter")}>冬季</button>
                <button onClick={() => void analyzeWardrobe(false)} disabled={analyzing}>{analyzing ? "分析中..." : "一键搭配"}</button>
                <button className="secondary" onClick={() => void analyzeWardrobe(true)} disabled={analyzing}>刷新重算</button>
              </div>
            </div>

            <p className="muted">分析耗时通常 8-25 秒。已启用衣橱签名缓存，命中后秒级返回。</p>

            {analysis ? (
              <div className="analysis-sections" key={analysis.generatedAt}>
                <div className="analysis-block">
                  <div className="stack">
                    <span className="pill">季节：{seasonModeLabel(analysis.seasonMode)}</span>
                    <span className="pill">组合数：{analysis.combos.length}</span>
                    <span className="pill">基础款：{analysis.profile.basicItems}</span>
                    <span className="pill">缓存：{analysis.cached ? "命中" : "新计算"}</span>
                  </div>
                  <p>{analysis.analysis.wardrobeStyleSummary}</p>
                </div>

                <div className="analysis-block">
                  <h3>风格与风险</h3>
                  <div className="stack">
                    {analysis.analysis.styleArchetypes.map((x) => <span key={x} className="pill">风格：{x}</span>)}
                  </div>
                  <div className="stack">
                    {analysis.analysis.keyStrengths.map((x) => <span key={x} className="pill">优势：{x}</span>)}
                  </div>
                  <div className="stack">
                    {analysis.analysis.riskPoints.map((x) => <span key={x} className="pill">风险：{x}</span>)}
                  </div>
                </div>

                <div className="analysis-block">
                  <h3>衣橱缺口</h3>
                  <div className="stack">
                    {analysis.analysis.missingBasics.length === 0 ? <span className="pill">暂无明显缺口</span> : null}
                    {analysis.analysis.missingBasics.map((x) => <span key={x} className="pill">缺口：{x}</span>)}
                  </div>
                  <p><strong>季节建议：</strong>{analysis.analysis.seasonAdvice[analysis.seasonMode]}</p>
                </div>

                <div className="analysis-block">
                  <h3>推荐组合</h3>
                  <div className="combo-grid">
                    {analysis.combos.slice(0, 9).map((combo, index) => (
                      <article key={combo.id} className="garment-card combo-card" style={{ animationDelay: `${index * 90}ms` }}>
                        <div className="stack">
                          <span className="pill">组合 {index + 1}</span>
                          <span className="pill">总分：{combo.scores.overall}</span>
                          <span className="pill">季节：{combo.scores.season}</span>
                        </div>
                        <div className="stack">
                          {combo.items.map((item) => (
                            <span key={item.id} className="pill">{majorCategoryLabel(item.majorCategory as never)}·{item.name}</span>
                          ))}
                        </div>
                        {combo.insight ? (
                          <>
                            <small>可执行：{combo.insight.whyGood}</small>
                            <small>不足：{combo.insight.whyNotGood}</small>
                            <small>改进：{combo.insight.improvement}</small>
                          </>
                        ) : null}
                        <button
                          className="secondary"
                          disabled={Boolean(generatingCombo)}
                          onClick={() => void generateFromCombo(combo.id, combo.garmentIds)}
                        >
                          {generatingCombo === combo.id ? "渲染中..." : "生成这套效果图"}
                        </button>
                      </article>
                    ))}
                  </div>
                </div>

              </div>
            ) : (
              <p className="muted">选择季节后点击“一键搭配”，系统会给出衣橱风格推断、缺口清单与可执行组合。</p>
            )}
          </article>

          <article className="card grid">
            <div className="board-header">
              <h2>搭配结果与历史</h2>
              <div className="stack">
                <span className="pill">历史总数：{recentOutfits.length}</span>
                {comboPreview ? <span className="pill">当前评分：{comboPreview.scores.overallScore}</span> : null}
              </div>
            </div>

            {comboPreview ? (
              <div className="grid grid-2">
                <article className="card grid">
                  <h3>当前预览</h3>
                  <OutfitReveal src={`/api/files/${comboPreview.renderedImagePath}`} alt="组合渲染" />
                  <div className="stack">
                    <span className="pill">综合分：{comboPreview.scores.overallScore}</span>
                    <span className="pill">状态：{comboPreview.isFavorite ? "已收藏" : "未收藏"}</span>
                  </div>
                  <p>{comboPreview.logicText}</p>
                  <div className="stack">
                    <button
                      className="secondary"
                      onClick={() => void toggleFavorite(comboPreview.outfitId, !comboPreview.isFavorite)}
                      disabled={togglingFavoriteId === comboPreview.outfitId}
                    >
                      {togglingFavoriteId === comboPreview.outfitId
                        ? "处理中..."
                        : comboPreview.isFavorite
                          ? "取消收藏"
                          : "收藏这套"}
                    </button>
                    <button className="secondary" onClick={() => void loadOutfits(true)} disabled={loadingOutfits}>
                      {loadingOutfits ? "刷新中..." : "刷新历史"}
                    </button>
                  </div>
                  <p><strong>为什么能穿：</strong>{(comboPreview.wearableReasons ?? []).join("；") || "-"}</p>
                  <p><strong>为什么不够好：</strong>{(comboPreview.weakReasons ?? []).join("；") || "-"}</p>
                  <p><strong>缺什么单品：</strong>{(comboPreview.missingItems ?? []).join("；") || "-"}</p>
                </article>

                <article className="card grid">
                  <h3>历史搭配</h3>
                  {loadingOutfits ? <p className="muted">历史搭配加载中...</p> : null}
                  {!loadingOutfits && recentOutfits.length === 0 ? <p className="muted">暂无历史搭配，先生成一套。</p> : null}
                  <div className="history-list">
                    {recentOutfits.slice(0, 12).map((item) => (
                      <div key={item.id} className="history-row">
                        {item.renderedImagePath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/files/${item.renderedImagePath}`} alt={item.name} />
                        ) : (
                          <div className="history-placeholder">无图</div>
                        )}
                        <div>
                          <p>{item.name}</p>
                          <small>{new Date(item.createdAt).toLocaleString("zh-CN")}</small>
                        </div>
                        <div className="grid" style={{ gap: 6 }}>
                          <span className="pill">分数：{item.overallScore ?? "-"}</span>
                          <button className="secondary" onClick={() => openHistoryPreview(item)}>查看</button>
                          <button
                            className="secondary"
                            onClick={() => void toggleFavorite(item.id)}
                            disabled={togglingFavoriteId === item.id}
                          >
                            {togglingFavoriteId === item.id ? "处理中..." : item.isFavorite ? "取消收藏" : "收藏"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              </div>
            ) : (
              <div className="grid">
                <p className="muted">点击推荐组合中的“生成这套效果图”后，结果会显示在这里并持久保存。</p>
                <button className="secondary" onClick={() => void loadOutfits(false)} disabled={loadingOutfits}>
                  {loadingOutfits ? "加载中..." : "加载历史搭配"}
                </button>
                {!loadingOutfits && recentOutfits.length > 0 ? (
                  <div className="history-list">
                    {recentOutfits.slice(0, 8).map((item) => (
                      <div key={item.id} className="history-row">
                        {item.renderedImagePath ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/files/${item.renderedImagePath}`} alt={item.name} />
                        ) : (
                          <div className="history-placeholder">无图</div>
                        )}
                        <div>
                          <p>{item.name}</p>
                          <small>{new Date(item.createdAt).toLocaleString("zh-CN")}</small>
                        </div>
                        <button className="secondary" onClick={() => openHistoryPreview(item)}>查看并设为当前预览</button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </article>

          <article className="card grid">
            <h2>衣橱明细</h2>
            <div className="grid grid-3">
              <div>
                <label>大类</label>
                <select value={filterMajor} onChange={(e) => setFilterMajor(e.target.value)}>
                  <option value="all">全部</option>
                  {MAJOR_CATEGORY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>季节</label>
                <select value={filterSeason} onChange={(e) => setFilterSeason(e.target.value)}>
                  <option value="all">全部</option>
                  {SEASON_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>基础款</label>
                <select value={filterBasic} onChange={(e) => setFilterBasic(e.target.value)}>
                  <option value="all">全部</option>
                  <option value="basic">仅基础款</option>
                  <option value="nonbasic">非基础款</option>
                </select>
              </div>
              <div>
                <label>颜色系</label>
                <select value={filterColor} onChange={(e) => setFilterColor(e.target.value)}>
                  <option value="all">全部</option>
                  {COLOR_FAMILY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>偏好</label>
                <select value={filterPreference} onChange={(e) => setFilterPreference(e.target.value)}>
                  <option value="all">全部</option>
                  {PREFERENCE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
            </div>

            {loading ? <p>加载中...</p> : null}
            {!loading && filtered.length === 0 ? <p>当前筛选下无数据</p> : null}

            {groupedGarments.map((group) => (
              <section key={group.major} className="wardrobe-group">
                <div className="group-title">
                  <h3>{majorCategoryLabel(group.major as never)}</h3>
                  <span className="pill">{group.regularItems.length + group.basicItems.length} 件</span>
                </div>
                {group.regularItems.length > 0 ? <div className="garment-grid">{group.regularItems.map(renderGarmentCard)}</div> : null}

                {group.basicItems.length > 0 && filterBasic !== "nonbasic" ? (
                  <section className="basic-fold">
                    <div className="basic-fold-header">
                      <span className="pill">基础款 {group.basicItems.length} 件</span>
                      <button
                        className="secondary"
                        onClick={() => toggleBasicGroup(group.major)}
                        disabled={filterBasic === "basic"}
                      >
                        {filterBasic === "basic" ? "仅基础款筛选中" : basicExpanded[group.major] ? "收起基础款" : "展开基础款"}
                      </button>
                    </div>

                    {filterBasic === "basic" || basicExpanded[group.major] ? (
                      <div className="garment-grid">{group.basicItems.map(renderGarmentCard)}</div>
                    ) : (
                      <p className="muted">基础款已默认折叠，点击“展开基础款”查看。</p>
                    )}
                  </section>
                ) : null}
              </section>
            ))}
          </article>

        </div>

        <aside className="card strategy-panel">
          <h2>今日策略</h2>
          <div className="grid">
            <div className="analysis-block">
              <h3>{seasonModeLabel(seasonMode)}策略</h3>
              <p>{strategyTips.seasonAdvice}</p>
              <div className="stack">
                <span className="pill">建议厚度：{seasonMode === "summer" ? "1-2" : seasonMode === "winter" ? "3-5" : "2-4"}</span>
                <span className="pill">缓存：{analysis?.cached ? "命中" : "未命中"}</span>
              </div>
            </div>

            <div className="analysis-block">
              <h3>色彩主线</h3>
              <div className="stack">
                {strategyTips.topColors.length === 0 ? <span className="pill">先执行一次大分析</span> : null}
                {strategyTips.topColors.map((item) => <span key={item} className="pill">{item}</span>)}
              </div>
            </div>

            <div className="analysis-block">
              <h3>衣橱缺口</h3>
              <div className="stack">
                {strategyTips.missingBasics.length === 0 ? <span className="pill">暂无明显缺口</span> : null}
                {strategyTips.missingBasics.map((item) => <span key={item} className="pill">{item}</span>)}
              </div>
            </div>

            <div className="analysis-block">
              <h3>快速动作</h3>
              <div className="grid">
                <button className="secondary" onClick={() => void analyzeWardrobe(false)} disabled={analyzing}>
                  {analyzing ? "分析中..." : "执行今日分析"}
                </button>
                <button className="secondary" onClick={() => setAddMode("basic")}>补充基础款</button>
                <Link className="action-link" href="/outfit">进入搭配工作台</Link>
                <Link className="action-link" href="/favorites">查看历史收藏</Link>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {editingId ? (
        <div className="modal-backdrop" onClick={() => setEditingId(null)}>
          <article className="card modal-panel" onClick={(event) => event.stopPropagation()}>
            <div className="board-header">
              <h2>编辑衣物分类</h2>
              <button className="secondary" onClick={() => setEditingId(null)}>关闭</button>
            </div>
            <div className="grid grid-3">
              <div>
                <label>大类</label>
                <select
                  value={editMajor}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditMajor(v);
                    setEditSub(SUBCATEGORY_BY_MAJOR[v as keyof typeof SUBCATEGORY_BY_MAJOR]?.[0]?.value ?? "other");
                  }}
                >
                  {MAJOR_CATEGORY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>子类</label>
                <select value={editSub} onChange={(e) => setEditSub(e.target.value)}>
                  {(SUBCATEGORY_BY_MAJOR[editMajor as keyof typeof SUBCATEGORY_BY_MAJOR] ?? []).map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>厚薄</label>
                <select value={String(editThickness)} onChange={(e) => setEditThickness(Number(e.target.value))}>
                  {THICKNESS_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>颜色系</label>
                <select value={editColor} onChange={(e) => setEditColor(e.target.value)}>
                  {COLOR_FAMILY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label>风格</label>
                <select value={editStyle} onChange={(e) => setEditStyle(e.target.value)}>
                  {STYLE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
            </div>
            <div className="stack">
              {SEASON_OPTIONS.map((item) => (
                <button
                  key={item.value}
                  className="secondary"
                  onClick={() =>
                    setEditSeasons((prev) =>
                      prev.includes(item.value) ? prev.filter((x) => x !== item.value) : [...prev, item.value]
                    )
                  }
                >
                  {editSeasons.includes(item.value) ? `已选${item.label}` : item.label}
                </button>
              ))}
            </div>
            <div className="stack modal-actions">
              <button className={editIsBasic ? "" : "secondary"} onClick={() => setEditIsBasic((v) => !v)}>
                {editIsBasic ? "已标记基础款" : "标记基础款"}
              </button>
              <button onClick={() => void saveEdit()}>保存</button>
              <button className="secondary" onClick={() => setEditingId(null)}>取消</button>
            </div>
          </article>
        </div>
      ) : null}
    </section>
  );
}
