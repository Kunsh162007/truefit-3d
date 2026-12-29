"use client";

import React, { useEffect, useRef } from "react";

interface MagneticButtonProps {
  children: React.ReactNode;
  strength?: number;
  innerStrength?: number;
  className?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
  ariaLabel?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * #6 Magnetic Button: smoothly attracts button & inner label/icon toward the cursor
 * using a damped requestAnimationFrame spring (mouse pointers only).
 */
export default function MagneticButton({
  children,
  strength = 0.28,
  innerStrength = 0.14,
  className = "",
  style,
  disabled = false,
  type = "button",
  title,
  ariaLabel,
  onClick,
}: MagneticButtonProps) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const curRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  const stepSpring = () => {
    const el = btnRef.current;
    if (!el) {
      rafRef.current = null;
      return;
    }
    const dx = targetRef.current.x - curRef.current.x;
    const dy = targetRef.current.y - curRef.current.y;
    curRef.current.x += dx * 0.22;
    curRef.current.y += dy * 0.22;

    el.style.setProperty("--mx", `${curRef.current.x.toFixed(2)}px`);
    el.style.setProperty("--my", `${curRef.current.y.toFixed(2)}px`);
    const ratio = strength > 0 ? innerStrength / strength : 0.5;
    el.style.setProperty("--ix", `${(curRef.current.x * ratio).toFixed(2)}px`);
    el.style.setProperty("--iy", `${(curRef.current.y * ratio).toFixed(2)}px`);

    if (Math.hypot(dx, dy) > 0.08 || Math.hypot(curRef.current.x, curRef.current.y) > 0.08) {
      rafRef.current = window.requestAnimationFrame(stepSpring);
    } else {
      curRef.current = { x: targetRef.current.x, y: targetRef.current.y };
      el.style.setProperty("--mx", `${curRef.current.x.toFixed(2)}px`);
      el.style.setProperty("--my", `${curRef.current.y.toFixed(2)}px`);
      el.style.setProperty("--ix", `${(curRef.current.x * ratio).toFixed(2)}px`);
      el.style.setProperty("--iy", `${(curRef.current.y * ratio).toFixed(2)}px`);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  function kickLoop() {
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(stepSpring);
    }
  }

  return (
    <button
      ref={btnRef}
      type={type}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      className={`mi-magnetic-wrap ${className}`.trim()}
      style={style}
      onPointerMove={(e) => {
        if (disabled || e.pointerType !== "mouse") return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
        const el = btnRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const ox = e.clientX - (rect.left + rect.width / 2);
        const oy = e.clientY - (rect.top + rect.height / 2);
        targetRef.current = {
          x: Math.max(-14, Math.min(14, ox * strength)),
          y: Math.max(-10, Math.min(10, oy * strength)),
        };
        kickLoop();
      }}
      onPointerLeave={() => {
        targetRef.current = { x: 0, y: 0 };
        kickLoop();
      }}
      onClick={onClick}
    >
      <span className="mi-magnetic-inner">{children}</span>
    </button>
  );
}
