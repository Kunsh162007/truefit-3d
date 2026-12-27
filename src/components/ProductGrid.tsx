"use client";

import React from "react";
import { Check, Plus, Sparkles } from "lucide-react";
import { prewarmVisionModels } from "@/lib/clientVision";
import { ProductItem, SIZE_ORDER } from "@/types/truefit";

interface ProductGridProps {
  products: ProductItem[];
  selectedProductId: string;
  compareIds: string[];
  onSelectProduct: (product: ProductItem) => void;
  onOpenFittingRoom: (product: ProductItem) => void;
  onToggleCompare: (productId: string) => void;
}

export default function ProductGrid({
  products,
  selectedProductId,
  compareIds,
  onSelectProduct,
  onOpenFittingRoom,
  onToggleCompare,
}: ProductGridProps) {
  return (
    <section aria-label="Store catalog">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div>
          <h2 className="font-display" style={{ fontSize: "1.2rem", fontWeight: 800 }}>
            Browse Boutique Collection ({products.length})
          </h2>
          <p style={{ fontSize: "0.84rem", color: "#64748b" }}>
            Click any outfit to inspect details, launch the Virtual Fitting Room, or pick 2 to Compare Side-by-Side.
          </p>
        </div>
      </div>

      <div className="tf-grid">
        {products.map((product) => {
          const isSelected = product.id === selectedProductId;
          const isComparing = compareIds.includes(product.id);
          const hasOos = SIZE_ORDER.some((sz) => !product.sizes[sz].inStock);

          return (
            <article
              key={product.id}
              className={`tf-sku-card ${isSelected ? "selected" : ""}`}
            >
              <div
                onClick={() => onSelectProduct(product)}
                style={{
                  background: "#dfe2e8",
                  aspectRatio: "4 / 4.3",
                  position: "relative",
                  cursor: "pointer",
                  overflow: "hidden",
                }}
              >
                <img
                  src={product.imageUrl}
                  alt={product.displayTitle}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
                {product.intendedFit === "oversized" && (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      background: "rgba(15,23,42,0.86)",
                      color: "#fff",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    Already Oversized
                  </span>
                )}
                {hasOos && (
                  <span
                    style={{
                      position: "absolute",
                      bottom: 10,
                      left: 10,
                      background: "#fff1f2",
                      color: "#be123c",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: 999,
                    }}
                  >
                    Stock Pre-Check Demo
                  </span>
                )}
              </div>

              <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                <div
                  onClick={() => onSelectProduct(product)}
                  style={{ cursor: "pointer" }}
                >
                  <div style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 600 }}>
                    {product.subtitle}
                  </div>
                  <h3 style={{ fontSize: "0.98rem", fontWeight: 700, color: "#0f172a", marginTop: 2 }}>
                    {product.displayTitle}
                  </h3>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 800, color: "#0f172a" }}>
                    {product.currency === "USD" ? `$${product.price}` : `₹${product.price.toLocaleString("en-IN")}`}
                  </span>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      color: "#475569",
                      fontWeight: 600,
                    }}
                  >
                    {SIZE_ORDER.filter((s) => product.sizes[s].inStock).length}/4 sizes in stock
                  </span>
                </div>

                <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 4 }}>
                  <button
                    type="button"
                    className="tf-primary-indigo-btn"
                    style={{ padding: "9px 12px", fontSize: "0.82rem", borderRadius: 10 }}
                    onMouseEnter={() => prewarmVisionModels()}
                    onClick={() => {
                      onSelectProduct(product);
                      onOpenFittingRoom(product);
                    }}
                  >
                    <Sparkles size={14} />
                    Try It On
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCompare(product.id)}
                    style={{
                      border: isComparing ? "1.5px solid #4338ca" : "1.5px solid #cbd5e1",
                      background: isComparing ? "#eef2ff" : "#ffffff",
                      color: isComparing ? "#4338ca" : "#334155",
                      borderRadius: 10,
                      padding: "0 11px",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {isComparing ? <Check size={13} /> : <Plus size={13} />}
                    Compare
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
