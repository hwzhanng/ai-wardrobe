"use client";

import { useEffect, useMemo, useState } from "react";
import { OutfitReveal } from "@/components/outfit-reveal";

type GenerateResult = {
  outfitId: string;
  isFavorite?: boolean;
  createdAt?: string;
  renderedImagePath: string;
  logicText: string;
  layerPlan?: string[];
  scores: {
    seasonFitScore: number;
    colorHarmonyScore: number;
    wearabilityScore: number;
    practicalityScore: number;
    overallScore: number;
  };
  evaluationText: string;
  wearableReasons: string[];
  weakReasons: string[];
  missingItems: string[];
  weather: {
    city: string;
    apparentTemperatureC: number;
    recommendedThickness: { min: number; max: number };
  };
  selectedGarments: Array<{
    id: string;
    name: string;
    majorCategory: string | null;
    subCategory: string | null;
    colorFamily: string | null;
    thicknessLevel: number | null;
    preference: string;
    imagePath: string;
  }>;
  replacementHints: Array<{
    garmentId: string;
    garmentName: string;
    candidates: Array<{ id: string; name: string; majorCategory: string | null }>;
  }>;
  pipeline?: {
    boardSummary?: Array<{ label: string; count: number }>;
    stageLogs?: Array<{ stage: string; percent: number; message: string; at: string }>;
  };
};

type OutfitRecord = {
  id: string;
  name: string;
  logicText: string | null;
  renderedImagePath: string | null;
  seasonFitScore: number | null;
  colorHarmonyScore: number | null;
  wearabilityScore: number | null;
  practicalityScore: number | null;
  overallScore: number | null;
  evaluationText: string | null;
  wearableReasonsJson: unknown;
  weakReasonsJson: unknown;
  missingItemsJson: unknown;
  isFavorite: boolean;
  createdAt: string;
};

type JobPayload = {
  id: string;
  status: "pending" | "running" | "done" | "failed";
  resultJson: unknown;
  errorText: string | null;
};

const STAGE_LABEL: Record<string, string> = {
  prepare: "读取衣橱与天气",
  board: "构建衣橱拼图",
  plan: "文字分层规划",
  repair: "规则补全层次",
  render: "渲染穿搭效果图",
  evaluate: "二次可穿性评估",
  adjust: "自动修正重选",
  persist: "保存结果",
  done: "完成"
};

function toArray(v: unknown) {
  return Array.isArray(v) ? v.map(String) : [];
}

function toGenerateResult(item: OutfitRecord): GenerateResult | null {
  if (!item.renderedImagePath) return null;
  return {
    outfitId: item.id,
    isFavorite: item.isFavorite,
    createdAt: item.createdAt,
    renderedImagePath: item.renderedImagePath,
    logicText: item.logicText ?? "历史搭配回显",
    layerPlan: [],
    scores: {
      seasonFitScore: item.seasonFitScore ?? 0,
      colorHarmonyScore: item.colorHarmonyScore ?? 0,
      wearabilityScore: item.wearabilityScore ?? 0,
      practicalityScore: item.practicalityScore ?? 0,
      overallScore: item.overallScore ?? 0
    },
    evaluationText: item.evaluationText ?? "",
    wearableReasons: toArray(item.wearableReasonsJson),
    weakReasons: toArray(item.weakReasonsJson),
    missingItems: toArray(item.missingItemsJson),
    weather: {
      city: "历史记录",
      apparentTemperatureC: 0,
      recommendedThickness: { min: 0, max: 0 }
    },
    selectedGarments: [],
    replacementHints: []
  };
}

