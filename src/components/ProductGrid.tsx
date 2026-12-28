"use client";

import React, { useRef, useState } from "react";
import { Check, Layers, Sparkles } from "lucide-react";
import { prewarmVisionModels } from "@/lib/clientVision";
import { ProductItem, SIZE_ORDER } from "@/types/truefit";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 12;

interface ProductGridProps {
  products: ProductItem[];
  categoryTitle?: string;
  compareKeys: string[];
  compareMode?: boolean;
  onOpenFittingRoom: (product: ProductItem, colorIdx?: number) => void;
  onToggleCompare: (productId: string, colorIdx: number) => void;
  onToggleCompareMode?: () => void;
  onOpenOutfitBuilder?: () => void;
}

export default function ProductGrid({
  products,
  categoryTitle = "Featured Collection",
  compareKeys,
  compareMode = false,
  onOpenFittingRoom,
  onToggleCompare,
  onToggleCompareMode,
  onOpenOutfitBuilder,
}: ProductGridProps) {
  const [cardColorIdxByProduct, setCardColorIdxByProduct] = useState<Record<string, number>>({});
  const [pressingProductId, setPressingProductId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const lastLongPressAtRef = useRef(0);

  function clearLongPressTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pointerStartRef.current = null;
    setPressingProductId(null);
  }

  return (
    <section aria-label="Store catalog">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div>
          <h2 className="font-display" style={{ fontSize: "1.18rem", fontWeight: 800, color: "var(--ink)" }}>
            {categoryTitle} ({products.length})
          </h2>
          <p style={{ fontSize: "0.84rem", color: "var(--muted)" }}>
            Click any photo to open product details, or long-press an image to select multiple items.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {onOpenOutfitBuilder && (
            <button
              type="button"
              className="tf-action-chip"
              onClick={onOpenOutfitBuilder}
            >
              <Sparkles size={13} />
              Style Complete Look
            </button>
          )}
          {onToggleCompareMode && (
            <button
              type="button"
              className={`tf-action-chip ${compareMode ? "emerald" : ""}`}
              onClick={onToggleCompareMode}
            >
              <Layers size={13} />
              {compareMode ? `Long-Press Images (${compareKeys.length})` : `Compare${compareKeys.length > 0 ? ` (${compareKeys.length})` : ""}`}
            </button>
          )}
        </div>
      </div>

      <div className="tf-grid">
        {products.map((product) => {
          const colorIdx = cardColorIdxByProduct[product.id] ?? 0;
          const compareKey = `${product.id}::${colorIdx}`;
          const compareIdx = compareKeys.indexOf(compareKey);
          const isComparing = compareIdx >= 0;
          const isParty = product.occasions.includes("Party");
          const activeSwatch = product.colors[colorIdx] ?? product.colors[0];
          const activeImageUrl = activeSwatch?.imageUrl ?? product.imageUrl;
          const activeSizes = activeSwatch?.sizes ?? product.sizes;
          const hasOos = SIZE_ORDER.some((sz) => !activeSizes[sz].inStock);
          const needsTint = colorIdx > 0 && !activeSwatch?.imageUrl;
          const productWindowHref = `/product/${encodeURIComponent(product.id)}?color=${colorIdx}`;

          return (
            <article
              key={product.id}
              className={`tf-sku-card ${isComparing ? "is-selected" : ""}`}
            >
              <a
                href={productWindowHref}
                target="_blank"
                rel="noopener noreferrer"
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                className={`tf-longpress-target ${pressingProductId === product.id ? "is-pressing" : ""}`}
                onPointerDown={(e) => {
                  if (e.pointerType === "mouse" && e.button !== 0) return;
                  clearLongPressTimer();
                  suppressNextClickRef.current = false;
                  pointerStartRef.current = { x: e.clientX, y: e.clientY };
                  setPressingProductId(product.id);
                  timerRef.current = window.setTimeout(() => {
                    suppressNextClickRef.current = true;
                    lastLongPressAtRef.current = Date.now();
                    timerRef.current = null;
                    pointerStartRef.current = null;
                    setPressingProductId(null);
                    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                      navigator.vibrate(18);
                    }
                    onToggleCompare(product.id, colorIdx);
                  }, LONG_PRESS_MS);
                }}
                onPointerMove={(e) => {
                  if (!pointerStartRef.current || timerRef.current === null) return;
                  const dx = e.clientX - pointerStartRef.current.x;
                  const dy = e.clientY - pointerStartRef.current.y;
                  if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
                    clearLongPressTimer();
                  }
                }}
                onPointerUp={() => clearLongPressTimer()}
                onPointerCancel={() => clearLongPressTimer()}
                onPointerLeave={() => clearLongPressTimer()}
                onClick={(e) => {
                  if (
                    suppressNextClickRef.current ||
                    Date.now() - lastLongPressAtRef.current < 600
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    suppressNextClickRef.current = false;
                  }
                }}
                onContextMenu={(e) => {
                  if (
                    pressingProductId === product.id ||
                    suppressNextClickRef.current ||
                    Date.now() - lastLongPressAtRef.current < 600
                  ) {
                    e.preventDefault();
                  }
                }}
                style={{
                  display: "block",
                  textDecoration: "none",
                  color: "inherit",
                  background: "var(--surface-muted)",
                  aspectRatio: "4 / 4.3",
                  position: "relative",
                  cursor: "pointer",
                  overflow: "hidden",
                }}
              >
                <img
                  src={activeImageUrl}
                  alt={`${product.displayTitle} - ${activeSwatch?.name ?? ""}`}
                  draggable={false}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    pointerEvents: "none",
                    filter: needsTint ? `hue-rotate(${colorIdx * 38}deg) saturate(1.08)` : undefined,
                    transition: "filter 0.2s ease",
                  }}
                />
                {product.intendedFit === "oversized" ? (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      background: "var(--accent)",
                      color: "var(--accent-contrast)",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    Relaxed Fit
                  </span>
                ) : isParty ? (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      background: "var(--accent)",
                      color: "var(--accent-contrast)",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    Evening Edit
                  </span>
                ) : null}
                {isComparing && (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      background: "var(--accent)",
                      color: "var(--accent-contrast)",
                      fontSize: "0.68rem",
                      fontWeight: 800,
                      padding: "4px 9px",
                      borderRadius: 999,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      boxShadow: "0 2px 8px var(--shadow-soft)",
                    }}
                  >
                    <Check size={11} />
                    Selected #{compareIdx + 1}
                  </span>
                )}
                {hasOos && (
                  <span
                    style={{
                      position: "absolute",
                      bottom: 10,
                      left: 10,
                      background: "var(--amber-soft)",
                      border: "1px solid var(--amber-border)",
                      color: "var(--amber-ink)",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    Limited Stock
                  </span>
                )}
              </a>

              <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                <a
                  href={productWindowHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ cursor: "pointer", textDecoration: "none", color: "inherit", display: "block" }}
                >
                  <div style={{ fontSize: "0.72rem", color: "var(--muted)", fontWeight: 600 }}>
                    {product.subtitle}
                  </div>
                  <h3 style={{ fontSize: "0.96rem", fontWeight: 700, color: "var(--ink)", marginTop: 2 }}>
                    {product.displayTitle}
                  </h3>
                </a>

                {/* Shade Swatches */}
                {product.colors.length > 0 && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      {product.colors.map((c, idx) => (
                        <button
                          key={c.name}
                          type="button"
                          title={c.name}
                          aria-label={`Select ${c.name} for ${product.displayTitle}`}
                          onClick={() =>
                            setCardColorIdxByProduct((prev) => ({
                              ...prev,
                              [product.id]: idx,
                            }))
                          }
                          style={{
                            width: 19,
                            height: 19,
                            borderRadius: 999,
                            background: c.hex,
                            border: colorIdx === idx ? "2px solid var(--ink)" : "1px solid var(--border-strong)",
                            outline: colorIdx === idx ? "2px solid var(--surface)" : undefined,
                            outlineOffset: -3,
                            padding: 0,
                          }}
                        />
                      ))}
                      <span style={{ fontSize: "0.72rem", color: "var(--ink-soft)", fontWeight: 600 }}>
                        {activeSwatch?.name}
                      </span>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 800, color: "var(--ink)" }}>
                    {product.currency === "USD"
                      ? `$${product.price}`
                      : `₹${product.price.toLocaleString("en-IN")}`}
                  </span>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      color: "var(--muted)",
                      fontWeight: 600,
                    }}
                  >
                    {SIZE_ORDER.filter((s) => activeSizes[s].inStock).length}/4 sizes in stock
                  </span>
                </div>

                <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 4 }}>
                  <button
                    type="button"
                    className="tf-primary-indigo-btn"
                    style={{ padding: "9px 12px", fontSize: "0.82rem", borderRadius: 10 }}
                    onMouseEnter={() => prewarmVisionModels()}
                    onClick={() => onOpenFittingRoom(product, colorIdx)}
                  >
                    <Sparkles size={14} />
                    Try On
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
