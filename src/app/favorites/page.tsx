"use client";

import { useEffect, useState } from "react";

type Outfit = {
  id: string;
  name: string;
  renderedImagePath: string | null;
  overallScore: number | null;
  evaluationText: string | null;
};

export default function FavoritesPage() {
  const [list, setList] = useState<Outfit[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/outfits?favorite=1", { cache: "no-store" });
    const data = (await res.json()) as Outfit[];
    setList(data);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="grid">
      <article className="card kv">
        <h2>收藏搭配</h2>
        <p className="muted">这里展示你标记过的高质量搭配。</p>
      </article>

      <article className="card">
        {loading ? <p>正在加载收藏...</p> : null}
        {!loading && list.length === 0 ? <p>还没有收藏搭配。</p> : null}
        <div className="grid grid-2">
          {list.map((outfit) => (
            <article key={outfit.id} className="card kv">
              <h3>{outfit.name}</h3>
              <span className="pill">综合评分：{outfit.overallScore ?? "-"}</span>
              {outfit.renderedImagePath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="preview" src={`/api/files/${outfit.renderedImagePath}`} alt={outfit.name} />
              ) : null}
              <p>{outfit.evaluationText ?? "暂无评估文本。"}</p>
            </article>
          ))}
        </div>
      </article>
    </section>
  );
}
