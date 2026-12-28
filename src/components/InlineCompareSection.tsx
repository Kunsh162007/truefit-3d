"use client";

import React, { useState } from "react";
import { Check, Layers, Plus, Share2, Sparkles, Upload, X } from "lucide-react";
import { resolveProductColorVariant } from "@/lib/catalog";
import { recolorUpperGarmentOnCanvas } from "@/lib/clientVision";
import { evaluateProductFit } from "@/lib/fitEngine";
import { SavedFitPass } from "@/lib/fitPassStorage";
import {
  CompareSelection,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  TryOnJobRecord,
  isLowerBodyCategory,
} from "@/types/truefit";

interface InlineCompareSectionProps {
  products: ProductItem[];
  compareItems: CompareSelection[];
  fitPass: SavedFitPass | null;
  onRemoveCompareKey: (key: string) => void;
  onAddCompareSelection: (sel: CompareSelection) => void;
  onReplaceCompareSelection: (index: number, nextSel: CompareSelection) => void;
  onClearCompare: () => void;
  onCloseCompare: () => void;
  onOpenFittingRoom: (product: ProductItem, colorIdx: number) => void;
  onRequireAuth?: () => void;
  onRequirePhoto: () => void;
}

function formatPriceInr(price: number, currency: "INR" | "USD"): string {
  return currency === "USD" ? `$${price}` : `₹${price.toLocaleString("en-IN")}`;
}

