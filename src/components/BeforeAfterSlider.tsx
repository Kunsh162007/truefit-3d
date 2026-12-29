"use client";

import React, { useRef, useState } from "react";

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
}

export default function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = "BEFORE",
  afterLabel = "TRY-ON",
}: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    setSplitPct(pct);
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={(e) => {
        setDragging(true);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (dragging) updateFromClientX(e.clientX);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerLeave={() => setDragging(false)}
      style={{
        position: "relative",
        display: "inline-block",
        maxWidth: "100%",
        maxHeight: "66vh",
        userSelect: "none",
        touchAction: "none",
        cursor: "ew-resize",
      }}
    >
      {/* Try-On After Image (base layer) */}
      <img
        src={afterUrl}
        alt="Try-On Result"
        draggable={false}
        style={{
          width: "auto",
          height: "auto",
          maxWidth: "100%",
          maxHeight: "66vh",
          objectFit: "contain",
          display: "block",
          borderRadius: 10,
        }}
      />

      {/* Original Before Photo (clipped layer) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
        }}
      >
        <img
          src={beforeUrl}
          alt="Original Photo"
          draggable={false}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            display: "block",
            borderRadius: 10,
          }}
        />
      </div>

      {/* Labels */}
      <span
        style={{
          position: "absolute",
          bottom: 12,
          left: 12,
          background: "rgba(36, 24, 18, 0.86)",
          color: "#fff7ea",
          fontSize: "0.7rem",
          fontWeight: 700,
          padding: "3px 8px",
          borderRadius: 6,
          pointerEvents: "none",
        }}
      >
        {beforeLabel}
      </span>
      <span
        style={{
          position: "absolute",
          bottom: 12,
          right: 12,
          background: "rgba(184, 90, 58, 0.94)",
          color: "#fff7ea",
          fontSize: "0.7rem",
          fontWeight: 700,
          padding: "3px 8px",
          borderRadius: 6,
          pointerEvents: "none",
        }}
      >
        {afterLabel}
      </span>

      {/* Divider + Bouncing Handle */}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: `${splitPct}%`,
          width: 2,
          background: "#fff7ea",
          boxShadow: "0 0 8px rgba(0,0,0,0.45)",
          pointerEvents: "none",
        }}
      >
        <div
          className="tf-slider-bounce"
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            marginTop: -17,
            marginLeft: -17,
            width: 34,
            height: 34,
            borderRadius: "50%",
            background: "#2c1b11",
            color: "#fae4b0",
            border: "2px solid #e9c17a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "0.78rem",
            fontWeight: 800,
            boxShadow: "0 4px 12px rgba(0,0,0,0.28)",
          }}
        >
          ↔
        </div>
      </div>
    </div>
  );
}
