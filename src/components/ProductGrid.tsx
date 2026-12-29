"use client";

import React, { useMemo, useRef, useState } from "react";
import { Check, Heart, Layers, ShoppingBag, Sparkles } from "lucide-react";
import { ProductItem, SIZE_ORDER, SizeCode } from "@/types/truefit";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 12;

type SortMode = "featured" | "price_asc" | "price_desc" | "bestsellers" | "newest";

interface ProductGridProps {
  products: ProductItem[];
  categoryTitle?: string;
  compareKeys: string[];
  compareMode?: boolean;
  wishlistIds?: string[];
  onToggleWishlist?: (productId: string) => void;
  onQuickAddToCart?: (product: ProductItem, size: SizeCode, colorIdx: number) => void;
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
  wishlistIds = [],
  onToggleWishlist,
  onQuickAddToCart,
  onOpenFittingRoom,
  onToggleCompare,
  onToggleCompareMode,
  onOpenOutfitBuilder,
}: ProductGridProps) {
  const [cardColorIdxByProduct, setCardColorIdxByProduct] = useState<Record<string, number>>({});
  const [pressingProductId, setPressingProductId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [sizeFilter, setSizeFilter] = useState<SizeCode | "ALL">("ALL");
  const [colorFilter, setColorFilter] = useState<string>("ALL");
  const timerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const lastLongPressAtRef = useRef(0);

  const availableColors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      for (const c of p.colors) {
        const token = c.name.trim().split(/\s+/).slice(-1)[0];
        if (token) counts.set(token, (counts.get(token) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [products]);

  const displayedProducts = useMemo(() => {
    let list = products.slice();
    if (sizeFilter !== "ALL") {
      list = list.filter((p) => p.sizes[sizeFilter]?.inStock);
    }
    if (colorFilter !== "ALL") {
      const needle = colorFilter.toLowerCase();
      list = list.filter((p) => p.colors.some((c) => c.name.toLowerCase().includes(needle)));
    }
    if (sortMode === "price_asc") {
      list.sort((a, b) => a.price - b.price);
    } else if (sortMode === "price_desc") {
      list.sort((a, b) => b.price - a.price);
    } else if (sortMode === "bestsellers") {
      list.sort(
        (a, b) =>
          (b.occasions.includes("Party") ? 1 : 0) - (a.occasions.includes("Party") ? 1 : 0) ||
          b.colors.length - a.colors.length
      );
    } else if (sortMode === "newest") {
      list.reverse();
    }
    return list;
  }, [products, sizeFilter, colorFilter, sortMode]);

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
            {categoryTitle} ({displayedProducts.length})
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

      {/* Boutique Filter & Sort Bar */}
      <div
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 14,
          padding: "9px 12px",
          marginBottom: 16,
        }}
      >
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.78rem", fontWeight: 700, color: "var(--ink-soft)" }}>
          Sort:
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            style={{
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "4px 8px",
              fontSize: "0.78rem",
              fontWeight: 600,
            }}
          >
            <option value="featured">Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="bestsellers">Best Sellers</option>
            <option value="newest">Newest Arrivals</option>
          </select>
        </label>

        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.78rem", fontWeight: 700, color: "var(--ink-soft)" }}>
          Size:
          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value as SizeCode | "ALL")}
            style={{
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "4px 8px",
              fontSize: "0.78rem",
              fontWeight: 600,
            }}
          >
            <option value="ALL">All Sizes</option>
            {SIZE_ORDER.map((sz) => (
              <option key={sz} value={sz}>
                {sz} (In Stock)
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.78rem", fontWeight: 700, color: "var(--ink-soft)" }}>
          Colour:
          <select
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            style={{
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "4px 8px",
              fontSize: "0.78rem",
              fontWeight: 600,
            }}
          >
            <option value="ALL">All Colours</option>
            {availableColors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        {(sortMode !== "featured" || sizeFilter !== "ALL" || colorFilter !== "ALL") && (
          <button
            type="button"
            className="tf-action-chip"
            style={{ padding: "4px 10px", fontSize: "0.74rem", marginLeft: "auto" }}
            onClick={() => {
              setSortMode("featured");
              setSizeFilter("ALL");
              setColorFilter("ALL");
            }}
          >
            Reset Filters
          </button>
        )}
      </div>

      <div className="tf-grid">
        {displayedProducts.map((product) => {
          const isWished = wishlistIds.includes(product.id);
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
                  loading="lazy"
                  decoding="async"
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
                    style={{ padding: "9px 12px", fontSize: "0.82rem", borderRadius: 10, flex: 1 }}
                    onClick={() => onOpenFittingRoom(product, colorIdx)}
                  >
                    <Sparkles size={14} />
                    Try On
                  </button>
                  {onQuickAddToCart && (
                    <button
                      type="button"
                      className="tf-action-chip"
                      title="Add to Bag"
                      aria-label={`Add ${product.displayTitle} to bag`}
                      style={{ borderRadius: 10, padding: "0 11px" }}
                      onClick={() => {
                        const firstInStock = SIZE_ORDER.find((s) => activeSizes[s].inStock) ?? "M";
                        onQuickAddToCart(product, firstInStock, colorIdx);
                      }}
                    >
                      <ShoppingBag size={15} />
                    </button>
                  )}
                  {onToggleWishlist && (
                    <button
                      type="button"
                      className="tf-action-chip"
                      title={isWished ? "Remove from Wishlist" : "Save to Wishlist"}
                      aria-label={isWished ? `Remove ${product.displayTitle} from wishlist` : `Save ${product.displayTitle} to wishlist`}
                      style={{
                        borderRadius: 10,
                        padding: "0 10px",
                        color: isWished ? "#b85a3a" : "var(--ink)",
                        borderColor: isWished ? "#b85a3a" : "var(--border)",
                      }}
                      onClick={() => onToggleWishlist(product.id)}
                    >
                      <Heart size={15} fill={isWished ? "#b85a3a" : "none"} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
