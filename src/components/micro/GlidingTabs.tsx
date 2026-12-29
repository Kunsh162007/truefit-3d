"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface GlidingTabItem {
  id: string;
  label: React.ReactNode;
  disabled?: boolean;
  title?: string;
}

interface GlidingTabsProps {
  items: GlidingTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  variant?: "segmented" | "valance" | "subrack" | "chips";
  className?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
  role?: "tablist" | "navigation";
}

interface PillBox {
  x: number;
  y: number;
  w: number;
  h: number;
  ready: boolean;
}

/**
 * #3 Tab Pill Glide: FLIP-measured sliding background indicator + subtle hover ghost pill.
 */
export default function GlidingTabs({
  items,
  activeId,
  onChange,
  variant = "segmented",
  className = "",
  style,
  ariaLabel,
  role = "tablist",
}: GlidingTabsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeBox, setActiveBox] = useState<PillBox>({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ready: false,
  });
  const [ghostBox, setGhostBox] = useState<PillBox>({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ready: false,
  });

  const measureButton = useCallback((id: string): PillBox => {
    const btn = btnRefs.current[id];
    if (!btn) return { x: 0, y: 0, w: 0, h: 0, ready: false };
    return {
      x: btn.offsetLeft,
      y: btn.offsetTop,
      w: btn.offsetWidth,
      h: btn.offsetHeight,
      ready: btn.offsetWidth > 0 && btn.offsetHeight > 0,
    };
  }, []);

  const syncActive = useCallback(() => {
    setActiveBox(measureButton(activeId));
  }, [activeId, measureButton]);

  useLayoutEffect(() => {
    syncActive();
  }, [syncActive, items]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => syncActive());
      ro.observe(el);
      Object.values(btnRefs.current).forEach((b) => {
        if (b) ro.observe(b);
      });
      return () => ro.disconnect();
    }
    window.addEventListener("resize", syncActive);
    return () => window.removeEventListener("resize", syncActive);
  }, [syncActive, items]);

  useEffect(() => {
    if (!hoveredId || hoveredId === activeId) {
      setGhostBox((prev) => ({ ...prev, ready: false }));
      return;
    }
    setGhostBox(measureButton(hoveredId));
  }, [hoveredId, activeId, measureButton]);

  const segmentedCols =
    variant === "segmented" ? `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` : undefined;

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      className={`mi-glide-tabs mi-glide-tabs--${variant} ${className}`.trim()}
      style={{
        gridTemplateColumns: segmentedCols,
        ...style,
      }}
      onMouseLeave={() => setHoveredId(null)}
    >
      <span
        aria-hidden="true"
        className="mi-glide-ghost"
        style={{
          opacity: ghostBox.ready ? 1 : 0,
          width: ghostBox.w,
          height: ghostBox.h,
          transform: `translate3d(${ghostBox.x}px, ${ghostBox.y}px, 0)`,
        }}
      />

      <span
        aria-hidden="true"
        className="mi-glide-indicator"
        style={{
          opacity: activeBox.ready ? 1 : 0,
          width: activeBox.w,
          height: activeBox.h,
          transform: `translate3d(${activeBox.x}px, ${activeBox.y}px, 0)`,
        }}
      />

      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(node) => {
              btnRefs.current[item.id] = node;
            }}
            type="button"
            role={role === "tablist" ? "tab" : undefined}
            aria-selected={role === "tablist" ? isActive : undefined}
            disabled={item.disabled}
            title={item.title}
            className={`mi-glide-tab-btn ${isActive ? "active" : ""}`}
            style={item.disabled ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
            onMouseEnter={() => {
              if (!item.disabled) setHoveredId(item.id);
            }}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
