"use client";

import { useEffect, useState } from "react";

interface OutfitRevealProps {
  src?: string;
  alt?: string;
  transitionKey?: string | number;
  loading?: boolean;
}

export function OutfitReveal({ src, alt = "穿搭图", transitionKey, loading = false }: OutfitRevealProps) {
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    setImageReady(false);
  }, [src, transitionKey]);

  return (
    <div className={`reveal-stage ${imageReady ? "image-ready" : ""} ${loading ? "loading" : ""}`}>
      <div className="mannequin-layer" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/mannequin-base-182-75.png" alt="" />
      </div>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="outfit-layer"
          src={src}
          alt={alt}
          onLoad={() => setImageReady(true)}
          onError={() => setImageReady(false)}
        />
      ) : null}
      <div className="scanline" aria-hidden />
    </div>
  );
}
