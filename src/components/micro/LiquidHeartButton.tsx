"use client";

import React, { useEffect, useId, useRef, useState } from "react";

interface LiquidHeartButtonProps {
  active: boolean;
  onToggle: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
  title?: string;
  children?: React.ReactNode;
}

const HEART_PATH =
  "M12 20.6C11.6 20.6 11.2 20.45 10.9 20.15C5.2 15.1 2.2 12.1 2.2 8.2C2.2 5.2 4.55 2.9 7.5 2.9C9.25 2.9 10.85 3.75 11.8 5.1L12 5.4L12.2 5.1C13.15 3.75 14.75 2.9 16.5 2.9C19.45 2.9 21.8 5.2 21.8 8.2C21.8 12.1 18.8 15.1 13.1 20.15C12.8 20.45 12.4 20.6 12 20.6Z";

const DROPLETS = [
  { dx: "-11px", dy: "-13px", delay: "0s" },
  { dx: "11px", dy: "-13px", delay: "0.03s" },
  { dx: "-14px", dy: "2px", delay: "0.05s" },
  { dx: "14px", dy: "2px", delay: "0.04s" },
  { dx: "0px", dy: "-16px", delay: "0.02s" },
];

/**
 * #10 Liquid Heart: fills an SVG heart vessel with a rising, sloshing terracotta wave,
 * elastic heart bounce, and droplet burst when toggling wishlist favorite.
 */
export default function LiquidHeartButton({
  active,
  onToggle,
  size = 16,
  className = "",
  style,
  ariaLabel,
  title,
  children,
}: LiquidHeartButtonProps) {
  const uid = useId().replace(/:/g, "");
  const clipId = `miHeartClip_${uid}`;
  const [bursting, setBursting] = useState(false);
  const prevActiveRef = useRef(active);

  useEffect(() => {
    if (active && !prevActiveRef.current) {
      setBursting(true);
      const t = window.setTimeout(() => setBursting(false), 540);
      prevActiveRef.current = active;
      return () => window.clearTimeout(t);
    }
    prevActiveRef.current = active;
  }, [active]);

  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      title={title}
      onClick={(e) => {
        onToggle(e);
      }}
      className={`mi-liquid-heart-btn ${active ? "is-active" : ""} ${
        bursting ? "is-bursting" : ""
      } ${className}`.trim()}
      style={{
        ["--liq-y" as string]: active ? "1px" : "23px",
        gap: children ? 5 : 0,
        ...style,
      }}
    >
      {DROPLETS.map((d, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="mi-liquid-droplet"
          style={{
            ["--dx" as string]: d.dx,
            ["--dy" as string]: d.dy,
            animationDelay: d.delay,
          }}
        />
      ))}

      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className="mi-liquid-heart-svg"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={HEART_PATH} />
          </clipPath>
        </defs>

        {/* Rising dual-wave liquid fill */}
        <g clipPath={`url(#${clipId})`}>
          <g className="mi-liquid-wave-group">
            <path
              className="mi-liquid-wave-path"
              d="M0 4 Q4 1 8 4 T16 4 T24 4 T32 4 T40 4 V26 H0 Z"
              fill="#d97754"
            />
            <path
              className="mi-liquid-wave-path"
              style={{ animationDelay: "-1.1s" }}
              d="M0 5.5 Q4 3 8 5.5 T16 5.5 T24 5.5 T32 5.5 T40 5.5 V26 H0 Z"
              fill="#b85a3a"
            />
          </g>
        </g>

        {/* Crisp outer heart stroke */}
        <path
          d={HEART_PATH}
          stroke={active ? "#b85a3a" : "currentColor"}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
      </svg>

      {children}
    </button>
  );
}
