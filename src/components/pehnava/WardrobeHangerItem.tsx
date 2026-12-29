"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ExternalLink, ShoppingBag, Sparkles } from "lucide-react";
import LiquidHeartButton from "@/components/micro/LiquidHeartButton";
import SkeletonHandoffImage from "@/components/micro/SkeletonHandoffImage";
import VelocityTilt from "@/components/micro/VelocityTilt";
import { ProductItem, SIZE_ORDER, SizeCode, isLowerBodyCategory } from "@/types/truefit";

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE_PX = 12;

interface WardrobeHangerItemProps {
  product: ProductItem;
  variant: "compact" | "full";
  compareKeys: string[];
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onQuickAddToCart: (product: ProductItem, size: SizeCode, colorIdx: number) => void;
  onOpenFittingRoom: (product: ProductItem, colorIdx: number) => void;
  onToggleCompare: (productId: string, colorIdx: number) => void;
  /** In compact Overview mode, clicking opens the zoomed portion (or spotlight). */
  onCompactClick?: (product: ProductItem) => void;
  spotlighted?: boolean;
  recommendedFit?: { size: SizeCode; score: number; badgeLabel: string } | null;
}

/**
 * Category-accurate sculpted wooden & brushed-brass clothing hanger SVG
 * whose hook loops cleanly onto the horizontal wardrobe brass rod.
 */
