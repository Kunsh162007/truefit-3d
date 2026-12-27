"use client";

import React from "react";
import {
  BarChart3,
  Layers,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { AuthUser } from "@/types/truefit";

interface NavbarProps {
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  compareCount: number;
  cartCount: number;
  hasSavedFitPass: boolean;
  mockMode: boolean;
  credits: number | null;
  liveKeyValid?: boolean;
  liveCreditsRemaining?: number | null;
  authUser: AuthUser | null;
  onOpenJudgeSandbox: () => void;
  onOpenCompare: () => void;
  onOpenInsights: () => void;
  onOpenAuth: () => void;
  onOpenCart: () => void;
  onForgetMe: () => void;
}

const CATEGORIES = [
  { id: "all", label: "Shop All" },
  { id: "jacket", label: "Jackets" },
  { id: "shirt", label: "Shirts & Polos" },
  { id: "sweater", label: "Sweaters" },
  { id: "tshirt", label: "Tees" },
];

export default function Navbar({
  activeCategory,
  onCategoryChange,
  compareCount,
  cartCount,
  hasSavedFitPass,
  mockMode,
  credits,
  liveKeyValid,
  liveCreditsRemaining,
  authUser,
  onOpenJudgeSandbox,
  onOpenCompare,
  onOpenInsights,
  onOpenAuth,
  onOpenCart,
  onForgetMe,
}: NavbarProps) {
  return (
    <header className="tf-nav">
      <div className="tf-nav-inner">
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          <div className="tf-brand">
            <span className="tf-brand-dot" />
            <span>TrueFit 3D</span>
          </div>

          <nav className="tf-nav-links" aria-label="Store categories">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`tf-pill-btn ${activeCategory === cat.id ? "active" : ""}`}
                onClick={() => onCategoryChange(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="tf-nav-actions">
          <span
            className={`tf-action-chip ${mockMode ? "" : "emerald"}`}
            title={
              mockMode
                ? "Running in Practice Mode (0 live Clothsy credits spent)"
                : "Live Clothsy AI connected"
            }
          >
            <ShieldCheck size={14} />
            {mockMode
              ? liveKeyValid && liveCreditsRemaining !== null
                ? `Practice Mode (0 Spent • ${liveCreditsRemaining} Live Ready)`
                : "Practice Mode (0 Credits)"
              : `Live • ${credits ?? "?"} Credits`}
          </span>

          {hasSavedFitPass && (
            <button
              type="button"
              className="tf-action-chip"
              onClick={onForgetMe}
              title="Delete my saved photo & fit profile right now"
            >
              <Trash2 size={14} />
              Forget Me
            </button>
          )}

          <button
            type="button"
            className="tf-action-chip indigo"
            onClick={onOpenJudgeSandbox}
          >
            <Sparkles size={14} />
            Judge Sandbox (.jpg)
          </button>

          <button
            type="button"
            className="tf-action-chip"
            onClick={onOpenCompare}
          >
            <Layers size={14} />
            Compare ({compareCount}/2)
          </button>

          <button
            type="button"
            className="tf-action-chip"
            onClick={onOpenInsights}
          >
            <BarChart3 size={14} />
            Store Owner View
          </button>

          <button
            type="button"
            className={`tf-action-chip ${authUser ? "emerald" : ""}`}
            onClick={onOpenAuth}
          >
            <User size={14} />
            {authUser ? authUser.name : "Sign In"}
          </button>

          <button
            type="button"
            className="tf-action-chip"
            style={{ background: "#0f172a", color: "#fff", borderColor: "#0f172a" }}
            onClick={onOpenCart}
          >
            <ShoppingBag size={14} />
            Bag ({cartCount})
          </button>
        </div>
      </div>
    </header>
  );
}
