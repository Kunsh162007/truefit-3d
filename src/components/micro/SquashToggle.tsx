"use client";

import React, { useState } from "react";

interface SquashToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  onIcon?: React.ReactNode;
  offIcon?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
  style?: React.CSSProperties;
}

/**
 * #4 Toggle Squash: physical rubber-squash switch whose thumb widens on press and springs
 * cleanly across the track with overshoot.
 */
export default function SquashToggle({
  checked,
  onChange,
  label,
  ariaLabel,
  title,
  onIcon,
  offIcon,
  size = "md",
  className = "",
  style,
}: SquashToggleProps) {
  const [pressing, setPressing] = useState(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      className={`mi-squash-switch ${size} ${checked ? "is-checked" : ""} ${
        pressing ? "is-pressing" : ""
      } ${className}`.trim()}
      style={style}
      onPointerDown={() => setPressing(true)}
      onPointerUp={() => setPressing(false)}
      onPointerCancel={() => setPressing(false)}
      onPointerLeave={() => setPressing(false)}
      onClick={() => onChange(!checked)}
    >
      <span className="mi-squash-track" aria-hidden="true">
        <span className="mi-squash-thumb">{checked ? onIcon : offIcon}</span>
      </span>
      {label && <span>{label}</span>}
    </button>
  );
}
