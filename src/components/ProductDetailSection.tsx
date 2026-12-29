"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Ruler,
  ShoppingBag,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import LiquidHeartButton from "@/components/micro/LiquidHeartButton";
import MagneticButton from "@/components/micro/MagneticButton";
import SkeletonHandoffImage from "@/components/micro/SkeletonHandoffImage";
import VelocityTilt from "@/components/micro/VelocityTilt";
import { prewarmVisionModels } from "@/lib/clientVision";
import {
  OutfitLayerSelection,
  OutfitLayerSlot,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  getOutfitSlotForCategory,
  isLowerBodyCategory,
} from "@/types/truefit";

interface ProductDetailSectionProps {
  product: ProductItem;
  selectedSize: SizeCode;
  selectedColorIdx: number;
  compareKeys: string[];
  compareCount: number;
  outfitSlots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>;
  isWishlisted?: boolean;
  onToggleWishlist?: () => void;
  onSelectSize: (size: SizeCode) => void;
  onSelectColorIdx: (idx: number) => void;
  onOpenFittingRoom: (product: ProductItem, colorIdx: number) => void;
  onToggleCompare: (productId: string, colorIdx: number) => void;
  onOpenCompareSection: (ensureProductId: string, colorIdx: number) => void;
  onToggleOutfitLayer: (product: ProductItem, colorIdx: number) => void;
  onOpenOutfitBuilder: () => void;
  onAddToCart?: (size: SizeCode, colorIdx: number) => void;
  closeLabel?: string;
  onCloseDetail: () => void;
}

function formatPrice(price: number, currency: "INR" | "USD"): string {
  if (currency === "INR") {
    return `₹${price.toLocaleString("en-IN")}`;
  }
  return `$${price}`;
}

function FeelMeter({
  label,
  level,
  left,
  right,
}: {
  label: string;
  level: 1 | 2 | 3;
  left: string;
  right: string;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "64px 54px 1fr 56px",
        alignItems: "center",
        gap: 8,
        fontSize: "0.78rem",
      }}
    >
      <strong style={{ color: "var(--ink)" }}>{label}</strong>
      <span style={{ color: "var(--muted)", fontSize: "0.72rem" }}>{left}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            style={{
              height: 6,
              flex: 1,
              borderRadius: 99,
              background: step === level ? "var(--ink)" : "var(--surface-muted)",
            }}
          />
        ))}
      </div>
      <span style={{ color: "var(--muted)", fontSize: "0.72rem", textAlign: "right" }}>{right}</span>
    </div>
  );
}

