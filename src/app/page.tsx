"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { OutfitReveal } from "@/components/outfit-reveal";

type DashboardPayload = {
  weather: {
    temperatureC: number;
    apparentTemperatureC: number;
    weatherCode: number;
    weatherLabel: string;
    season: string;
    seasonLabel: string;
    thicknessRange: { min: number; max: number };
    city: string;
    admin1: string;
    country: string;
  };
  stats: {
    garmentsTotal: number;
    garmentsReady: number;
    garmentsDraft: number;
    outfitsTotal: number;
    favorites: number;
    likes: number;
    dislikes: number;
  };
  categoryStats: Record<string, number>;
  presetSuggestions: Array<{ title: string; combo: string; note: string }>;
  wardrobeGaps: Array<{ level: "high" | "medium"; title: string; detail: string }>;
  recentOutfits: Array<{
    id: string;
    name: string;
    overallScore: number | null;
    renderedImagePath: string | null;
    createdAt: string;
  }>;
};

type GenerateResult = {
  outfitId: string;
  renderedImagePath: string;
  logicText: string;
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
};

const CATEGORY_LABELS: Record<string, string> = {
  top: "上装",
  bottom: "下装",
  outerwear: "外套",
  shoes: "鞋履",
  onepiece: "连体/套装",
  accessory: "配饰",
  other: "其他"
};