function HangerSvg({ isBottom, compact }: { isBottom: boolean; compact: boolean }) {
  const uid = useId().replace(/:/g, "");
  const brassId = `pnBrass_${uid}`;
  const woodId = `pnWood_${uid}`;

  if (isBottom) {
    return (
      <svg
        className={`pn-hanger-svg ${compact ? "is-compact" : ""}`}
        viewBox="0 0 180 56"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={brassId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fae4b0" />
            <stop offset="55%" stopColor="#c79547" />
            <stop offset="100%" stopColor="#7c5620" />
          </linearGradient>
          <linearGradient id={woodId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7a4c2d" />
            <stop offset="55%" stopColor="#52301a" />
            <stop offset="100%" stopColor="#351d0e" />
          </linearGradient>
        </defs>
        {/* Hook gripping rail */}
        <path
          d="M90 27V19C90 15.2 94.5 14 96.5 11C98.5 7.8 96 3 90.2 3C85.2 3 82.8 6.4 83.2 9.5"
          stroke={`url(#${brassId})`}
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <rect x="85.5" y="25" width="9" height="8" rx="2.5" fill={`url(#${brassId})`} />
        {/* Walnut trouser clamp bar */}
        <rect x="20" y="32" width="140" height="10" rx="4.5" fill={`url(#${woodId})`} />
        <rect x="22" y="33.2" width="136" height="2" rx="1" fill="rgba(255,222,175,0.22)" />
        {/* Brushed-brass garment clips */}
        <rect x="33" y="31" width="12" height="19" rx="2.5" fill={`url(#${brassId})`} />
        <rect x="135" y="31" width="12" height="19" rx="2.5" fill={`url(#${brassId})`} />
        <rect x="35.5" y="45" width="7" height="3" rx="1" fill="#3a2314" />
        <rect x="137.5" y="45" width="7" height="3" rx="1" fill="#3a2314" />
      </svg>
    );
  }

  return (
    <svg
      className={`pn-hanger-svg ${compact ? "is-compact" : ""}`}
      viewBox="0 0 200 66"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={brassId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fbe6b4" />
          <stop offset="55%" stopColor="#c79547" />
          <stop offset="100%" stopColor="#7c5620" />
        </linearGradient>
        <linearGradient id={woodId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#825232" />
          <stop offset="52%" stopColor="#58331c" />
          <stop offset="100%" stopColor="#371e0f" />
        </linearGradient>
      </defs>
      {/* Curved brass hook hanging over rail */}
      <path
        d="M100 28V20C100 16 105 14.5 107 11.2C109 7.8 106.2 3 100.2 3C95 3 92.4 6.5 92.8 9.8"
        stroke={`url(#${brassId})`}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Contoured teak shoulders */}
      <path
        d="M100 27C111 27 120 33 145 43C165 51 186 54 191 58C193 60 190 64 184 63C167 60 143 52 100 50C57 52 33 60 16 63C10 64 7 60 9 58C14 54 35 51 55 43C80 33 89 27 100 27Z"
        fill={`url(#${woodId})`}
      />
      {/* Warm wooden highlight & engraved brass neck collar */}
      <path
        d="M24 57C47 50 75 35 100 30C125 35 153 50 176 57"
        stroke="rgba(255,224,180,0.22)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect x="93" y="25.5" width="14" height="7" rx="2.5" fill={`url(#${brassId})`} />
    </svg>
  );
}

/**
 * Interactive garment on a sculpted hanger with pendulum hover swing,
 * swatch switching, compare long-press (450ms), and boutique hang-tag controls.
 */
export default function WardrobeHangerItem({
  product,
  variant,
  compareKeys,
  wishlistIds,
  onToggleWishlist,
  onQuickAddToCart,
  onOpenFittingRoom,
  onToggleCompare,
  onCompactClick,
  spotlighted = false,
  recommendedFit = null,
}: WardrobeHangerItemProps) {
  const [colorIdx, setColorIdx] = useState(0);
  const [imgFallback, setImgFallback] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [bagState, setBagState] = useState<"idle" | "adding" | "added">("idle");

  const timerRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const bagTimersRef = useRef<number[]>([]);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);
  const lastLongPressAtRef = useRef(0);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) window.cancelAnimationFrame(holdRafRef.current);
      bagTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const isBottom = isLowerBodyCategory(product.category);
  const activeSwatch = product.colors[colorIdx] ?? product.colors[0];
  const activeSizes = activeSwatch?.sizes ?? product.sizes;
  const primarySrc =
    activeSwatch?.tryOnImageUrl ??
    product.tryOnImageUrl ??
    activeSwatch?.imageUrl ??
    product.imageUrl;
  const displaySrc = imgFallback ? product.imageUrl : primarySrc;

  const isWished = wishlistIds.includes(product.id);
  const compareKey = `${product.id}::${colorIdx}`;
  const compareIdx = compareKeys.indexOf(compareKey);
  const isComparing = compareIdx >= 0;
  const isParty = product.occasions.includes("Party");
  const hasOos = SIZE_ORDER.some((sz) => !activeSizes[sz].inStock);
  const inStockCount = SIZE_ORDER.filter((sz) => activeSizes[sz].inStock).length;
  const firstInStock = SIZE_ORDER.find((sz) => activeSizes[sz].inStock) ?? "M";
  const needsTint = colorIdx > 0 && !activeSwatch?.tryOnImageUrl && !activeSwatch?.imageUrl;
  const detailsHref = `/product/${encodeURIComponent(product.id)}?color=${colorIdx}`;

  function clearLongPressTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (holdRafRef.current !== null) {
      window.cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    pointerStartRef.current = null;
    setPressing(false);
    setHoldProgress(0);
  }

  function handleGarmentClick() {
    if (suppressNextClickRef.current || Date.now() - lastLongPressAtRef.current < 600) {
      suppressNextClickRef.current = false;
      return;
    }
    if (variant === "compact" && onCompactClick) {
      onCompactClick(product);
      return;
    }
    onOpenFittingRoom(product, colorIdx);
  }

  const pointerHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      clearLongPressTimer();
      suppressNextClickRef.current = false;
      pointerStartRef.current = { x: e.clientX, y: e.clientY };
      setPressing(true);
      setHoldProgress(0);
      const startedAt = performance.now();
      const tickHold = (now: number) => {
        const pct = Math.min(1, (now - startedAt) / LONG_PRESS_MS);
        setHoldProgress(pct);
        if (pct < 1 && timerRef.current !== null) {
          holdRafRef.current = window.requestAnimationFrame(tickHold);
        }
      };
      holdRafRef.current = window.requestAnimationFrame(tickHold);
      timerRef.current = window.setTimeout(() => {
        suppressNextClickRef.current = true;
        lastLongPressAtRef.current = Date.now();
        timerRef.current = null;
        if (holdRafRef.current !== null) {
          window.cancelAnimationFrame(holdRafRef.current);
          holdRafRef.current = null;
        }
        pointerStartRef.current = null;
        setPressing(false);
        setHoldProgress(0);
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(18);
        }
        onToggleCompare(product.id, colorIdx);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pointerStartRef.current || timerRef.current === null) return;
      const dx = e.clientX - pointerStartRef.current.x;
      const dy = e.clientY - pointerStartRef.current.y;
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) {
        clearLongPressTimer();
      }
    },
    onPointerUp: () => clearLongPressTimer(),
    onPointerCancel: () => clearLongPressTimer(),
    onPointerLeave: () => clearLongPressTimer(),
  };

  if (variant === "compact") {
    return (
      <div className="pn-compact-hanger-wrap" id={`wardrobe-item-${product.id}`}>
        <button
          type="button"
          className={`pn-hanger-assembly is-compact ${pressing ? "is-pressing" : ""}`}
          onClick={handleGarmentClick}
          title={`${product.displayTitle} — ₹${product.price.toLocaleString("en-IN")} (Click to inspect rack)`}
        >
          <HangerSvg isBottom={isBottom} compact />
          <SkeletonHandoffImage
            src={displaySrc}
            alt={product.displayTitle}
            loading="lazy"
            decoding="async"
            draggable={false}
            wrapperClassName={`pn-garment-cutout is-compact ${isBottom ? "is-bottom" : ""}`}
            skeletonBorderRadius={8}
            onError={() => setImgFallback(true)}
          />
        </button>

        {/* Mini hover Try On shortcut in compact Overview */}
        <button
          type="button"
          className="pn-compact-tryon-pill"
          onClick={(e) => {
            e.stopPropagation();
            onOpenFittingRoom(product, colorIdx);
          }}
        >
          <Sparkles size={10} /> Try On
        </button>

        <div className="pn-compact-label">
          <span className="pn-compact-name">{product.displayTitle}</span>
          <span className="pn-compact-price">₹{product.price.toLocaleString("en-IN")}</span>
        </div>
      </div>
    );
  }

  const holdRingCircumference = 2 * Math.PI * 8;

  return (
    <article
      id={`wardrobe-item-${product.id}`}
      className={`pn-rail-slot ${isComparing ? "is-selected" : ""} ${spotlighted ? "is-spotlighted" : ""}`}
    >
      <VelocityTilt maxTiltDeg={5.2} swayDeg={2.2} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div className="pn-full-hanger-stage">
          {/* Status / Fit / Compare Badges */}
          <div className="pn-slot-badges">
            {product.intendedFit === "oversized" ? (
              <span className="pn-slot-badge warm">Relaxed Fit</span>
            ) : isParty ? (
              <span className="pn-slot-badge gold">Evening Edit</span>
            ) : hasOos ? (
              <span className="pn-slot-badge amber">Limited Stock</span>
            ) : (
              <span />
            )}

            {isComparing && (
              <span className="pn-slot-badge selected">
                <Check size={11} /> Selected #{compareIdx + 1}
              </span>
            )}
          </div>

          {/* Live #9 Hold-to-Confirm radial progress ring during 450ms long-press */}
          {pressing && holdProgress > 0.05 && (
            <div className="mi-hold-ring-overlay" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 20 20">
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  fill="none"
                  stroke="rgba(255,245,224,0.28)"
                  strokeWidth="2.4"
                />
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  fill="none"
                  stroke="#e9c17a"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeDasharray={holdRingCircumference}
                  strokeDashoffset={holdRingCircumference * (1 - holdProgress)}
                  transform="rotate(-90 10 10)"
                />
              </svg>
              <span>{isComparing ? "Deselecting…" : "Hold to Select"}</span>
            </div>
          )}

          {/* Sculpted Wood & Brass Hanger + Cutout Garment suspended from rail */}
          <button
            type="button"
            className={`pn-hanger-assembly is-full ${pressing ? "is-pressing" : ""}`}
            onClick={handleGarmentClick}
            onContextMenu={(e) => {
              if (pressing || suppressNextClickRef.current) e.preventDefault();
            }}
            aria-label={`Try on ${product.displayTitle} (${activeSwatch?.name ?? ""}) — long-press to select for compare`}
            {...pointerHandlers}
          >
            <HangerSvg isBottom={isBottom} compact={false} />
            <SkeletonHandoffImage
              src={displaySrc}
              alt={`${product.displayTitle} — ${activeSwatch?.name ?? ""}`}
              loading="lazy"
              decoding="async"
              draggable={false}
              wrapperClassName={`pn-garment-cutout is-full ${isBottom ? "is-bottom" : ""}`}
              skeletonBorderRadius={10}
              onError={() => setImgFallback(true)}
              style={{
                filter: needsTint ? `hue-rotate(${colorIdx * 38}deg) saturate(1.08)` : undefined,
              }}
            />
          </button>
        </div>

        {/* Boutique Hang-Tag Card */}
        <div className="pn-hang-tag">
          <div className="pn-hang-tag-head">
            <a
              href={detailsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="pn-hang-tag-title"
            >
              <span>{product.displayTitle}</span>
              <ExternalLink size={12} className="pn-hang-ext-icon" />
            </a>
            <div className="pn-hang-tag-price-row">
              <strong className="pn-hang-price">₹{product.price.toLocaleString("en-IN")}</strong>
              <span className="pn-hang-stock">{inStockCount}/4 sizes</span>
            </div>
          </div>

          {/* Personal Recommended Fit Tailor Pill (when standing photo is saved) */}
          {recommendedFit && (
            <div className="pn-hang-fit-pill" title={recommendedFit.badgeLabel}>
              ★ Your Size: {recommendedFit.size} ({recommendedFit.score}%)
            </div>
          )}

          {/* Size Availability Pills */}
          <div className="pn-hang-sizes" aria-label="Available sizes">
            {SIZE_ORDER.map((sz) => {
              const ok = activeSizes[sz].inStock;
              const isRec = recommendedFit?.size === sz;
              return (
                <span key={sz} className={`pn-hang-size-pill ${ok ? "in" : "oos"} ${isRec ? "rec" : ""}`}>
                  {sz}
                </span>
              );
            })}
          </div>

          {/* Shade Swatches (switches garment color right on the hanger) */}
          {product.colors.length > 0 && (
            <div className="pn-hang-swatches">
              <div className="pn-swatch-dots">
                {product.colors.map((c, idx) => (
                  <button
                    key={c.name}
                    type="button"
                    title={c.name}
                    aria-label={`Select ${c.name} for ${product.displayTitle}`}
                    onClick={() => {
                      setImgFallback(false);
                      setColorIdx(idx);
                    }}
                    className={`pn-swatch-dot ${colorIdx === idx ? "active" : ""}`}
                    style={{ background: c.hex }}
                  />
                ))}
              </div>
              <span className="pn-swatch-name">{activeSwatch?.name}</span>
            </div>
          )}

          {/* Action Row (#7 Quick Bag Progress Morph + #10 Liquid Heart) */}
          <div className="pn-hang-actions">
            <button
              type="button"
              className="tf-primary-indigo-btn pn-hang-tryon-btn"
              style={{ padding: "8px 10px", fontSize: "0.78rem", borderRadius: 10 }}
              onClick={() => onOpenFittingRoom(product, colorIdx)}
            >
              <Sparkles size={13} />
              Try On
            </button>
            <button
              type="button"
              className={`tf-action-chip pn-hang-icon-btn mi-progress-btn ${
                bagState === "added" ? "is-done" : ""
              }`}
              title="Add to Bag"
              aria-label={`Add ${product.displayTitle} to bag`}
              style={{
                borderRadius: 10,
                padding: "0 10px",
                ["--mi-prog" as string]: bagState === "idle" ? "0" : "1",
              }}
              onClick={() => {
                setBagState("adding");
                const t1 = window.setTimeout(() => {
                  setBagState("added");
                  onQuickAddToCart(product, firstInStock, colorIdx);
                }, 140);
                const t2 = window.setTimeout(() => setBagState("idle"), 1100);
                bagTimersRef.current.push(t1, t2);
              }}
            >
              {bagState !== "idle" && <span className="mi-progress-fill" aria-hidden="true" />}
              <span className="mi-progress-content">
                {bagState === "added" ? <Check size={14} /> : <ShoppingBag size={14} />}
              </span>
            </button>
            <LiquidHeartButton
              active={isWished}
              size={15}
              className="tf-action-chip pn-hang-icon-btn"
              title={isWished ? "Remove from Wishlist" : "Save to Wishlist"}
              ariaLabel={isWished ? `Remove ${product.displayTitle} from wishlist` : `Save ${product.displayTitle} to wishlist`}
              style={{
                borderRadius: 10,
                padding: "0 9px",
                color: isWished ? "var(--terracotta)" : "var(--ink)",
                borderColor: isWished ? "var(--terracotta)" : "var(--border)",
              }}
              onToggle={() => onToggleWishlist(product.id)}
            />
          </div>
        </div>
      </VelocityTilt>
    </article>
  );
}