export default function ProductDetailSection({
  product,
  selectedSize,
  selectedColorIdx,
  compareKeys,
  compareCount,
  outfitSlots,
  isWishlisted = false,
  onToggleWishlist,
  onSelectSize,
  onSelectColorIdx,
  onOpenFittingRoom,
  onToggleCompare,
  onOpenCompareSection,
  onToggleOutfitLayer,
  onOpenOutfitBuilder,
  onAddToCart,
  closeLabel,
  onCloseDetail,
}: ProductDetailSectionProps) {
  const [activeThumb, setActiveThumb] = useState(0);
  const [isPressingPhoto, setIsPressingPhoto] = useState(false);
  const [bagAdded, setBagAdded] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  function clearPhotoLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
    setIsPressingPhoto(false);
  }

  const activeSwatch = product.colors[selectedColorIdx] ?? product.colors[0];
  const activeSizes = activeSwatch?.sizes ?? product.sizes;
  const activeSpec = activeSizes[selectedSize];
  const isComparing = compareKeys.includes(`${product.id}::${selectedColorIdx}`);
  const outfitSlot = getOutfitSlotForCategory(product.category);
  const isInOutfit =
    outfitSlot !== null &&
    outfitSlots[outfitSlot]?.productId === product.id &&
    outfitSlots[outfitSlot]?.colorIdx === selectedColorIdx;

  const discountPct =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

  const rawGallery = [
    ...(activeSwatch?.galleryImages ?? product.galleryImages ?? []),
    activeSwatch?.imageUrl ?? product.imageUrl,
    activeSwatch?.tryOnImageUrl ?? product.tryOnImageUrl,
  ].filter((src): src is string => Boolean(src));
  const gallery = Array.from(new Set(rawGallery));
  const tryOnCutoutUrl =
    activeSwatch?.tryOnImageUrl ?? product.tryOnImageUrl ?? activeSwatch?.imageUrl ?? product.imageUrl;
  const mainPhotoSrc = gallery[activeThumb] ?? gallery[0] ?? product.imageUrl;
  const needsCssTint = selectedColorIdx > 0 && !activeSwatch?.imageUrl;

  useEffect(() => {
    setActiveThumb(0);
  }, [product.id, selectedColorIdx]);

  useEffect(() => {
    if (gallery.length <= 1) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (event.key === "ArrowLeft") {
        setActiveThumb((prev) => (prev - 1 + gallery.length) % gallery.length);
      } else if (event.key === "ArrowRight") {
        setActiveThumb((prev) => (prev + 1) % gallery.length);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [gallery.length]);

  const lowerBody = isLowerBodyCategory(product.category);

  return (
    <section
      id="enlarged-product-view"
      className="tf-pdp-card"
      aria-label="Product details"
    >
      {/* Left Gallery — Full Image Always Fitted Within Viewport (#2 Skeleton Handoff + #8 Velocity Tilt) */}
      <div className="tf-pdp-gallery">
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
          <VelocityTilt maxTiltDeg={4.5}>
            <div
              className={`tf-pdp-photo-box tf-longpress-target ${isPressingPhoto ? "is-pressing" : ""}`}
              onDragStart={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse" && e.button !== 0) return;
                if ((e.target as HTMLElement | null)?.closest("button")) return;
                clearPhotoLongPress();
                pointerStartRef.current = { x: e.clientX, y: e.clientY };
                setIsPressingPhoto(true);
                longPressTimerRef.current = window.setTimeout(() => {
                  longPressTimerRef.current = null;
                  pointerStartRef.current = null;
                  setIsPressingPhoto(false);
                  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                    navigator.vibrate(18);
                  }
                  onToggleCompare(product.id, selectedColorIdx);
                }, 450);
              }}
              onPointerMove={(e) => {
                if (!pointerStartRef.current || longPressTimerRef.current === null) return;
                const dx = e.clientX - pointerStartRef.current.x;
                const dy = e.clientY - pointerStartRef.current.y;
                if (Math.hypot(dx, dy) > 12) {
                  clearPhotoLongPress();
                }
              }}
              onPointerUp={() => clearPhotoLongPress()}
              onPointerCancel={() => clearPhotoLongPress()}
              onPointerLeave={() => clearPhotoLongPress()}
              onContextMenu={(e) => {
                if (isPressingPhoto) e.preventDefault();
              }}
              style={
                isComparing
                  ? { outline: "2px solid var(--ink)", outlineOffset: -2, cursor: "pointer", touchAction: "pan-y" }
                  : { cursor: "pointer", touchAction: "pan-y" }
              }
            >
              <SkeletonHandoffImage
                src={mainPhotoSrc}
                alt={`${product.displayTitle} - ${activeSwatch?.name ?? "Default"}`}
                draggable={false}
                wrapperStyle={{ width: "100%", height: "100%" }}
                skeletonBorderRadius={10}
                style={{
                  pointerEvents: "none",
                  filter: needsCssTint
                    ? `hue-rotate(${selectedColorIdx * 38}deg) saturate(1.08)`
                    : undefined,
                  transition: "filter 0.25s ease",
                }}
              />
            <span
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: "0.72rem",
                fontWeight: 700,
                color: "var(--ink)",
              }}
            >
              {product.intendedFit === "oversized"
                ? "Relaxed Fit"
                : product.intendedFit === "slim"
                ? "Slim Fit"
                : "Regular Fit"}
            </span>
            {isComparing && (
              <span
                style={{
                  position: "absolute",
                  top: 12,
                  right: 12,
                  background: "var(--accent)",
                  color: "var(--accent-contrast)",
                  fontSize: "0.72rem",
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: 999,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  boxShadow: "0 2px 8px var(--shadow-soft)",
                }}
              >
                <Check size={12} />
                Selected
              </span>
            )}

          {gallery.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous image"
                onClick={() =>
                  setActiveThumb((prev) => (prev - 1 + gallery.length) % gallery.length)
                }
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 4px 12px var(--shadow-soft)",
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Next image"
                onClick={() => setActiveThumb((prev) => (prev + 1) % gallery.length)}
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 34,
                  height: 34,
                  borderRadius: 999,
                  border: "1px solid var(--border)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 4px 12px var(--shadow-soft)",
                }}
              >
                <ChevronRight size={18} />
              </button>
              <span
                style={{
                  position: "absolute",
                  bottom: 12,
                  right: 12,
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  color: "var(--ink)",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "3px 9px",
                  borderRadius: 999,
                }}
              >
                {activeThumb + 1} / {gallery.length}
              </span>
            </>
          )}
          </div>
          </VelocityTilt>
          <div style={{ fontSize: "0.72rem", color: "var(--muted)", textAlign: "center" }}>
            Tip: Long-press image to select or deselect.
          </div>
        </div>

        <div className="tf-pdp-thumbs">
          {gallery.map((src, idx) => {
            const isTryOnCutout = Boolean(tryOnCutoutUrl && src === tryOnCutoutUrl);
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                className={`tf-pdp-thumb ${activeThumb === idx ? "active" : ""}`}
                onClick={() => setActiveThumb(idx)}
                aria-label={isTryOnCutout ? "Flat lay product view" : `View angle ${idx + 1}`}
                title={isTryOnCutout ? "Product flat view" : `View ${idx + 1}`}
              >
                <img src={src} alt={`${product.displayTitle} ${isTryOnCutout ? "product view" : `view ${idx + 1}`}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Product Info + Try On & Compare CTAs */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--muted)", marginBottom: 4 }}>
              {product.subtitle}
            </div>
            <h1
              className="font-display"
              style={{ fontSize: "clamp(1.22rem, 4.5vw, 1.6rem)", fontWeight: 800, color: "var(--ink)", lineHeight: 1.2 }}
            >
              {product.displayTitle}
            </h1>
          </div>

          <button
            type="button"
            onClick={onCloseDetail}
            title={closeLabel ?? "Close Window"}
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface-elevated)",
              color: "var(--ink-soft)",
              borderRadius: 999,
              padding: "6px 12px",
              fontSize: "0.75rem",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={13} />
            {closeLabel ?? "Close Window"}
            <X size={13} />
          </button>
        </div>

        {typeof product.rating === "number" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "var(--amber-ink)" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  size={15}
                  fill={n <= Math.round(product.rating ?? 0) ? "currentColor" : "none"}
                />
              ))}
            </div>
            <span style={{ fontSize: "0.82rem", color: "var(--muted)", fontWeight: 600 }}>
              {product.rating.toFixed(1)} ({product.reviewCount ?? 0} reviews)
            </span>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "var(--emerald-soft)",
                border: "1px solid var(--emerald-border)",
                color: "var(--emerald-ink)",
                fontSize: "0.76rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 999,
              }}
            >
              <CheckCircle2 size={13} /> Verified Sizing Specs
            </span>
            {product.origin && (
              <span style={{ fontSize: "0.78rem", color: "var(--muted)", fontWeight: 600 }}>
                • {product.origin}
              </span>
            )}
            {product.occasions.map((occ) => (
              <span
                key={occ}
                style={{
                  background: "var(--chip-bg)",
                  border: "1px solid var(--border)",
                  color: "var(--ink-soft)",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "2px 9px",
                  borderRadius: 999,
                }}
              >
                {occ}
              </span>
            ))}
          </div>
        )}

        {product.modelReference && (
          <div style={{ fontSize: "0.78rem", color: "var(--muted)", fontWeight: 600 }}>
            Model is {product.modelReference.modelHeightCm} cm wearing size{" "}
            <strong style={{ color: "var(--ink)" }}>{product.modelReference.modelWears}</strong>
            {product.modelReference.note ? ` • ${product.modelReference.note}` : ""}
          </div>
        )}

        {product.deliveryNote && (
          <div style={{ fontSize: "0.78rem", color: "var(--emerald-ink)", fontWeight: 600 }}>
            {product.deliveryNote}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--ink)" }}>
            {formatPrice(product.price, product.currency)}
          </span>
          {product.originalPrice && product.originalPrice > product.price && (
            <span style={{ fontSize: "0.95rem", color: "var(--muted)", textDecoration: "line-through" }}>
              {formatPrice(product.originalPrice, product.currency)}
            </span>
          )}
          {discountPct > 0 && (
            <span
              style={{
                background: "var(--emerald-soft)",
                color: "var(--emerald-ink)",
                fontSize: "0.75rem",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 999,
              }}
            >
              {discountPct}% OFF
            </span>
          )}
        </div>

        <p style={{ fontSize: "0.92rem", color: "var(--ink-soft)", lineHeight: 1.5 }}>
          {product.description}
        </p>

        {/* Shade Options */}
        <div>
          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
            Option: {activeSwatch?.name ?? "Default"}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {product.colors.map((c, idx) => (
              <button
                key={c.name}
                type="button"
                onClick={() => onSelectColorIdx(idx)}
                title={c.name}
                aria-label={`Select ${c.name}`}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  background: c.hex,
                  border: selectedColorIdx === idx ? "2.5px solid var(--ink)" : "1.5px solid var(--border-strong)",
                  outline: selectedColorIdx === idx ? "2px solid var(--surface)" : undefined,
                  outlineOffset: -4,
                }}
              />
            ))}
          </div>
        </div>

        {/* Size Availability Pills */}
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 4,
              fontSize: "0.78rem",
              marginBottom: 6,
            }}
          >
            <strong style={{ color: "var(--ink)" }}>Sizes &amp; Live Stock ({activeSwatch?.name})</strong>
            <span style={{ color: "var(--muted)" }}>
              {isLowerBodyCategory(product.category) && activeSpec.waistCm
                ? `Waist ${activeSpec.waistCm} cm • Inseam ${activeSpec.inseamCm ?? 76} cm`
                : product.modelReference?.note ??
                  `Chest ${activeSpec.chestCm} cm • Length ${activeSpec.lengthCm} cm`}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SIZE_ORDER.map((sz) => {
              const spec = activeSizes[sz];
              const isSelected = selectedSize === sz;
              const label = spec.sizeLabel ? `${sz} (${spec.sizeLabel})` : sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onSelectSize(sz)}
                  className={`tf-size-btn ${isSelected ? "active" : ""} ${!spec.inStock ? "oos" : ""}`}
                  title={spec.inStock ? `Size ${label} in stock` : `Size ${label} out of stock`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fabric Feel Visual Bars & Care */}
        <div
          style={{
            background: "var(--surface-elevated)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <FeelMeter label="Stretch" level={product.fabricFeel.stretch} left="Rigid" right="Stretchy" />
          <FeelMeter label="Weight" level={product.fabricFeel.weight} left="Light" right="Heavy" />
          <FeelMeter label="Drape" level={product.fabricFeel.drape} left="Crisp" right="Flowy" />
          {(product.fabricFeel.composition || product.fabricFeel.care) && (
            <div
              style={{
                borderTop: "1px solid var(--border)",
                marginTop: 4,
                paddingTop: 6,
                fontSize: "0.74rem",
                color: "var(--muted)",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              {product.fabricFeel.composition && (
                <span>
                  <strong style={{ color: "var(--ink-soft)" }}>Fabric:</strong>{" "}
                  {product.fabricFeel.composition}
                </span>
              )}
              {product.fabricFeel.care && (
                <span>
                  <strong style={{ color: "var(--ink-soft)" }}>Care:</strong>{" "}
                  {product.fabricFeel.care}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Full Size Measurement Breakdown Table */}
        <div
          style={{
            background: "var(--surface-elevated)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: "10px 12px",
            overflowX: "auto",
          }}
        >
          <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--ink)", marginBottom: 6 }}>
            Size Measurements (cm)
          </div>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.74rem",
              textAlign: "left",
            }}
          >
            <thead>
              <tr style={{ color: "var(--muted)", borderBottom: "1px solid var(--border)" }}>
                <th style={{ padding: "4px 6px 4px 0" }}>Size</th>
                {lowerBody ? (
                  <>
                    <th style={{ padding: "4px 6px" }}>Waist</th>
                    <th style={{ padding: "4px 6px" }}>Inseam</th>
                    <th style={{ padding: "4px 6px" }}>Length</th>
                  </>
                ) : (
                  <>
                    <th style={{ padding: "4px 6px" }}>Shoulder</th>
                    <th style={{ padding: "4px 6px" }}>Chest</th>
                    <th style={{ padding: "4px 6px" }}>Length</th>
                    <th style={{ padding: "4px 6px" }}>Sleeve</th>
                  </>
                )}
                <th style={{ padding: "4px 0 4px 6px", textAlign: "right" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {SIZE_ORDER.map((sz) => {
                const row = activeSizes[sz];
                const isRowActive = selectedSize === sz;
                return (
                  <tr
                    key={sz}
                    onClick={() => onSelectSize(sz)}
                    style={{
                      cursor: "pointer",
                      background: isRowActive ? "var(--accent-soft)" : "transparent",
                      color: isRowActive ? "var(--ink)" : "var(--ink-soft)",
                      fontWeight: isRowActive ? 700 : 500,
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <td style={{ padding: "5px 6px 5px 4px" }}>
                      {row.sizeLabel ? `${sz} (${row.sizeLabel})` : sz}
                    </td>
                    {lowerBody ? (
                      <>
                        <td style={{ padding: "5px 6px" }}>{row.waistCm ?? "—"}</td>
                        <td style={{ padding: "5px 6px" }}>{row.inseamCm ?? "—"}</td>
                        <td style={{ padding: "5px 6px" }}>{row.lengthCm}</td>
                      </>
                    ) : (
                      <>
                        <td style={{ padding: "5px 6px" }}>{row.shoulderCm}</td>
                        <td style={{ padding: "5px 6px" }}>{row.chestCm}</td>
                        <td style={{ padding: "5px 6px" }}>{row.lengthCm}</td>
                        <td style={{ padding: "5px 6px" }}>{row.sleeveCm ?? "—"}</td>
                      </>
                    )}
                    <td
                      style={{
                        padding: "5px 4px 5px 6px",
                        textAlign: "right",
                        color: row.inStock ? "var(--emerald-ink)" : "var(--rose-ink)",
                        fontWeight: 700,
                      }}
                    >
                      {row.inStock ? "In Stock" : "Out of Stock"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Primary Bag + Virtual Try-On + Liquid Heart + Compare + Complete Look CTAs */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {onAddToCart && (
            <MagneticButton
              className={`tf-primary-indigo-btn mi-progress-btn ${bagAdded ? "is-done" : ""}`}
              style={{ flex: "1 1 160px", width: "auto" }}
              disabled={!activeSpec.inStock}
              onClick={() => {
                setBagAdded(true);
                onAddToCart(selectedSize, selectedColorIdx);
                window.setTimeout(() => setBagAdded(false), 1100);
              }}
            >
              {bagAdded ? <Check size={17} /> : <ShoppingBag size={17} />}
              {!activeSpec.inStock
                ? "Selected Size Out of Stock"
                : bagAdded
                ? "Added to Bag!"
                : "Add to Bag"}
            </MagneticButton>
          )}

          <div
            style={{ flex: "1 1 160px", display: "flex" }}
            onMouseEnter={() => prewarmVisionModels()}
          >
            <MagneticButton
              className={onAddToCart ? "tf-dark-cta-btn" : "tf-primary-indigo-btn"}
              style={{ width: "100%" }}
              onClick={() => onOpenFittingRoom(product, selectedColorIdx)}
            >
              <Sparkles size={17} />
              Virtual Try-On
            </MagneticButton>
          </div>

          {onToggleWishlist && (
            <LiquidHeartButton
              active={isWishlisted}
              size={18}
              className="tf-action-chip"
              title={isWishlisted ? "Remove from Wishlist" : "Save to Wishlist"}
              ariaLabel={isWishlisted ? "Remove from Wishlist" : "Save to Wishlist"}
              style={{
                borderRadius: 12,
                padding: "0 14px",
                minHeight: 44,
                color: isWishlisted ? "var(--terracotta)" : "var(--ink)",
                borderColor: isWishlisted ? "var(--terracotta)" : "var(--border-strong)",
              }}
              onToggle={() => onToggleWishlist()}
            />
          )}

          {outfitSlot && (
            <button
              type="button"
              onClick={() => {
                if (!isInOutfit) {
                  onToggleOutfitLayer(product, selectedColorIdx);
                }
                onOpenOutfitBuilder();
              }}
              style={{
                flex: "1 1 160px",
                border: isInOutfit ? "1.5px solid var(--emerald-border)" : "1.5px solid var(--border)",
                background: isInOutfit ? "var(--emerald-soft)" : "var(--surface)",
                color: isInOutfit ? "var(--emerald-ink)" : "var(--ink)",
                borderRadius: 12,
                padding: "12px 14px",
                fontSize: "0.84rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              {isInOutfit ? <Check size={15} /> : <Plus size={15} />}
              {isInOutfit ? "In Complete Look" : "Add to Complete Look"}
            </button>
          )}

          {(compareCount >= 2 || (!isComparing && compareCount >= 1)) && (
            <button
              type="button"
              onClick={() => onOpenCompareSection(product.id, selectedColorIdx)}
              className="tf-dark-cta-btn"
              style={{
                flex: "1 1 160px",
                width: "auto",
                borderRadius: 12,
                padding: "12px 16px",
                fontSize: "0.84rem",
                fontWeight: 800,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Layers size={15} />
              Compare ({isComparing ? compareCount : compareCount + 1}) ↓
            </button>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "0.76rem",
            color: "var(--muted)",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Ruler size={14} />{" "}
            {isLowerBodyCategory(product.category) && activeSpec.waistCm
              ? `Published ${activeSpec.waistCm} cm waist • ${activeSpec.inseamCm ?? 76} cm inseam`
              : `Published ${activeSpec.shoulderCm} cm shoulder • ${activeSpec.chestCm} cm chest`}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              color: "var(--ink-soft)",
              fontWeight: 600,
            }}
          >
            <Check size={14} /> Real cm Fit Guide + 360° 3D
          </span>
        </div>
      </div>
    </section>
  );
}
