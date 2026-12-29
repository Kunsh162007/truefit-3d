"use client";

import React, { useEffect, useState } from "react";
import { Pause, Play, RotateCw, Sparkles, Zap } from "lucide-react";
import GlidingTabs from "@/components/micro/GlidingTabs";
import SquashToggle from "@/components/micro/SquashToggle";
import { SizeCode, ThreeDJobRecord, ThreeDMode } from "@/types/truefit";

interface ThreeDTurntableProps {
  job: ThreeDJobRecord | null;
  loading: boolean;
  mode: ThreeDMode;
  selectedSize: SizeCode;
  posterUrl?: string;
  onModeChange: (mode: ThreeDMode) => void;
  onGenerate: (mode: ThreeDMode) => void;
}

export default function ThreeDTurntable({
  job,
  loading,
  mode,
  selectedSize,
  posterUrl,
  onModeChange,
  onGenerate,
}: ThreeDTurntableProps) {
  const [autoRotate, setAutoRotate] = useState(true);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!job?.glbDataUrl) {
      setBlobSrc(null);
      return;
    }
    try {
      const comma = job.glbDataUrl.indexOf(",");
      const b64 = comma >= 0 ? job.glbDataUrl.slice(comma + 1) : job.glbDataUrl;
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" }));
      setBlobSrc(objectUrl);
      return () => {
        URL.revokeObjectURL(objectUrl);
      };
    } catch {
      setBlobSrc(null);
      return;
    }
  }, [job?.glbDataUrl]);

  const viewerSrc = blobSrc || job?.glbUrl || null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Fast 3D (~3s) vs HD 3D (~18s) Toggle */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          background: "var(--surface-elevated)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          padding: "8px 10px",
        }}
      >
        <GlidingTabs
          variant="segmented"
          ariaLabel="3D rendering speed"
          activeId={mode}
          onChange={(nextMode) => onModeChange(nextMode as ThreeDMode)}
          items={[
            {
              id: "fast",
              label: (
                <>
                  <Zap size={13} /> Fast 3D (~3s)
                </>
              ),
            },
            {
              id: "hd",
              label: (
                <>
                  <Sparkles size={13} /> HD 3D (~18s)
                </>
              ),
            },
          ]}
        />
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--ink)",
              borderRadius: 999,
              padding: "3px 9px",
              fontSize: "0.74rem",
              fontWeight: 700,
            }}
          >
            <SquashToggle
              size="sm"
              checked={autoRotate}
              onChange={(next) => setAutoRotate(next)}
              ariaLabel="Toggle 360 auto-spin"
              onIcon={<Play size={9} />}
              offIcon={<Pause size={9} />}
              label={<span>{autoRotate ? "Spinning" : "Paused"}</span>}
            />
          </div>
          <button
            type="button"
            onClick={() => onGenerate(mode)}
            disabled={loading}
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--ink)",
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
      </div>

      {/* Warm Atelier Dark-Walnut 3D Stage */}
      <div
        style={{
          background: "radial-gradient(circle at 50% 35%, #3a2417 0%, #140c08 100%)",
          borderRadius: 16,
          minHeight: 330,
          position: "relative",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          border: "1px solid rgba(214, 174, 104, 0.35)",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            zIndex: 4,
            background: "rgba(255, 245, 224, 0.14)",
            color: "#fae8ca",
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
            background: "rgba(214, 174, 104, 0.22)",
            color: "#fae8ca",
            fontSize: "0.72rem",
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 999,
          }}
        >
          Size {selectedSize} Fit
        </div>

        {loading && (
          <div style={{ textAlign: "center", color: "#fae8ca", padding: 24 }}>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: 6 }}>
              Turning your try-on into a 360° 3D model…
            </div>
            <div style={{ fontSize: "0.78rem", color: "#d6be9b" }}>
              Erasing room background → centering frame → building compressed .glb mesh
            </div>
          </div>
        )}

        {!loading && job?.status === "success" && viewerSrc && (
          <>
            {React.createElement("model-viewer", {
              key: viewerSrc,
              src: viewerSrc,
              poster: posterUrl || undefined,
              alt: "360-degree 3D outfit preview",
              "auto-rotate": autoRotate ? true : undefined,
              "auto-rotate-delay": "200",
              "rotation-per-second": "22deg",
              "camera-controls": true,
              "camera-orbit": "0deg 86deg 108%",
              "min-camera-orbit": "auto 35deg auto",
              "max-camera-orbit": "auto 125deg auto",
              "shadow-intensity": "0.65",
              exposure: "1.08",
              "tone-mapping": "neutral",
              style: { width: "100%", height: "clamp(260px, 46dvh, 380px)", display: "block", backgroundColor: "transparent" },
            })}
            <div
              style={{
                position: "absolute",
                bottom: 14,
                width: "62%",
                height: 20,
                borderRadius: "50%",
                border: "1.5px dashed rgba(214, 174, 104, 0.52)",
                pointerEvents: "none",
              }}
            />
          </>
        )}

        {!loading && job?.status === "failed" && (
          <div style={{ textAlign: "center", color: "#fca59a", padding: 24 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>3D spin could not finish</div>
            <div style={{ fontSize: "0.8rem" }}>{job.message}</div>
          </div>
        )}
      </div>

      <p style={{ fontSize: "0.74rem", color: "var(--muted)", textAlign: "center", lineHeight: 1.4 }}>
        {job?.disclosure ??
          "360° AI-reconstructed 3D preview created from your front try-on photo (back view is AI-estimated)."}
      </p>
    </div>
  );
}
