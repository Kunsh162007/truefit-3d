"use client";

import React, { useEffect, useRef, useState } from "react";

interface SkeletonHandoffImageProps
  extends React.ImgHTMLAttributes<HTMLImageElement> {
  wrapperClassName?: string;
  wrapperStyle?: React.CSSProperties;
  skeletonBorderRadius?: number | string;
}

/**
 * #2 Skeleton Handoff: renders a warm linen/walnut shimmer placeholder that cleanly
 * crossfades & de-blurs into the loaded image (transparent wrapper preserves multiply blend mode).
 */
export default function SkeletonHandoffImage({
  src,
  alt = "",
  className = "",
  style,
  wrapperClassName = "",
  wrapperStyle,
  skeletonBorderRadius = 10,
  onLoad,
  onError,
  ...rest
}: SkeletonHandoffImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  return (
    <span
      className={`mi-skeleton-wrap ${loaded ? "is-loaded" : ""} ${wrapperClassName}`.trim()}
      style={wrapperStyle}
    >
      <span
        className="mi-skeleton-layer"
        aria-hidden="true"
        style={{ borderRadius: skeletonBorderRadius }}
      />
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`mi-skeleton-img ${className}`.trim()}
        style={style}
        onLoad={(e) => {
          setLoaded(true);
          onLoad?.(e);
        }}
        onError={(e) => {
          setLoaded(true);
          onError?.(e);
        }}
        {...rest}
      />
    </span>
  );
}
