"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Search, Sparkles, X } from "lucide-react";
import OriginAwareMenu from "@/components/micro/OriginAwareMenu";
import SkeletonHandoffImage from "@/components/micro/SkeletonHandoffImage";
import { hybridSearchProducts } from "@/lib/hybridSearch";
import { ProductItem } from "@/types/truefit";

interface ExpandableSearchProps {
  products: ProductItem[];
  onOpenTryOn: (product: ProductItem, colorIdx?: number) => void;
  onOpenFullModal: () => void;
}

/**
 * #1 Search Expand + #5 Origin-Aware Menu dropdown for the Storefront navbar.
 */
export default function ExpandableSearch({
  products,
  onOpenTryOn,
  onOpenFullModal,
}: ExpandableSearchProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const matches = useMemo(
    () => (open ? hybridSearchProducts(products, query).items.slice(0, 4) : []),
    [products, query, open]
  );

  function goToWardrobeSearch(q: string) {
    const clean = q.trim();
    const url = clean ? `/wardrobe?q=${encodeURIComponent(clean)}` : "/wardrobe";
    setOpen(false);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div ref={wrapRef} className="mi-expand-search">
      <form
        className={`mi-expand-shell ${open ? "is-open" : ""}`}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (!open) {
            setOpen(true);
            return;
          }
          goToWardrobeSearch(query);
        }}
      >
        <button
          type="button"
          className="mi-expand-trigger"
          aria-label="Search clothing"
          title="Search clothing"
          onClick={() => {
            if (open && query.trim()) {
              goToWardrobeSearch(query);
            } else {
              setOpen((v) => !v);
            }
          }}
        >
          <Search size={15} />
        </button>

        <input
          ref={inputRef}
          type="search"
          className="mi-expand-input"
          placeholder="Search blazers, dresses, jeans…"
          value={query}
          aria-hidden={!open}
          tabIndex={open ? 0 : -1}
          onChange={(e) => setQuery(e.target.value)}
        />

        {open && (
          <button
            type="button"
            className="mi-expand-clear"
            aria-label={query ? "Clear search" : "Close search"}
            onClick={() => {
              if (query) {
                setQuery("");
                inputRef.current?.focus();
              } else {
                setOpen(false);
              }
            }}
          >
            <X size={12} />
          </button>
        )}
      </form>

      <OriginAwareMenu
        open={open}
        origin="top right"
        role="region"
        ariaLabel="Quick boutique results"
        style={{
          position: "absolute",
          top: "calc(100% + 10px)",
          right: 0,
          width: "min(320px, 88vw)",
          background: "rgba(28, 19, 14, 0.96)",
          border: "1px solid rgba(214, 174, 104, 0.42)",
          borderRadius: 16,
          padding: 10,
          color: "#fff5e5",
          boxShadow: "0 20px 44px rgba(0, 0, 0, 0.55)",
          backdropFilter: "blur(12px)",
          zIndex: 70,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {["Blazers", "Party Dresses", "Jeans", "Organic Tees"].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setQuery(chip)}
              style={{
                border: "1px solid rgba(233, 193, 122, 0.35)",
                background:
                  query.toLowerCase() === chip.toLowerCase()
                    ? "#e9c17a"
                    : "rgba(255, 244, 224, 0.08)",
                color:
                  query.toLowerCase() === chip.toLowerCase() ? "#26160d" : "#fae8ca",
                borderRadius: 999,
                padding: "3px 9px",
                fontSize: "0.68rem",
                fontWeight: 700,
              }}
            >
              {chip}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
          {matches.map((item) => (
            <div
              key={item.id}
              style={{
                background: "rgba(255, 248, 236, 0.07)",
                border: "1px solid rgba(214, 174, 104, 0.25)",
                borderRadius: 10,
                padding: 6,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <SkeletonHandoffImage
                src={item.tryOnImageUrl ?? item.imageUrl}
                alt={item.displayTitle}
                wrapperStyle={{
                  width: "100%",
                  height: 76,
                  borderRadius: 7,
                  background: "#faf4e8",
                }}
                style={{
                  maxWidth: "88%",
                  maxHeight: "88%",
                  objectFit: "contain",
                  mixBlendMode: "multiply",
                }}
              />
              <div
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.displayTitle}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.68rem", fontWeight: 800, color: "#f6dcb0" }}>
                  ₹{item.price.toLocaleString("en-IN")}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenTryOn(item, 0);
                  }}
                  style={{
                    border: "none",
                    background: "#b85a3a",
                    color: "#fff",
                    borderRadius: 6,
                    padding: "3px 6px",
                    fontSize: "0.62rem",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 3,
                  }}
                >
                  <Sparkles size={10} /> Try
                </button>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => goToWardrobeSearch(query)}
            style={{
              flex: 1,
              border: "none",
              background: "#e9c17a",
              color: "#26160d",
              borderRadius: 9,
              padding: "7px 10px",
              fontSize: "0.74rem",
              fontWeight: 800,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
            }}
          >
            <span>Open in Wardrobe</span>
            <ArrowRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenFullModal();
            }}
            style={{
              border: "1px solid rgba(214, 174, 104, 0.4)",
              background: "transparent",
              color: "#fae8ca",
              borderRadius: 9,
              padding: "7px 9px",
              fontSize: "0.72rem",
              fontWeight: 700,
            }}
          >
            Filter
          </button>
        </div>
      </OriginAwareMenu>
    </div>
  );
}
