"use client";

import React, { useEffect, useRef } from "react";

interface VelocityTiltProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  maxTiltDeg?: number;
  /** Adds velocity-driven pendulum Z sway (great on hanging garments). */
  swayDeg?: number;
  showSheen?: boolean;
}

/**
 * #8 Velocity Tilt: computes instantaneous pointer velocity + position offset inside a
 * damped rAF spring, adding subtle 3D tilt, specular light sheen, and optional Z pendulum sway.
 */
export default function VelocityTilt({
  children,
  className = "",
  style,
  maxTiltDeg = 6,
  swayDeg = 0,
  showSheen = true,
}: VelocityTiltProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastPointerRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const targetRef = useRef({ rx: 0, ry: 0, rz: 0, gx: 50, gy: 50, sheen: 0 });
  const curRef = useRef({ rx: 0, ry: 0, rz: 0, gx: 50, gy: 50, sheen: 0 });
  const rafRef = useRef<number | null>(null);

  const step = () => {
    const el = wrapRef.current;
    if (!el) {
      rafRef.current = null;
      return;
    }
    const c = curRef.current;
    const t = targetRef.current;
    c.rx += (t.rx - c.rx) * 0.16;
    c.ry += (t.ry - c.ry) * 0.16;
    c.rz += (t.rz - c.rz) * 0.16;
    c.gx += (t.gx - c.gx) * 0.2;
    c.gy += (t.gy - c.gy) * 0.2;
    c.sheen += (t.sheen - c.sheen) * 0.18;

    // Velocity impulse decays back toward zero smoothly once cursor rests
    t.rz *= 0.88;

    el.style.setProperty("--rx", `${c.rx.toFixed(2)}deg`);
    el.style.setProperty("--ry", `${c.ry.toFixed(2)}deg`);
    el.style.setProperty("--rz", `${c.rz.toFixed(2)}deg`);
    el.style.setProperty("--gx", `${c.gx.toFixed(1)}%`);
    el.style.setProperty("--gy", `${c.gy.toFixed(1)}%`);
    el.style.setProperty("--sheen-op", `${c.sheen.toFixed(3)}`);

    if (
      Math.abs(t.rx - c.rx) > 0.03 ||
      Math.abs(t.ry - c.ry) > 0.03 ||
      Math.abs(c.rz) > 0.03 ||
      Math.abs(t.sheen - c.sheen) > 0.01
    ) {
      rafRef.current = window.requestAnimationFrame(step);
    } else {
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  function kick() {
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(step);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`mi-velocity-tilt ${className}`.trim()}
      style={style}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
        const el = wrapRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const px = (e.clientX - rect.left) / Math.max(1, rect.width);
        const py = (e.clientY - rect.top) / Math.max(1, rect.height);
        const nx = (px - 0.5) * 2;
        const ny = (py - 0.5) * 2;

        const now = performance.now();
        let vx = 0;
        if (lastPointerRef.current) {
          const dt = Math.max(8, now - lastPointerRef.current.t);
          vx = ((e.clientX - lastPointerRef.current.x) / dt) * 16;
        }
        lastPointerRef.current = { x: e.clientX, y: e.clientY, t: now };

        const swayImpulse =
          swayDeg > 0 ? Math.max(-swayDeg, Math.min(swayDeg, -vx * 0.16)) : 0;

        targetRef.current = {
          rx: Math.max(-maxTiltDeg, Math.min(maxTiltDeg, -ny * maxTiltDeg)),
          ry: Math.max(-maxTiltDeg, Math.min(maxTiltDeg, nx * maxTiltDeg)),
          rz: swayImpulse,
          gx: px * 100,
          gy: py * 100,
          sheen: showSheen ? 1 : 0,
        };
        kick();
      }}
      onPointerLeave={() => {
        lastPointerRef.current = null;
        targetRef.current = { rx: 0, ry: 0, rz: 0, gx: 50, gy: 50, sheen: 0 };
        kick();
      }}
    >
      {showSheen && <span className="mi-velocity-sheen" aria-hidden="true" />}
      {children}
    </div>
  );
}
