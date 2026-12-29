"use client";

import React, { useState } from "react";
import { CheckCircle2, ShoppingBag, Trash2, X } from "lucide-react";
import HoldToConfirmButton from "@/components/micro/HoldToConfirmButton";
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
  onClearCart?: () => void;
  onClose: () => void;
}

export default function CartDrawer({
  open,
  items,
  onRemoveItem,
  onClearCart,
  onClose,
}: CartDrawerProps) {
  const [orderConfirmed, setOrderConfirmed] = useState<{
    count: number;
    totalText: string;
  } | null>(null);

  if (!open) return null;

  const total = items.reduce((sum, item) => sum + item.price, 0);
  const totalText =
    items[0]?.currency === "USD" ? `$${total}` : `₹${total.toLocaleString("en-IN")}`;

  return (
    <div
      className="tf-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setOrderConfirmed(null);
          onClose();
        }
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
            onClick={() => {
              setOrderConfirmed(null);
              onClose();
            }}
            aria-label="Close Shopping Bag"
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface-muted)",
              color: "var(--ink)",
              borderRadius: 999,
              width: 32,
              height: 32,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div className="tf-drawer-body">
          {orderConfirmed ? (
            <div
              style={{
                background: "var(--emerald-soft)",
                border: "1.5px solid var(--emerald-border)",
                borderRadius: 16,
                padding: 20,
                color: "var(--emerald-ink)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
                textAlign: "center",
                marginTop: 18,
              }}
            >
              <CheckCircle2 size={32} style={{ margin: "0 auto" }} />
              <strong style={{ fontSize: "1.05rem" }}>Pehnava Order Confirmed</strong>
              <p style={{ fontSize: "0.84rem", color: "var(--ink-soft)", lineHeight: 1.5 }}>
                {orderConfirmed.count} verified-fit item{orderConfirmed.count === 1 ? "" : "s"} ({orderConfirmed.totalText}) confirmed with Pehnava express dispatch.
              </p>
              <button
                type="button"
                className="tf-dark-cta-btn"
                onClick={() => {
                  setOrderConfirmed(null);
                  onClose();
                }}
              >
                Continue Exploring Wardrobe
              </button>
            </div>
          ) : items.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--muted)", padding: "48px 16px" }}>
              Your bag is empty. Try on any outfit to add your verified size!
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.key}
                style={{
                  display: "flex",
                  gap: 12,
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: 10,
                  background: "var(--surface-elevated)",
                }}
              >
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  style={{ width: 68, height: 84, objectFit: "cover", borderRadius: 8, background: "var(--surface-muted)" }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{item.title}</div>
                  <div style={{ fontSize: "0.76rem", color: "var(--ink-soft)", marginTop: 2 }}>
                    Size <strong>{item.size}</strong> • {item.colorName}
                  </div>
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "var(--emerald-soft)",
                      color: "var(--emerald-ink)",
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
                      : "Custom Garment"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.key)}
                  aria-label="Remove item"
                  style={{ border: "none", background: "transparent", color: "var(--muted)" }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="tf-drawer-footer">
          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, marginBottom: 10 }}>
            <span>Total</span>
            <span>{totalText}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <HoldToConfirmButton
              variant="accent"
              holdMs={950}
              disabled={items.length === 0}
              idleLabel="Hold to Confirm Verified Order"
              holdingLabel="Keep Holding to Place Order…"
              confirmedLabel="Order Verified!"
              style={{ width: "100%" }}
              onConfirm={() => {
                setOrderConfirmed({ count: items.length, totalText });
                onClearCart?.();
              }}
            />
            {items.length > 0 && onClearCart && (
              <HoldToConfirmButton
                variant="danger"
                holdMs={800}
                idleLabel="Hold to Empty Bag"
                holdingLabel="Clearing Bag…"
                confirmedLabel="Bag Emptied"
                style={{ width: "100%" }}
                onConfirm={() => {
                  onClearCart();
                }}
              />
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
