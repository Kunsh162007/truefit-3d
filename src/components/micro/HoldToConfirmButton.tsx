"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

interface HoldToConfirmButtonProps {
  onConfirm: () => void;
  holdMs?: number;
  idleLabel: React.ReactNode;
  holdingLabel?: React.ReactNode;
  confirmedLabel?: React.ReactNode;
  variant?: "accent" | "danger" | "pill";
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  ariaLabel?: string;
}

/**
 * #9 Hold to Confirm: linear progress sweep + SVG circular ring that requires sustained press
 * to confirm sensitive or high-intent actions, rewinding smoothly if released early.
 */
export default function HoldToConfirmButton({
  onConfirm,
  holdMs = 850,
  idleLabel,
  holdingLabel = "Keep holding…",
  confirmedLabel = "Confirmed",
  variant = "accent",
  disabled = false,
  className = "",
  style,
  title,
  ariaLabel,
}: HoldToConfirmButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [nudge, setNudge] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startAtRef = useRef(0);
  const holdingRef = useRef(false);
  const progressRef = useRef(0);

  const stopLoop = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopLoop();
  }, []);

  function startHold() {
    if (disabled || confirmed || holdingRef.current) return;
    stopLoop();
    holdingRef.current = true;
    setHolding(true);
    setNudge(false);
    startAtRef.current = performance.now() - progressRef.current * holdMs;

    const tick = (now: number) => {
      if (!holdingRef.current) return;
      const elapsed = now - startAtRef.current;
      const next = Math.max(0, Math.min(1, elapsed / holdMs));
      progressRef.current = next;
      setProgress(next);

      if (next >= 1) {
        holdingRef.current = false;
        setHolding(false);
        setConfirmed(true);
        progressRef.current = 0;
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(20);
        }
        onConfirm();
        window.setTimeout(() => {
          setConfirmed(false);
          setProgress(0);
        }, 900);
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }

  function releaseEarly() {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    stopLoop();

    if (progressRef.current > 0.08 && progressRef.current < 1) {
      setNudge(true);
      window.setTimeout(() => setNudge(false), 360);
    }

    const rewind = () => {
      progressRef.current = Math.max(0, progressRef.current - 0.06);
      setProgress(progressRef.current);
      if (progressRef.current > 0 && !holdingRef.current) {
        rafRef.current = window.requestAnimationFrame(rewind);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = window.requestAnimationFrame(rewind);
  }

  const palette =
    variant === "danger"
      ? {
          bg: "var(--rose-soft)",
          border: "var(--rose-border)",
          color: "var(--rose-ink)",
          fill: "rgba(185, 28, 28, 0.22)",
          pad: "9px 14px",
          font: "0.82rem",
          radius: 10,
        }
      : variant === "pill"
      ? {
          bg: "var(--surface)",
          border: "var(--border-strong)",
          color: "var(--ink-soft)",
          fill: "rgba(184, 90, 58, 0.25)",
          pad: "4px 10px",
          font: "0.72rem",
          radius: 999,
        }
      : {
          bg: "var(--accent)",
          border: "var(--accent)",
          color: "var(--accent-contrast)",
          fill: "rgba(233, 193, 122, 0.36)",
          pad: "12px 16px",
          font: "0.88rem",
          radius: 12,
        };

  const r = 6.5;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - progress);

  return (
    <button
      type="button"
      disabled={disabled}
      title={title ?? "Press and hold to confirm"}
      aria-label={ariaLabel}
      className={`mi-hold-btn ${holding ? "is-holding" : ""} ${
        nudge ? "is-nudge" : ""
      } ${className}`.trim()}
      style={{
        background: palette.bg,
        border: `1px solid ${palette.border}`,
        color: palette.color,
        padding: palette.pad,
        fontSize: palette.font,
        borderRadius: palette.radius,
        opacity: disabled ? 0.55 : 1,
        ...style,
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        startHold();
      }}
      onPointerUp={releaseEarly}
      onPointerCancel={releaseEarly}
      onPointerLeave={releaseEarly}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          releaseEarly();
        }
      }}
    >
      <span
        className="mi-hold-fill"
        aria-hidden="true"
        style={{
          background: palette.fill,
          transform: `scaleX(${progress.toFixed(3)})`,
        }}
      />
      <span className="mi-hold-content">
        {confirmed ? (
          <>
            <Check size={14} strokeWidth={2.8} />
            <span>{confirmedLabel}</span>
          </>
        ) : (
          <>
            {holding && (
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <circle
                  cx="8"
                  cy="8"
                  r={r}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.28"
                  strokeWidth="2"
                />
                <circle
                  cx="8"
                  cy="8"
                  r={r}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 8 8)"
                />
              </svg>
            )}
            <span>{holding ? holdingLabel : idleLabel}</span>
          </>
        )}
      </span>
    </button>
  );
}
