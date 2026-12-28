"use client";

import React from "react";
import {
  BarChart3,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AuthUser, GuestQuotaStatus, ProductItem } from "@/types/truefit";

interface SidebarProps {
  openMobile: boolean;
  onCloseMobile: () => void;
  products: ProductItem[];
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  compareCount: number;
  compareMode?: boolean;
  outfitCount: number;
  hasSavedFitPass: boolean;
  credits?: number | null;
  liveCreditsRemaining?: number | null;
  authUser: AuthUser | null;
  guestQuota?: GuestQuotaStatus;
  onOpenJudgeSandbox: () => void;
  onOpenOutfitBuilder: () => void;
  onOpenCompare: () => void;
  onOpenInsights: () => void;
  onForgetMe: () => void;
}

export const SIDEBAR_CATEGORIES: Array<{ id: string; label: string; dot?: string }> = [
  { id: "all", label: "Shop All" },
  { id: "party", label: "Evening & Party", dot: "#71717a" },
  { id: "coat", label: "Coats & Blazers", dot: "#52525b" },
  { id: "tshirt", label: "T-Shirts & Polos", dot: "#71717a" },
  { id: "jeans", label: "Jeans", dot: "#52525b" },
  { id: "trousers", label: "Trousers & Chinos", dot: "#71717a" },
  { id: "joggers", label: "Joggers & Trackpants", dot: "#52525b" },
  { id: "shirt", label: "Shirts & Overshirts", dot: "#71717a" },
  { id: "jacket", label: "Jackets & Bombers", dot: "#52525b" },
  { id: "hoodie", label: "Hoodies & Sweats", dot: "#71717a" },
  { id: "sweater", label: "Sweaters & Knits", dot: "#52525b" },
  { id: "dress", label: "Dresses", dot: "#71717a" },
];

export default function Sidebar({
  openMobile,
  onCloseMobile,
  products,
  activeCategory,
  onCategoryChange,
  compareCount,
  compareMode = false,
  outfitCount,
  hasSavedFitPass,
  authUser,
  onOpenJudgeSandbox,
  onOpenOutfitBuilder,
  onOpenCompare,
  onOpenInsights,
  onForgetMe,
}: SidebarProps) {
  function countFor(catId: string): number {
    if (catId === "all") return products.length;
    if (catId === "party") return products.filter((p) => p.occasions.includes("Party")).length;
    return products.filter((p) => p.category === catId).length;
  }

  return (
    <>
      <div
        className={`tf-sidebar-backdrop ${openMobile ? "open" : ""}`}
        onClick={onCloseMobile}
      />
      <aside className={`tf-sidebar ${openMobile ? "open" : ""}`} aria-label="Categories & Studio Tools">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "2px 6px 6px 6px",
          }}
        >
          <span className="tf-sidebar-section-label" style={{ padding: 0 }}>
            Shop by Category
          </span>
          <button
            type="button"
            className="tf-mobile-menu-btn"
            aria-label="Close menu"
            onClick={onCloseMobile}
            style={{ width: 28, height: 28 }}
          >
            <X size={14} />
          </button>
        </div>

        <nav aria-label="Outfit categories" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {SIDEBAR_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`tf-sidebar-item ${activeCategory === cat.id ? "active" : ""}`}
              onClick={() => {
                onCategoryChange(cat.id);
                onCloseMobile();
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                {cat.dot && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 99,
                      background: activeCategory === cat.id ? "var(--accent-contrast)" : cat.dot,
                      flexShrink: 0,
                    }}
                  />
                )}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {cat.label}
                </span>
              </span>
              <span className="tf-sidebar-count">{countFor(cat.id)}</span>
            </button>
          ))}
        </nav>

        <div className="tf-sidebar-divider" />

        <div className="tf-sidebar-section-label">Fitting &amp; Styling</div>

        {hasSavedFitPass && (
          <button
            type="button"
            className="tf-sidebar-item"
            onClick={() => {
              onForgetMe();
              onCloseMobile();
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Trash2 size={14} />
              Clear Saved Photo
            </span>
          </button>
        )}

        <button
          type="button"
          className="tf-sidebar-item"
          onClick={() => {
            onOpenOutfitBuilder();
            onCloseMobile();
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Sparkles size={14} />
            Complete Look ({outfitCount}/3)
          </span>
        </button>

        <button
          type="button"
          className="tf-sidebar-item"
          onClick={() => {
            onOpenJudgeSandbox();
            onCloseMobile();
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Upload size={14} />
            Custom Piece Try-On
          </span>
        </button>

        <button
          type="button"
          className={`tf-sidebar-item ${compareMode ? "active" : ""}`}
          onClick={() => {
            onOpenCompare();
            onCloseMobile();
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Layers size={14} />
            Compare ({compareCount})
          </span>
          {!authUser && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 3,
                fontSize: "0.66rem",
                color: "var(--muted)",
                fontWeight: 700,
              }}
            >
              <Lock size={10} /> Sign in
            </span>
          )}
        </button>

        <button
          type="button"
          className="tf-sidebar-item"
          onClick={() => {
            onOpenInsights();
            onCloseMobile();
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <BarChart3 size={14} />
            Store Analytics
          </span>
        </button>
      </aside>
    </>
  );
}
