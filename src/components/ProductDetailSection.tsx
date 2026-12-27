"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Ruler, Sparkles, Star } from "lucide-react";
import { prewarmVisionModels } from "@/lib/clientVision";
import { ProductItem, SIZE_ORDER, SizeCode } from "@/types/truefit";

interface ProductDetailSectionProps {
  product: ProductItem;
  selectedSize: SizeCode;
  onSelectSize: (size: SizeCode) => void;
  onOpenFittingRoom: (product: ProductItem) => void;
}

function formatPrice(price: number, currency: "INR" | "USD"): string {
  if (currency === "INR") {
    return `₹${price.toLocaleString("en-IN")}`;
  }
  return `$${price}`;
}

function FeelMeter({ label, level, left, right }: { label: string; level: 1 | 2 | 3; left: string; right: string }) {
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
      <strong style={{ color: "#0f172a" }}>{label}</strong>
      <span style={{ color: "#64748b", fontSize: "0.72rem" }}>{left}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            style={{
              height: 6,
              flex: 1,
              borderRadius: 99,
              background: step === level ? "#4338ca" : "#e2e8f0",
            }}
          />
        ))}
      </div>
      <span style={{ color: "#64748b", fontSize: "0.72rem", textAlign: "right" }}>{right}</span>
    </div>
  );
}

export default function ProductDetailSection({
  product,
  selectedSize,
  onSelectSize,
  onOpenFittingRoom,
}: ProductDetailSectionProps) {
  const [activeThumb, setActiveThumb] = useState(0);
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);

  const discountPct =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

  const gallery =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : [product.imageUrl];
  const mainPhotoSrc = gallery[activeThumb] ?? product.imageUrl;

  return (
    <section className="tf-pdp-card" aria-label="Selected product details">
      {/* Left Gallery matching Design Option 2 */}
      <div className="tf-pdp-gallery">
        <div className="tf-pdp-photo-box">
          <img
            src={mainPhotoSrc}
            alt={product.displayTitle}
            style={{
              filter:
                selectedColorIdx > 0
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
              background: "rgba(255,255,255,0.92)",
              padding: "4px 10px",
              borderRadius: 999,
              fontSize: "0.72rem",
              fontWeight: 700,
              color: "#0f172a",
            }}
          >
            {product.intendedFit === "oversized"
              ? "Built-In Oversized Cut"
              : product.intendedFit === "slim"
              ? "Tailored Slim Cut"
              : "Standard Regular Cut"}
          </span>
        </div>

        <div className="tf-pdp-thumbs">
          {gallery.slice(0, 3).map((src, idx) => (
            <button
              key={src}
              type="button"
              className={`tf-pdp-thumb ${activeThumb === idx ? "active" : ""}`}
              onClick={() => setActiveThumb(idx)}
              aria-label={`View angle ${idx + 1}`}
            >
              <img
                src={src}
                alt={`${product.displayTitle} view ${idx + 1}`}
              />
            </button>
          ))}
        </div>
      </div>

      {/* Right Product Info + Try It On CTA */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div>
          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#4338ca", marginBottom: 4 }}>
            {product.subtitle}
          </div>
          <h1
            className="font-display"
            style={{ fontSize: "1.65rem", fontWeight: 800, color: "#0f172a", lineHeight: 1.2 }}
          >
            {product.displayTitle}
          </h1>
        </div>

        {typeof product.rating === "number" ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 2, color: "#f59e0b" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  size={15}
                  fill={n <= Math.round(product.rating ?? 0) ? "#f59e0b" : "none"}
                />
              ))}
            </div>
            <span style={{ fontSize: "0.82rem", color: "#64748b", fontWeight: 600 }}>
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
                background: "#ecfdf5",
                color: "#047857",
                fontSize: "0.76rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 999,
              }}
            >
              <CheckCircle2 size={13} /> Verified Real Garment Specs
            </span>
            {product.origin && (
              <span style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>
                • {product.origin}
              </span>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: "1.45rem", fontWeight: 800, color: "#0f172a" }}>
            {formatPrice(product.price, product.currency)}
          </span>
          {product.originalPrice && product.originalPrice > product.price && (
            <span style={{ fontSize: "0.95rem", color: "#94a3b8", textDecoration: "line-through" }}>
              {formatPrice(product.originalPrice, product.currency)}
            </span>
          )}
          {discountPct > 0 && (
            <span
              style={{
                background: "#dcfce7",
                color: "#15803d",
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

        <p style={{ fontSize: "0.92rem", color: "#475569", lineHeight: 1.5 }}>
          {product.description}
        </p>

        {/* Color Dots */}
        <div>
          <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#334155", marginBottom: 6 }}>
            Color: {product.colors[selectedColorIdx]?.name ?? "Original"}{" "}
            <span style={{ color: "#0f766e", fontWeight: 600 }}>
              • Instant 0-credit swatch in Fitting Room
            </span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {product.colors.map((c, idx) => (
              <button
                key={c.name}
                type="button"
                onClick={() => setSelectedColorIdx(idx)}
                title={c.name}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: c.hex,
                  border: selectedColorIdx === idx ? "2.5px solid #0f172a" : "1.5px solid #cbd5e1",
                  outline: selectedColorIdx === idx ? "2px solid #ffffff" : undefined,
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
              fontSize: "0.78rem",
              marginBottom: 6,
            }}
          >
            <strong style={{ color: "#334155" }}>Sizes &amp; Live Stock</strong>
            <span style={{ color: "#64748b" }}>
              {product.modelReference?.note ??
                `Chest ${product.sizes[selectedSize].chestCm} cm • Length ${product.sizes[selectedSize].lengthCm} cm`}
            </span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SIZE_ORDER.map((sz) => {
              const spec = product.sizes[sz];
              const isSelected = selectedSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onSelectSize(sz)}
                  className={`tf-size-btn ${isSelected ? "active" : ""} ${!spec.inStock ? "oos" : ""}`}
                  title={spec.inStock ? `Size ${sz} in stock` : `Size ${sz} out of stock`}
                >
                  {sz}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fabric Feel Visual Bars */}
        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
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
        </div>

        {/* Primary Option 2 CTA — prewarms MediaPipe WASM on hover! */}
        <button
          type="button"
          className="tf-primary-indigo-btn"
          onMouseEnter={() => prewarmVisionModels()}
          onClick={() => onOpenFittingRoom(product)}
        >
          <Sparkles size={17} />
          Try It On &amp; Check Real Fit
        </button>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "0.76rem",
            color: "#64748b",
            flexWrap: "wrap",
            gap: 6,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Ruler size={14} /> Published cm measurements ({product.sizes[selectedSize].shoulderCm} cm shoulder)
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#0f766e", fontWeight: 600 }}>
            <Check size={14} /> Real cm Fit Guide + 360° 3D
          </span>
        </div>
      </div>
    </section>
  );
}
