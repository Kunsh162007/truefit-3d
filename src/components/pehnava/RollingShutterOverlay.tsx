"use client";

import React, { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { playShutterRollSound } from "@/components/pehnava/PehnavaAudio";

interface RollingShutterOverlayProps {
  /** Incremented whenever the user clicks Replay Shutter to re-run the animation. */
  playTrigger: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpened: () => void;
}

/**
 * Physically animated corrugated galvanized steel rolling shutter mounted inside the
 * Pehnava storefront doorway. Starts closed and smoothly rolls upwards into the
 * overhead drum box, revealing the glowing boutique interior.
 */
export default function RollingShutterOverlay({
  playTrigger,
  soundEnabled,
  onToggleSound,
  onOpened,
}: RollingShutterOverlayProps) {
  const [phase, setPhase] = useState<"closed" | "rolling" | "open">("closed");
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(false);
    setPhase("closed");

    if (typeof window !== "undefined") {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (reduced) {
        setPhase("open");
        setDismissed(true);
        onOpened();
        return;
      }
    }

    const startTimer = window.setTimeout(() => {
      setPhase("rolling");
      if (soundEnabled) {
        playShutterRollSound(1600);
      }
    }, 480);

    const finishTimer = window.setTimeout(() => {
      setPhase("open");
      onOpened();
    }, 2280);

    const unmountTimer = window.setTimeout(() => {
      setDismissed(true);
    }, 2600);

    return () => {
      window.clearTimeout(startTimer);
      window.clearTimeout(finishTimer);
      window.clearTimeout(unmountTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playTrigger]);

  if (dismissed) return null;

  return (
    <div
      className={`pn-shutter-viewport ${phase === "open" ? "is-open" : ""}`}
      aria-label="Pehnava shop shutter opening"
    >
      {/* Overhead galvanized roller drum box */}
      <div className="pn-shutter-housing" />

      {/* Left and right heavy steel guide channels */}
      <div className="pn-shutter-rail left" />
      <div className="pn-shutter-rail right" />

      {/* Moving corrugated steel curtain (physically translates upwards) */}
      <div className={`pn-shutter-curtain ${phase !== "closed" ? "is-rolling" : ""}`}>
        <div className="pn-shutter-slats" />
        {/* Subtle center vertical seam + faint weathered commercial shop marking */}
        <div className="pn-shutter-stencil">
          <span className="pn-shutter-stencil-title">Pehnava</span>
          <span className="pn-shutter-stencil-sub">Opening for the day…</span>
        </div>
        {/* Bottom lock bar with dual lift handles */}
        <div className="pn-shutter-bottom-bar">
          <span className="pn-shutter-handle" />
          <span className="pn-shutter-lock-plate" />
          <span className="pn-shutter-handle" />
        </div>
      </div>

      {/* Controls on closed/rolling shutter */}
      {phase !== "open" && (
        <div className="pn-shutter-controls">
          <button
            type="button"
            className="pn-shutter-ctrl-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSound();
            }}
            aria-label={soundEnabled ? "Mute shutter sound" : "Enable shutter sound"}
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>{soundEnabled ? "Sound On" : "Muted"}</span>
          </button>
          <button
            type="button"
            className="pn-shutter-ctrl-btn"
            onClick={(e) => {
              e.stopPropagation();
              setPhase("open");
              setDismissed(true);
              onOpened();
            }}
          >
            Skip →
          </button>
        </div>
      )}
    </div>
  );
}