export default function InlineCompareSection({
  products,
  compareItems,
  fitPass,
  onRemoveCompareKey,
  onAddCompareSelection,
  onReplaceCompareSelection,
  onClearCompare,
  onCloseCompare,
  onOpenFittingRoom,
  onRequireAuth,
  onRequirePhoto,
}: InlineCompareSectionProps) {
  const [sizeByKey, setSizeByKey] = useState<Record<string, SizeCode>>({});
  const [tryOnVisualByKey, setTryOnVisualByKey] = useState<Record<string, string>>({});
  const [tryOnJobByKey, setTryOnJobByKey] = useState<Record<string, TryOnJobRecord>>({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedEntries = compareItems
    .map((sel) => {
      const product = products.find((p) => p.id === sel.productId);
      return product ? { sel, product } : null;
    })
    .filter((entry): entry is { sel: CompareSelection; product: ProductItem } => Boolean(entry));

  if (selectedEntries.length < 2) return null;

  const remainingToAdd = products.filter(
    (p) => !selectedEntries.some((entry) => entry.product.id === p.id && entry.sel.colorIdx === 0)
  );

  async function runCompareAllOnMe() {
    if (!fitPass) {
      onRequirePhoto();
      return;
    }
    setLoading(true);
    setError(null);
    setShareUrl(null);
    try {
      // Cache one base try-on per (productId + flat-lay asset) so comparing solid swatches of the same product avoids extra live credits!
      const assetJobMap = new Map<string, { job: TryOnJobRecord; visual: string }>();
      const results: Array<{ key: string; job: TryOnJobRecord; visual: string }> = [];

      for (const { sel, product: baseProd } of selectedEntries) {
        const swatch = baseProd.colors[sel.colorIdx] ?? baseProd.colors[0];
        const size = sizeByKey[sel.key] ?? "M";
        const resolved = resolveProductColorVariant(baseProd, sel.colorIdx);
        const assetKey = `${baseProd.id}:${resolved.tryOnImageUrl ?? resolved.imageUrl}`;

        if (assetJobMap.has(assetKey) && !swatch?.tryOnImageUrl) {
          const baseResult = assetJobMap.get(assetKey)!;
          const recolored = await recolorUpperGarmentOnCanvas({
            sourceImageUrl: baseResult.visual,
            targetHex: swatch?.hex ?? "#4b5563",
            shoulderYNorm: fitPass.body.shoulderYNorm,
            hipYNorm: fitPass.body.hipYNorm,
            region: isLowerBodyCategory(resolved.category) ? "lower" : "upper",
          });
          results.push({ key: sel.key, job: baseResult.job, visual: recolored });
          continue;
        }

        const res = await fetch("/api/tryon", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            consent: true,
            personImageId: fitPass.personImageId,
            personHash: fitPass.personHash,
            productId: baseProd.id,
            colorVariant: swatch?.name,
            fitPreference: fitPass.fitPreference,
            requestedSize: size,
            body: fitPass.body,
            poseValidation: fitPass.validation,
          }),
        });
        const data = (await res.json()) as {
          job?: TryOnJobRecord;
          error?: string;
          code?: string;
        };
        if (res.status === 401 && data.code?.startsWith("SIGNIN_REQUIRED")) {
          onRequireAuth?.();
          setLoading(false);
          return;
        }
        if (!res.ok || !data.job) {
          throw new Error(data.error ?? `Failed to start try-on for ${baseProd.displayTitle}`);
        }
        let job = data.job;
        for (let attempt = 0; attempt < 45 && job.status === "pending"; attempt += 1) {
          await new Promise((r) => setTimeout(r, 950));
          const poll = await fetch(`/api/tryon/${job.id}`);
          if (poll.ok) {
            const pj = (await poll.json()) as { job?: TryOnJobRecord };
            if (pj.job) job = pj.job;
          }
        }

        const visual = job.resultUrl || resolved.tryOnImageUrl || resolved.imageUrl;
        assetJobMap.set(assetKey, { job, visual });
        results.push({ key: sel.key, job, visual });
      }

      const nextVisuals: Record<string, string> = {};
      const nextJobs: Record<string, TryOnJobRecord> = {};
      for (const entry of results) {
        nextVisuals[entry.key] = entry.visual;
        nextJobs[entry.key] = entry.job;
      }
      setTryOnVisualByKey((prev) => ({ ...prev, ...nextVisuals }));
      setTryOnJobByKey((prev) => ({ ...prev, ...nextJobs }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not compare selected outfits.");
    } finally {
      setLoading(false);
    }
  }

  async function createPollForTopTwo() {
    const first = selectedEntries[0];
    const second = selectedEntries[1];
    if (!first || !second) return;
    const r1 = resolveProductColorVariant(first.product, first.sel.colorIdx);
    const r2 = resolveProductColorVariant(second.product, second.sel.colorIdx);
    const s1 = sizeByKey[first.sel.key] ?? "M";
    const s2 = sizeByKey[second.sel.key] ?? "M";
    const j1 = tryOnJobByKey[first.sel.key];
    const j2 = tryOnJobByKey[second.sel.key];

    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookA: {
            label: `${first.product.displayTitle} (${first.product.colors[first.sel.colorIdx]?.name ?? ""})`,
            productId: first.product.id,
            size: s1,
            imageUrl: j1?.resultUrl || r1.imageUrl,
          },
          lookB: {
            label: `${second.product.displayTitle} (${second.product.colors[second.sel.colorIdx]?.name ?? ""})`,
            productId: second.product.id,
            size: s2,
            imageUrl: j2?.resultUrl || r2.imageUrl,
          },
        }),
      });
      const json = (await res.json()) as { shareUrl: string };
      setShareUrl(json.shareUrl);
    } catch {
      setError("Could not create Ask-a-Friend poll link.");
    }
  }

  return (
    <section
      id="inline-compare-section"
      aria-label="Multi-outfit and multi-color comparison"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: 20,
        padding: 22,
        marginBottom: 28,
        boxShadow: "0 10px 28px var(--shadow-soft)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 16,
        }}
      >
        <div>
          <h2 className="font-display" style={{ fontSize: "1.22rem", fontWeight: 800, color: "var(--ink)" }}>
            Compare Selected Items ({selectedEntries.length})
          </h2>
          <p style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
            Compare up to 4 selected items side by side.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {selectedEntries.length < 4 && remainingToAdd.length > 0 && (
            <select
              aria-label="Add another outfit to compare"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onAddCompareSelection({
                    key: `${e.target.value}::0`,
                    productId: e.target.value,
                    colorIdx: 0,
                  });
                }
              }}
              style={{
                border: "1px solid var(--border)",
                background: "var(--surface-elevated)",
                color: "var(--ink)",
                borderRadius: 10,
                padding: "9px 10px",
                fontSize: "0.8rem",
                fontWeight: 700,
              }}
            >
              <option value="">+ Add Item ({selectedEntries.length}/4)</option>
              {remainingToAdd.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayTitle} ({formatPriceInr(p.price, p.currency)})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="tf-primary-indigo-btn"
            style={{ width: "auto", padding: "10px 16px", fontSize: "0.84rem" }}
            disabled={loading}
            onClick={() => void runCompareAllOnMe()}
          >
            {fitPass ? <Layers size={15} /> : <Upload size={15} />}
            {loading
              ? `Comparing ${selectedEntries.length}…`
              : fitPass
              ? `Try & Compare All (${selectedEntries.length}) on Me`
              : "Upload Photo to Compare Fit on Me"}
          </button>

          <button
            type="button"
            className="tf-dark-cta-btn"
            style={{ width: "auto", padding: "10px 14px", fontSize: "0.82rem" }}
            onClick={() => void createPollForTopTwo()}
          >
            <Share2 size={14} />
            Ask a Friend Poll
          </button>

          <button
            type="button"
            className="tf-action-chip"
            onClick={onClearCompare}
          >
            Clear Selection
          </button>

          <button
            type="button"
            className="tf-action-chip"
            onClick={onCloseCompare}
            aria-label="Hide comparison"
          >
            <X size={14} />
            Hide
          </button>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 12, fontSize: "0.82rem", color: "var(--rose-ink)", fontWeight: 600 }}>
          {error}
        </div>
      )}

      {shareUrl && (
        <div
          style={{
            marginBottom: 14,
            background: "var(--emerald-soft)",
            border: "1px solid var(--emerald-border)",
            borderRadius: 12,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--emerald-ink)" }}>
            Friend Poll Ready (Top 2 Looks):{" "}
            <span style={{ textDecoration: "underline" }}>{shareUrl}</span>
          </span>
          <button
            type="button"
            className="tf-action-chip"
            onClick={() => {
              void navigator.clipboard?.writeText(shareUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? <Check size={14} /> : null}
            {copied ? "Copied!" : "Copy Link"}
          </button>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(255px, 1fr))", gap: 16 }}>
        {selectedEntries.map(({ sel, product: base }, idx) => {
          const colorIdx = sel.colorIdx < base.colors.length ? sel.colorIdx : 0;
          const size = sizeByKey[sel.key] ?? "M";
          const swatch = base.colors[colorIdx] ?? base.colors[0];
          const resolved = resolveProductColorVariant(base, colorIdx);
          const spec = resolved.sizes[size];
          const fitReport = fitPass?.body
            ? evaluateProductFit({
                body: fitPass.body,
                product: resolved,
                fitPreference: fitPass.fitPreference,
              })
            : null;
          const evalForSize = fitReport?.evaluations[size];
          const visual = tryOnVisualByKey[sel.key];
          const needsTint = !visual && colorIdx > 0 && !swatch?.imageUrl;

          const nextUnusedColorIdx = base.colors.findIndex(
            (_, cI) => !selectedEntries.some((e) => e.product.id === base.id && e.sel.colorIdx === cI)
          );

          return (
            <div
              key={`${sel.key}-${idx}`}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 16,
                padding: 14,
                background: "var(--surface-elevated)",
                display: "flex",
                flexDirection: "column",
                gap: 11,
              }}
            >
              {/* Slot Switcher & Remove */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    color: "var(--ink)",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    whiteSpace: "nowrap",
                  }}
                >
                  #{idx + 1}
                </span>
                <select
                  aria-label={`Choose outfit #${idx + 1}`}
                  value={base.id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    onReplaceCompareSelection(idx, {
                      key: `${nextId}::0`,
                      productId: nextId,
                      colorIdx: 0,
                    });
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    border: "1px solid var(--border)",
                    background: "var(--surface)",
                    borderRadius: 8,
                    padding: "5px 8px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    color: "var(--ink)",
                  }}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayTitle} ({formatPriceInr(p.price, p.currency)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  title="Remove from comparison"
                  onClick={() => onRemoveCompareKey(sel.key)}
                  style={{
                    border: "1px solid var(--border)",
                    background: "var(--surface)",
                    color: "var(--muted)",
                    borderRadius: 8,
                    width: 28,
                    height: 28,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <X size={13} />
                </button>
              </div>

              {/* Full Head-to-Toe Image Frame */}
              <div
                style={{
                  background: "var(--surface-muted)",
                  borderRadius: 12,
                  aspectRatio: "3 / 3.8",
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {visual ? (
                  <img
                    src={visual}
                    alt={`${base.displayTitle} - ${swatch?.name ?? ""}`}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      filter: needsTint ? `hue-rotate(${colorIdx * 38}deg) saturate(1.08)` : undefined,
                    }}
                  />
                ) : (
                  <a
                    href={`/product/${encodeURIComponent(base.id)}?color=${colorIdx}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "100%",
                      height: "100%",
                    }}
                  >
                    <img
                      src={resolved.imageUrl}
                      alt={`${base.displayTitle} - ${swatch?.name ?? ""}`}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "contain",
                        filter: needsTint ? `hue-rotate(${colorIdx * 38}deg) saturate(1.08)` : undefined,
                      }}
                    />
                  </a>
                )}
              </div>

              {/* Inline Colors + Quick Add Next Color + Sizes */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  {base.colors.map((c, cIdx) => (
                    <button
                      key={c.name}
                      type="button"
                      title={c.name}
                      onClick={() => {
                        onReplaceCompareSelection(idx, {
                          key: `${base.id}::${cIdx}`,
                          productId: base.id,
                          colorIdx: cIdx,
                        });
                      }}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 999,
                        background: c.hex,
                        border: colorIdx === cIdx ? "2px solid var(--ink)" : "1px solid var(--border-strong)",
                        outline: colorIdx === cIdx ? "2px solid var(--surface)" : undefined,
                        outlineOffset: -3,
                      }}
                    />
                  ))}
                  <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--ink-soft)" }}>
                    {swatch?.name}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 4 }}>
                  {SIZE_ORDER.map((sz) => {
                    const sSpec = resolved.sizes[sz];
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSizeByKey((prev) => ({ ...prev, [sel.key]: sz }))}
                        style={{
                          padding: "3px 7px",
                          borderRadius: 999,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          border: size === sz ? "1.5px solid var(--accent)" : "1px solid var(--border)",
                          background: size === sz ? "var(--accent)" : "var(--surface)",
                          color: size === sz ? "var(--accent-contrast)" : sSpec.inStock ? "var(--ink)" : "var(--muted)",
                        }}
                      >
                        {sSpec.sizeLabel ? `${sz}(${sSpec.sizeLabel})` : sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedEntries.length < 4 && nextUnusedColorIdx >= 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onAddCompareSelection({
                      key: `${base.id}::${nextUnusedColorIdx}`,
                      productId: base.id,
                      colorIdx: nextUnusedColorIdx,
                    })
                  }
                  style={{
                    border: "1px dashed var(--border-strong)",
                    background: "var(--surface)",
                    color: "var(--ink-soft)",
                    borderRadius: 8,
                    padding: "5px 8px",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                  }}
                >
                  <Plus size={12} />
                  + Add {base.colors[nextUnusedColorIdx]?.name} variant
                </button>
              )}

              {/* Spec Comparison Matrix */}
              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: "10px 12px",
                  fontSize: "0.76rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>Price</span>
                  <strong style={{ color: "var(--ink)", fontSize: "0.88rem" }}>
                    {formatPriceInr(base.price, base.currency)}
                  </strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>Style &amp; Cut</span>
                  <span style={{ fontWeight: 600, color: "var(--ink-soft)", textTransform: "capitalize" }}>
                    {base.occasions.join(" / ")} • {base.intendedFit}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>
                    Size {spec.sizeLabel ? `${size} (${spec.sizeLabel})` : size} Specs
                  </span>
                  <span style={{ fontWeight: 600, color: "var(--ink-soft)" }}>
                    {isLowerBodyCategory(base.category) && spec.waistCm
                      ? `Waist ${spec.waistCm} • Inseam ${spec.inseamCm ?? 76} cm`
                      : `Chest ${spec.chestCm} • Len ${spec.lengthCm} cm`}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>Stock ({swatch?.name})</span>
                  <span
                    style={{
                      fontWeight: 700,
                      color: spec.inStock ? "var(--emerald-ink)" : "var(--rose-ink)",
                    }}
                  >
                    {spec.inStock ? "In Stock" : "Out of Stock"}
                  </span>
                </div>

                {evalForSize && fitReport ? (
                  <div
                    style={{
                      marginTop: 4,
                      paddingTop: 6,
                      borderTop: "1px dashed var(--border)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span style={{ color: "var(--ink)", fontWeight: 700 }}>
                      Rec: Size {fitReport.recommendedSize}
                    </span>
                    <strong style={{ color: "var(--ink)" }}>
                      {evalForSize.badgeLabel} • {evalForSize.fitScore}%
                    </strong>
                  </div>
                ) : (
                  <div style={{ marginTop: 4, paddingTop: 6, borderTop: "1px dashed var(--border)", color: "var(--muted)" }}>
                    Upload photo to check your Match %.
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenFittingRoom(base, colorIdx)}
                className="tf-dark-cta-btn"
                style={{ padding: "9px 12px", fontSize: "0.78rem", borderRadius: 10 }}
              >
                <Sparkles size={13} />
                Open in Fitting Room
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