export default function HomePage() {
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [jobProgress, setJobProgress] = useState<{ percent: number; message: string }>({ percent: 0, message: "等待生成" });
  const [transitionKey, setTransitionKey] = useState(0);

  const loadDashboard = async () => {
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/system/dashboard", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        setMessage(`首页数据加载失败：${data.message ?? "未知错误"}`);
      } else {
        setDashboard(data as DashboardPayload);
      }
    } catch (error) {
      setMessage(`首页数据加载失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const generateToday = async () => {
    setGenerating(true);
    setMessage("");
    setJobProgress({ percent: 1, message: "任务创建中" });
    try {
      const response = await fetch("/api/outfits/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ async: true })
      });
      const data = await response.json();
      if (!response.ok || !data.jobId) {
        setMessage(`生成失败：${data.message ?? "未知错误"}`);
        return;
      }

      while (true) {
        const jobRes = await fetch(`/api/jobs/${data.jobId}`, { cache: "no-store" });
        const job = (await jobRes.json()) as {
          status: "pending" | "running" | "done" | "failed";
          resultJson: unknown;
          errorText: string | null;
        };

        const progress = (job.resultJson as { progress?: { percent?: number; message?: string } } | null)?.progress;
        if (progress) {
          setJobProgress({
            percent: Math.max(1, Math.min(99, Number(progress.percent ?? 1))),
            message: String(progress.message ?? "处理中")
          });
        }

        if (job.status === "done") {
          setJobProgress({ percent: 100, message: "生成完成" });
          setResult(job.resultJson as GenerateResult);
          break;
        }
        if (job.status === "failed") {
          throw new Error(job.errorText || "生成失败");
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
      }

      setTransitionKey((value) => value + 1);
      await loadDashboard();
    } catch (error) {
      setMessage(`生成失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setGenerating(false);
    }
  };

  const categoryEntries = useMemo(() => {
    if (!dashboard) return [];
    return Object.entries(dashboard.categoryStats).sort((a, b) => b[1] - a[1]);
  }, [dashboard]);

  return (
    <section className="grid">
      <article className="hero dashboard-hero">
        <div className="hero-main">
          <span className="hero-kicker">本地私有 · Gemini 3.1</span>
          <h1>今日穿什么</h1>
          <p>主页只做一件事：读取今天天气，给出厚度建议，并一键生成可穿搭配。</p>
          <div className="dashboard-actions">
            <button onClick={generateToday} disabled={generating}>
              {generating ? "正在生成..." : "一键生成今日搭配"}
            </button>
            <Link className="action-link" href="/outfit">
              进入搭配工作台
            </Link>
            <Link className="action-link" href="/wardrobe">
              管理衣橱分类
            </Link>
          </div>
          {generating ? (
            <div className="grid" style={{ marginTop: 10 }}>
              <div className="progress-track">
                <span style={{ width: `${jobProgress.percent}%` }} />
              </div>
              <small style={{ color: "rgba(244,240,233,0.9)" }}>{jobProgress.message}</small>
            </div>
          ) : null}
        </div>
        <div className="weather-panel">
          <h3>天气窗口</h3>
          <p className="muted">
            {loading || !dashboard
              ? "加载中..."
              : `${dashboard.weather.city} · ${dashboard.weather.seasonLabel} · ${dashboard.weather.weatherLabel}`}
          </p>
          <div className="weather-temp">
            <b>{loading || !dashboard ? "--" : `${Math.round(dashboard.weather.apparentTemperatureC)}°C`}</b>
            <small>体感温度</small>
          </div>
          <div className="stack">
            <span className="pill">实测：{loading || !dashboard ? "-" : `${Math.round(dashboard.weather.temperatureC)}°C`}</span>
            <span className="pill">
              建议厚度：{loading || !dashboard ? "-" : `${dashboard.weather.thicknessRange.min}-${dashboard.weather.thicknessRange.max}`}
            </span>
          </div>
        </div>
      </article>

      <div className="dashboard-grid">
        <article className="card grid">
          <h2>今日生成结果</h2>
          <OutfitReveal
            src={result ? `/api/files/${result.renderedImagePath}` : undefined}
            alt="今日搭配预览"
            transitionKey={transitionKey}
            loading={generating}
          />
          {result ? (
            <>
              <div className="score-grid">
                <div className="score">
                  应季度
                  <b>{result.scores.seasonFitScore}</b>
                </div>
                <div className="score">
                  配色协调
                  <b>{result.scores.colorHarmonyScore}</b>
                </div>
                <div className="score">
                  可穿性
                  <b>{result.scores.wearabilityScore}</b>
                </div>
                <div className="score">
                  综合
                  <b>{result.scores.overallScore}</b>
                </div>
              </div>
              <div className="grid">
                <p>
                  <strong>为什么能穿：</strong>
                  {(result.wearableReasons ?? []).join("；") || "-"}
                </p>
                <p>
                  <strong>为什么还不够好：</strong>
                  {(result.weakReasons ?? []).join("；") || "-"}
                </p>
                <p>
                  <strong>缺什么单品：</strong>
                  {(result.missingItems ?? []).join("；") || "-"}
                </p>
              </div>
            </>
          ) : (
            <p className="muted">点击上方按钮后，这里会显示从“空白假人”渐变到“完整上身”的动画预览。</p>
          )}
          {message ? <p>{message}</p> : null}
        </article>

        <article className="card grid">
          <h2>衣橱统计</h2>
          <div className="stats-line">
            <span className="pill">总衣物：{dashboard?.stats.garmentsTotal ?? "-"}</span>
            <span className="pill">可用：{dashboard?.stats.garmentsReady ?? "-"}</span>
            <span className="pill">处理中：{dashboard?.stats.garmentsDraft ?? "-"}</span>
            <span className="pill">喜欢：{dashboard?.stats.likes ?? "-"}</span>
          </div>
          <div className="overview-grid">
            {categoryEntries.map(([key, count]) => (
              <div key={key} className="overview-tile">
                <small>{CATEGORY_LABELS[key] ?? key}</small>
                <b>{count}</b>
              </div>
            ))}
          </div>
        </article>

        <article className="card grid">
          <h2>预设搭配建议</h2>
          <div className="grid">
            {(dashboard?.presetSuggestions ?? []).map((item) => (
              <div key={item.title} className="suggestion-item">
                <h3>{item.title}</h3>
                <p>{item.combo}</p>
                <small>{item.note}</small>
              </div>
            ))}
          </div>
        </article>

        <article className="card grid">
          <h2>衣橱缺口</h2>
          {(dashboard?.wardrobeGaps ?? []).length === 0 ? <p className="muted">当前衣橱结构基本完整。</p> : null}
          <div className="grid">
            {(dashboard?.wardrobeGaps ?? []).map((gap) => (
              <div key={gap.title} className="suggestion-item">
                <h3>{gap.level === "high" ? "高优先级" : "中优先级"} · {gap.title}</h3>
                <small>{gap.detail}</small>
              </div>
            ))}
          </div>
        </article>

        <article className="card grid">
          <h2>最近穿搭</h2>
          {(dashboard?.recentOutfits ?? []).length === 0 ? <p className="muted">暂无历史搭配，先生成一套。</p> : null}
          <div className="history-list">
            {(dashboard?.recentOutfits ?? []).map((item) => (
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
                <span className="pill">评分：{item.overallScore ?? "-"}</span>
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
}
