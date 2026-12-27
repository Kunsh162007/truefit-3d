"use client";

import React from "react";
import { RotateCw, Sparkles, Zap } from "lucide-react";
import { SizeCode, ThreeDJobRecord, ThreeDMode } from "@/types/truefit";

interface ThreeDTurntableProps {
  job: ThreeDJobRecord | null;
  loading: boolean;
  mode: ThreeDMode;
  selectedSize: SizeCode;
  onModeChange: (mode: ThreeDMode) => void;
  onGenerate: (mode: ThreeDMode) => void;
}

export default function ThreeDTurntable({
  job,
  loading,
  mode,
  selectedSize,
  onModeChange,
  onGenerate,
}: ThreeDTurntableProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Fast 3D (~3s) vs HD 3D (~18s) Toggle */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: 12,
          padding: "8px 10px",
        }}
      >
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => onModeChange("fast")}
            style={{
              border: "none",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: "0.76rem",
              fontWeight: 700,
              background: mode === "fast" ? "#111827" : "transparent",
              color: mode === "fast" ? "#fff" : "#475569",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Zap size={13} />
            Fast 3D (~3s)
          </button>
          <button
            type="button"
            onClick={() => onModeChange("hd")}
            style={{
              border: "none",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: "0.76rem",
              fontWeight: 700,
              background: mode === "hd" ? "#6d28d9" : "transparent",
              color: mode === "hd" ? "#fff" : "#475569",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Sparkles size={13} />
            HD 3D (~18s)
          </button>
        </div>
        <button
          type="button"
          onClick={() => onGenerate(mode)}
          disabled={loading}
          style={{
            border: "1px solid #cbd5e1",
            background: "#fff",
            color: "#0f172a",
            borderRadius: 8,
            padding: "5px 10px",
            fontSize: "0.74rem",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <RotateCw size={12} />
          Regenerate
        </button>
      </div>

      {/* Dark-Studio 3D Stage */}
      <div
        style={{
          background: "radial-gradient(circle at 50% 35%, #1e293b 0%, #090d16 100%)",
          borderRadius: 16,
          minHeight: 330,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          border: "1px solid #1e293b",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            zIndex: 4,
            background: "rgba(255,255,255,0.12)",
            color: "#e2e8f0",
            fontSize: "0.72rem",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 999,
          }}
        >
          ⟳ Drag to Spin 360°
        </div>
        <div
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            zIndex: 4,
            background: "rgba(16,185,129,0.2)",
            color: "#5eead4",
            fontSize: "0.72rem",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 999,
          }}
        >
          Size {selectedSize} Fit
        </div>

        {loading && (
          <div style={{ textAlign: "center", color: "#e2e8f0", padding: 24 }}>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: 6 }}>
              Turning your try-on into a 360° 3D model…
            </div>
            <div style={{ fontSize: "0.78rem", color: "#94a3b8" }}>
              Erasing room background → centering frame → building compressed .glb mesh
            </div>
          </div>
        )}

        {!loading && job?.status === "success" && job.glbUrl && (
          <>
            {React.createElement("model-viewer", {
              src: job.glbUrl,
              alt: "360-degree 3D outfit preview",
              "auto-rotate": true,
              "camera-controls": true,
              "shadow-intensity": "1",
              exposure: "1.05",
              style: { width: "100%", height: "330px", display: "block" },
            })}
            <div
              style={{
                position: "absolute",
                bottom: 18,
                width: "65%",
                height: 22,
                borderRadius: "50%",
                border: "1.5px dashed rgba(139,92,246,0.55)",
                pointerEvents: "none",
              }}
            />
          </>
        )}

        {!loading && job?.status === "failed" && (
          <div style={{ textAlign: "center", color: "#fda4af", padding: 24 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>3D spin could not finish</div>
            <div style={{ fontSize: "0.8rem" }}>{job.message}</div>
          </div>
        )}
      </div>

      <p style={{ fontSize: "0.74rem", color: "#64748b", textAlign: "center", lineHeight: 1.4 }}>
        {job?.disclosure ??
          "360° AI-reconstructed 3D preview created from your front try-on photo (back view is AI-estimated)."}
      </p>
    </div>
  );
}
