"use client";

import React, { useEffect, useState } from "react";

interface OriginAwareMenuProps {
  open: boolean;
  origin?: string;
  className?: string;
  style?: React.CSSProperties;
  role?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

/**
 * #5 Origin-Aware Menu: scales & de-blurs directly out of its trigger origin,
 * and smoothly collapses back into that same origin before unmounting.
 */
export default function OriginAwareMenu({
  open,
  origin = "top center",
  className = "",
  style,
  role,
  ariaLabel,
  children,
}: OriginAwareMenuProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 150);
    return () => window.clearTimeout(t);
  }, [open, rendered]);

  if (!rendered) return null;

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={`mi-origin-menu ${closing ? "is-closing" : ""} ${className}`.trim()}
      style={{
        ["--mi-origin" as string]: origin,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