function majorLabel(value: string | null) {
  const map: Record<string, string> = {
    top: "上装",
    bottom: "下装",
    outerwear: "外套",
    shoes: "鞋履",
    onepiece: "连体",
    accessory: "配饰",
    other: "其他"
  };
  return map[value ?? "other"] ?? "其他";
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export default function OutfitPage() {
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [message, setMessage] = useState("");
  const [transitionKey, setTransitionKey] = useState(0);
  const [recentOutfits, setRecentOutfits] = useState<OutfitRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [togglingFavoriteId, setTogglingFavoriteId] = useState<string | null>(null);
  const [tickingJobId, setTickingJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ percent: number; stage: string; message: string }>({
    percent: 0,
    stage: "prepare",
    message: "等待启动"
  });

  const loadHistory = async (preserveCurrent = true) => {
    setLoadingHistory(true);
    try {
      const res = await fetch("/api/outfits", { cache: "no-store" });
      const data = (await res.json()) as OutfitRecord[];
      setRecentOutfits(data);

      if (!preserveCurrent || !result) {
        const first = data.map(toGenerateResult).find((item): item is GenerateResult => Boolean(item));
        if (first) {
          setResult(first);
        }
      }
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pollJobUntilDone = async (jobId: string) => {
    while (true) {
      const response = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
      const job = (await response.json()) as JobPayload;

      const progressRaw = (job.resultJson as { progress?: { percent?: number; stage?: string; message?: string } } | null)?.progress;
      if (progressRaw) {
        setProgress({
          percent: Math.max(1, Math.min(99, Number(progressRaw.percent ?? 1))),
          stage: String(progressRaw.stage ?? "prepare"),
          message: String(progressRaw.message ?? "处理中")
        });
      }

      if (job.status === "done") {
        const donePayload = job.resultJson as GenerateResult;
        setProgress({ percent: 100, stage: "done", message: "生成完成" });
        return donePayload;
      }

      if (job.status === "failed") {
        throw new Error(job.errorText || "任务执行失败");
      }

      await sleep(900);
    }
  };

  const generate = async (excludeGarmentId?: string) => {
    setGenerating(true);
    setMessage("");
    setProgress({ percent: 1, stage: "prepare", message: "任务创建中" });
    try {
      const response = await fetch("/api/outfits/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ async: true, excludeGarmentIds: excludeGarmentId ? [excludeGarmentId] : [] })
      });
      const data = (await response.json()) as { async?: boolean; jobId?: string; message?: string };
      if (!response.ok || !data.jobId) {
        throw new Error(data.message ?? "任务创建失败");
      }

      setTickingJobId(data.jobId);
      const done = await pollJobUntilDone(data.jobId);
      setResult(done);
      setTransitionKey((value) => value + 1);
      setMessage("新搭配已完成并保存到历史。");
      await loadHistory(true);
    } catch (error) {
      setMessage(`生成失败：${error instanceof Error ? error.message : "未知错误"}`);
      setResult(null);
    } finally {
      setGenerating(false);
      setTickingJobId(null);
    }
  };

  const updateFavorite = async (outfitId: string, favoriteValue: boolean) => {
    setTogglingFavoriteId(outfitId);
    try {
      const response = await fetch(`/api/outfits/${outfitId}/favorite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite: favoriteValue })
      });
      if (!response.ok) {
        setMessage("更新收藏状态失败。");
        return;
      }

      setRecentOutfits((prev) => prev.map((item) => (item.id === outfitId ? { ...item, isFavorite: favoriteValue } : item)));
      setResult((prev) => (prev && prev.outfitId === outfitId ? { ...prev, isFavorite: favoriteValue } : prev));
      setMessage(favoriteValue ? "已加入收藏。" : "已取消收藏。");
    } catch (error) {
      setMessage(`更新收藏状态失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setTogglingFavoriteId(null);
    }
  };

  const openHistory = (item: OutfitRecord) => {
    const mapped = toGenerateResult(item);
    if (!mapped) {
      setMessage("该历史搭配暂无效果图。");
      return;
    }
    setResult(mapped);
    setTransitionKey((value) => value + 1);
    setMessage(`已打开历史搭配：${item.name}`);
  };

  const stageLabel = useMemo(() => STAGE_LABEL[progress.stage] ?? "处理中", [progress.stage]);

  return (
    <section className="grid outfit-workbench">
      <article className="card outfit-head">
        <div>
          <h2>搭配工作台</h2>
          <p className="muted">先文字规划，再自动审查和修正，再渲染成图，最后二次评估。</p>
        </div>
        <div className="stack">
          <button onClick={() => void generate()} disabled={generating}>
            {generating ? "生成中..." : "一键生成今日可穿搭配"}
          </button>
          {result ? (
            <button
              className="secondary"
              onClick={() => void updateFavorite(result.outfitId, !result.isFavorite)}
              disabled={togglingFavoriteId === result.outfitId}
            >
              {togglingFavoriteId === result.outfitId ? "处理中..." : result.isFavorite ? "取消收藏" : "收藏这套"}
            </button>
          ) : null}
        </div>
      </article>

      <div className="outfit-layout">
        <article className="card grid">
          <h3>实时进度</h3>
          <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
            <span style={{ width: `${progress.percent}%` }} />
          </div>
          <p>
            <strong>{stageLabel}</strong>
            {tickingJobId ? ` · 任务 ${tickingJobId.slice(0, 8)}` : ""}
          </p>
          <small className="muted">{progress.message}</small>
          <div className="stack">
            {(result?.pipeline?.boardSummary ?? []).map((board) => (
              <span key={board.label} className="pill">
                {board.label}：{board.count} 件
              </span>
            ))}
          </div>

          <h3>可执行性反馈</h3>
          <div className="score-grid">
            <div className="score">
              应季度
              <b>{result?.scores.seasonFitScore ?? "-"}</b>
            </div>
            <div className="score">
              配色协调
              <b>{result?.scores.colorHarmonyScore ?? "-"}</b>
            </div>
            <div className="score">
              可穿性
              <b>{result?.scores.wearabilityScore ?? "-"}</b>
            </div>
            <div className="score">
              综合
              <b>{result?.scores.overallScore ?? "-"}</b>
            </div>
          </div>
          <p>
            <strong>为什么能穿：</strong>
            {(result?.wearableReasons ?? []).join("；") || "-"}
          </p>
          <p>
            <strong>为什么不够好：</strong>
            {(result?.weakReasons ?? []).join("；") || "-"}
          </p>
          <p>
            <strong>缺什么单品：</strong>
            {(result?.missingItems ?? []).join("；") || "-"}
          </p>
        </article>

        <article className="card grid">
          <h3>搭配预览</h3>
          <OutfitReveal
            src={result ? `/api/files/${result.renderedImagePath}` : undefined}
            alt="AI 搭配预览"
            transitionKey={transitionKey}
            loading={generating}
          />
          <p>{result?.logicText ?? "等待生成"}</p>
          {result?.layerPlan?.length ? (
            <div className="stack">
              {result.layerPlan.map((item, index) => (
                <span key={`${item}-${index}`} className="pill">
                  分层 {index + 1}：{item}
                </span>
              ))}
            </div>
          ) : null}
          {result ? (
            <div className="stack">
              <span className="pill">城市：{result.weather.city}</span>
              <span className="pill">体感：{Math.round(result.weather.apparentTemperatureC)}°C</span>
              <span className="pill">
                厚度建议：{result.weather.recommendedThickness.min}-{result.weather.recommendedThickness.max}
              </span>
            </div>
          ) : null}
          {message ? <p>{message}</p> : null}
        </article>
      </div>

      {result ? (
        <article className="card grid">
          <h3>已选单品与替换</h3>
          <div className="garment-grid">
            {result.selectedGarments.map((garment) => {
              const hint = result.replacementHints.find((item) => item.garmentId === garment.id);
              return (
                <article key={garment.id} className="garment-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="preview" src={`/api/files/${garment.imagePath}`} alt={garment.name} />
                  <div className="kv">
                    <h3>{garment.name}</h3>
                    <p>大类：{majorLabel(garment.majorCategory)}</p>
                    <p>厚度：{garment.thicknessLevel ?? "-"}</p>
                    <p>颜色系：{garment.colorFamily ?? "-"}</p>
                  </div>
                  <button className="secondary" disabled={generating} onClick={() => void generate(garment.id)}>
                    替换这件
                  </button>
                  <div className="stack">
                    {(hint?.candidates ?? []).map((item) => (
                      <span key={item.id} className="pill">
                        候选：{item.name}
                      </span>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </article>
      ) : null}

      <article className="card grid">
        <h3>历史搭配</h3>
        {loadingHistory ? <p className="muted">历史搭配加载中...</p> : null}
        {!loadingHistory && recentOutfits.length === 0 ? <p className="muted">暂无历史搭配，先生成一套。</p> : null}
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
                <span className="pill">评分：{item.overallScore ?? "-"}</span>
                <button className="secondary" onClick={() => openHistory(item)}>
                  查看
                </button>
                <button
                  className="secondary"
                  onClick={() => void updateFavorite(item.id, !item.isFavorite)}
                  disabled={togglingFavoriteId === item.id}
                >
                  {togglingFavoriteId === item.id ? "处理中..." : item.isFavorite ? "取消收藏" : "收藏"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}
