"use client";

import React from "react";
import { CheckCircle2, ShoppingBag, Trash2, X } from "lucide-react";
import { SizeCode } from "@/types/truefit";

export interface CartEntry {
  key: string;
  productId: string;
  title: string;
  price: number;
  currency: "INR" | "USD";
  size: SizeCode;
  fitLabel: string;
  colorName: string;
  imageUrl: string;
}

interface CartDrawerProps {
  open: boolean;
  items: CartEntry[];
  onRemoveItem: (key: string) => void;
  onClose: () => void;
}

export default function CartDrawer({ open, items, onRemoveItem, onClose }: CartDrawerProps) {
  if (!open) return null;

  const total = items.reduce((sum, item) => sum + item.price, 0);

  return (
    <div
      className="tf-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="tf-drawer-panel" style={{ maxWidth: 420 }}>
        <div className="tf-drawer-header">
          <h2 className="font-display" style={{ fontSize: "1.12rem", fontWeight: 800, display: "flex", gap: 8, alignItems: "center" }}>
            <ShoppingBag size={18} />
            Your Shopping Bag ({items.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "#f1f5f9", borderRadius: 999, width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="tf-drawer-body">
          {items.length === 0 ? (
            <div style={{ textAlign: "center", color: "#64748b", padding: "48px 16px" }}>
              Your bag is empty. Try on any outfit to add your verified size!
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.key}
                style={{
                  display: "flex",
                  gap: 12,
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  padding: 10,
                  background: "#ffffff",
                }}
              >
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  style={{ width: 68, height: 84, objectFit: "cover", borderRadius: 8, background: "#dfe2e8" }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{item.title}</div>
                  <div style={{ fontSize: "0.76rem", color: "#475569", marginTop: 2 }}>
                    Size <strong>{item.size}</strong> • {item.colorName}
                  </div>
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#dcfce7",
                      color: "#15803d",
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      padding: "2px 7px",
                      borderRadius: 999,
                      marginTop: 4,
                    }}
                  >
                    <CheckCircle2 size={11} />
                    {item.fitLabel}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: "0.88rem", marginTop: 4 }}>
                    {item.price > 0
                      ? item.currency === "USD"
                        ? `$${item.price}`
                        : `₹${item.price.toLocaleString("en-IN")}`
                      : "Custom Demo"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.key)}
                  aria-label="Remove item"
                  style={{ border: "none", background: "transparent", color: "#94a3b8" }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>

        <div style={{ padding: "14px 22px", borderTop: "1px solid #f1f5f9" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, marginBottom: 10 }}>
            <span>Total</span>
            <span>
              {items[0]?.currency === "USD" ? `$${total}` : `₹${total.toLocaleString("en-IN")}`}
            </span>
          </div>
          <button
            type="button"
            className="tf-dark-cta-btn"
            disabled={items.length === 0}
            onClick={() => {
              alert("Demo checkout ready! All items verified with TrueFit 3D.");
              onClose();
            }}
          >
            Checkout With Verified Fit
          </button>
        </div>
      </aside>
    </div>
  );
}
