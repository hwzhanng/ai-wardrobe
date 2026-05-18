"use client";

import { useEffect, useState } from "react";

interface ConfigPayload {
  hasGeminiKey: boolean;
  maskedKey: string;
  models: { text: string; image: string; imageFallback: string };
  weather: { lat: string; lon: string };
}

export default function SettingsPage() {
  const [config, setConfig] = useState<ConfigPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState("");
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [textModel, setTextModel] = useState("");
  const [imageModel, setImageModel] = useState("");
  const [imageFallbackModel, setImageFallbackModel] = useState("");
  const [weatherLat, setWeatherLat] = useState("");
  const [weatherLon, setWeatherLon] = useState("");

  const load = async () => {
    const res = await fetch("/api/system/config", { cache: "no-store" });
    const data = (await res.json()) as ConfigPayload;
    setConfig(data);
    setTextModel(data.models.text);
    setImageModel(data.models.image);
    setImageFallbackModel(data.models.imageFallback);
    setWeatherLat(data.weather.lat);
    setWeatherLon(data.weather.lon);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const runTest = async () => {
    setTesting(true);
    setFeedback("");
    try {
      const response = await fetch("/api/system/test-gemini", { method: "POST" });
      const json = await response.json();
      if (!response.ok) {
        setFeedback(`连通测试失败：${json.message ?? "未知错误"}`);
      } else {
        setFeedback(`连通测试成功：${json.model}`);
      }
    } catch (error) {
      setFeedback(`连通测试失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setTesting(false);
    }
  };

  const saveConfig = async () => {
    setSaving(true);
    setFeedback("");
    try {
      const response = await fetch("/api/system/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geminiApiKey: geminiApiKey || undefined,
          textModel,
          imageModel,
          imageFallbackModel,
          weatherLat,
          weatherLon
        })
      });
      const data = await response.json();
      if (!response.ok) {
        setFeedback(`保存失败：${data.message ?? "未知错误"}`);
      } else {
        setFeedback("配置已写入 .env.local");
        setGeminiApiKey("");
        await load();
      }
    } catch (error) {
      setFeedback(`保存失败：${error instanceof Error ? error.message : "未知错误"}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="grid">
      <article className="card kv">
        <h2>系统设置</h2>
        <p className="muted">修改模型与天气定位参数。此页只作用于当前本机项目。</p>
      </article>

      <article className="card">
        {loading && <p>正在加载配置...</p>}
        {!loading && config ? (
          <div className="grid">
            <div className="stack">
              <span className="pill">API Key：{config.hasGeminiKey ? "已配置" : "未配置"}</span>
              <span className="pill">掩码：{config.maskedKey || "-"}</span>
            </div>
            <div className="grid grid-2">
              <div>
                <label>Gemini API Key（留空则保持当前）</label>
                <input value={geminiApiKey} onChange={(event) => setGeminiApiKey(event.target.value)} placeholder="AIza..." />
              </div>
              <div>
                <label>文本模型</label>
                <input value={textModel} onChange={(event) => setTextModel(event.target.value)} />
              </div>
              <div>
                <label>图像模型</label>
                <input value={imageModel} onChange={(event) => setImageModel(event.target.value)} />
              </div>
              <div>
                <label>图像回退模型</label>
                <input value={imageFallbackModel} onChange={(event) => setImageFallbackModel(event.target.value)} />
              </div>
              <div>
                <label>天气纬度</label>
                <input value={weatherLat} onChange={(event) => setWeatherLat(event.target.value)} />
              </div>
              <div>
                <label>天气经度</label>
                <input value={weatherLon} onChange={(event) => setWeatherLon(event.target.value)} />
              </div>
            </div>
            <div className="stack">
              <button className="secondary" onClick={saveConfig} disabled={saving}>
                {saving ? "保存中..." : "保存配置"}
              </button>
              <button onClick={runTest} disabled={testing}>
                {testing ? "测试中..." : "测试 Gemini 连通性"}
              </button>
            </div>
            {feedback ? <p>{feedback}</p> : null}
          </div>
        ) : null}
      </article>
    </section>
  );
}
