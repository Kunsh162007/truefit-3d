"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";

interface ProgressMorphButtonProps {
  loading: boolean;
  progress?: number;
  hasError?: boolean;
  idleContent: React.ReactNode;
  loadingLabel?: string;
  doneLabel?: string;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * #7 Button to Progress: morphs smoothly from an action CTA into a live progress track
 * with shimmer sheen, snaps to 100%, and briefly celebrates completion before settling.
 */
export default function ProgressMorphButton({
  loading,
  progress,
  hasError = false,
  idleContent,
  loadingLabel = "Processing…",
  doneLabel = "Ready!",
  disabled = false,
  onClick,
  className = "tf-primary-indigo-btn",
  style,
}: ProgressMorphButtonProps) {
  const [simProgress, setSimProgress] = useState(0);
  const [showDone, setShowDone] = useState(false);
  const prevLoadingRef = useRef(false);

  useEffect(() => {
    if (loading) {
      setShowDone(false);
      prevLoadingRef.current = true;
      if (typeof progress === "number") return;
      setSimProgress(10);
      const timer = window.setInterval(() => {
        setSimProgress((p) => {
          const remaining = 92 - p;
          if (remaining <= 0.6) return p;
          return Math.min(92, p + Math.max(1.4, remaining * 0.14));
        });
      }, 240);
      return () => window.clearInterval(timer);
    }

    if (prevLoadingRef.current && !hasError) {
      prevLoadingRef.current = false;
      setSimProgress(100);
      setShowDone(true);
      const t = window.setTimeout(() => {
        setShowDone(false);
        setSimProgress(0);
      }, 750);
      return () => window.clearTimeout(t);
    }
    prevLoadingRef.current = false;
    setSimProgress(0);
  }, [loading, hasError, progress]);

  const pct = loading
    ? Math.max(4, Math.min(99, typeof progress === "number" ? progress : Math.round(simProgress)))
    : showDone
    ? 100
    : 0;

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`mi-progress-btn ${loading ? "is-loading" : ""} ${
        showDone ? "is-done" : ""
      } ${className}`.trim()}
      style={{
        ["--mi-prog" as string]: `${(pct / 100).toFixed(3)}`,
        ...style,
      }}
    >
      {(loading || showDone) && <span className="mi-progress-fill" aria-hidden="true" />}
      {loading && <span className="mi-progress-sheen" aria-hidden="true" />}

      <span className="mi-progress-content">
        {showDone ? (
          <>
            <Check size={16} strokeWidth={2.8} />
            <span>{doneLabel}</span>
          </>
        ) : loading ? (
          <span>
            {loadingLabel} ({pct}%)
          </span>
        ) : (
          idleContent
        )}
      </span>
    </button>
  );
}
