"use client";

import { useState } from "react";

type InspirationResult = {
  inspirationId: string;
  colorAnalysis: {
    dominantColors?: string[];
    accentColors?: string[];
    colorRelations?: string;
  };
  styleAnalysis: string;
  mimicOutfitId: string | null;
};

type OutfitDetail = {
  id: string;
  renderedImagePath: string | null;
  evaluationText: string | null;
};

export default function InspirationPage() {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<InspirationResult | null>(null);
  const [mimicOutfit, setMimicOutfit] = useState<OutfitDetail | null>(null);

  const upload = async () => {
    if (!file) {
      setMessage("请先选择博主穿搭图片。");
      return;
    }

    setLoading(true);
    setMessage("");
    setResult(null);
    setMimicOutfit(null);

    const form = new FormData();
    form.append("title", title || "博主穿搭");
    form.append("file", file);

    try {
      const response = await fetch("/api/inspirations/upload", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) {
        setMessage(`处理失败：${data.message ?? "未知错误"}`);
      } else {
        const parsed = data as InspirationResult;
        setResult(parsed);
        if (parsed.mimicOutfitId) {
          const outfitRes = await fetch(`/api/outfits/${parsed.mimicOutfitId}`, { cache: "no-store" });
          if (outfitRes.ok) {
            setMimicOutfit((await outfitRes.json()) as OutfitDetail);
          }
        }
      }
    } catch (error) {
      setMessage(`处理失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="grid">
      <article className="card grid">
        <h2>博主穿搭借鉴</h2>
        <p className="muted">上传博主图后自动输出配色分析、风格分析，并尝试从衣橱复刻。</p>
        <div className="grid grid-2">
          <div>
            <label>主题标签（可选）</label>
            <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：极简通勤男装" />
          </div>
          <div>
            <label>博主穿搭图片</label>
            <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </div>
        </div>
        <div className="stack">
          <button onClick={upload} disabled={loading}>
            {loading ? "分析中..." : "上传并分析"}
          </button>
        </div>
        {message ? <p>{message}</p> : null}
      </article>

      {result ? (
        <article className="card grid">
          <h2>分析结果</h2>
          <div className="stack">
            {(result.colorAnalysis?.dominantColors ?? []).map((item) => (
              <span key={`dom-${item}`} className="pill">
                主色：{item}
              </span>
            ))}
            {(result.colorAnalysis?.accentColors ?? []).map((item) => (
              <span key={`acc-${item}`} className="pill">
                点缀色：{item}
              </span>
            ))}
          </div>
          <p>配色关系：{result.colorAnalysis?.colorRelations ?? "-"}</p>
          <p>风格分析：{result.styleAnalysis || "-"}</p>

          {mimicOutfit?.renderedImagePath ? (
            <div className="grid">
              <h3>自动复刻结果</h3>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="preview" src={`/api/files/${mimicOutfit.renderedImagePath}`} alt="复刻搭配" />
              <p>{mimicOutfit.evaluationText ?? "-"}</p>
            </div>
          ) : (
            <p className="muted">当前暂无复刻图，可补充更多可用衣物提高匹配效果。</p>
          )}
        </article>
      ) : null}
    </section>
  );
}
