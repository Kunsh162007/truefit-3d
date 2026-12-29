"use client";

import React, { useState } from "react";
import { Check, Copy, Layers, Share2, X } from "lucide-react";
import { SavedFitPass } from "@/lib/fitPassStorage";
import { FitReport, ProductItem, TryOnJobRecord } from "@/types/truefit";

interface CompareModalProps {
  open: boolean;
  products: ProductItem[];
  compareIds: string[];
  fitPass: SavedFitPass | null;
  onClose: () => void;
  onRequirePhoto: () => void;
}

export default function CompareModal({
  open,
  products,
  compareIds,
  fitPass,
  onClose,
  onRequirePhoto,
}: CompareModalProps) {
  const [loading, setLoading] = useState(false);
  const [lookA, setLookA] = useState<{ job: TryOnJobRecord; fitReport: FitReport | null } | null>(
    null
  );
  const [lookB, setLookB] = useState<{ job: TryOnJobRecord; fitReport: FitReport | null } | null>(
    null
  );
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const itemA = products.find((p) => p.id === compareIds[0]) ?? products[0];
  const itemB = products.find((p) => p.id === compareIds[1]) ?? products[1];

  async function runParallelCompare() {
    if (!fitPass) {
      onClose();
      onRequirePhoto();
      return;
    }
    setLoading(true);
    setError(null);
    setShareUrl(null);
    try {
      const res = await fetch("/api/tryon/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: true,
          personImageId: fitPass.personImageId,
          personHash: fitPass.personHash,
          productIdA: itemA.id,
          productIdB: itemB.id,
          fitPreference: fitPass.fitPreference,
          body: fitPass.body,
          poseValidation: fitPass.validation,
        }),
      });
      const json = (await res.json()) as {
        lookA: { job: TryOnJobRecord; fitReport: FitReport | null };
        lookB: { job: TryOnJobRecord; fitReport: FitReport | null };
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Compare failed.");

      let jobA = json.lookA.job;
      let jobB = json.lookB.job;

      // Poll both in parallel
      for (let i = 0; i < 45; i += 1) {
        if (jobA.status !== "pending" && jobB.status !== "pending") break;
        await new Promise((r) => setTimeout(r, 1000));
        const [rA, rB] = await Promise.all([
          jobA.status === "pending" ? fetch(`/api/tryon/${jobA.id}`).then((r) => r.json()) : Promise.resolve({ job: jobA }),
          jobB.status === "pending" ? fetch(`/api/tryon/${jobB.id}`).then((r) => r.json()) : Promise.resolve({ job: jobB }),
        ]);
        if (rA.job) jobA = rA.job;
        if (rB.job) jobB = rB.job;
      }

      setLookA({ job: jobA, fitReport: json.lookA.fitReport });
      setLookB({ job: jobB, fitReport: json.lookB.fitReport });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not compare outfits.");
    } finally {
      setLoading(false);
    }
  }

  async function createFriendPoll() {
    if (!lookA || !lookB) return;
    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookA: {
            label: itemA.displayTitle,
            productId: itemA.id,
            size: lookA.job.chosenSize,
            imageUrl: lookA.job.mockMode ? itemA.imageUrl : lookA.job.resultUrl || itemA.imageUrl,
          },
          lookB: {
            label: itemB.displayTitle,
            productId: itemB.id,
            size: lookB.job.chosenSize,
            imageUrl: lookB.job.mockMode ? itemB.imageUrl : lookB.job.resultUrl || itemB.imageUrl,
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
    <div
      className="tf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Compare 2 Outfits"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: "1.2rem", fontWeight: 800 }}>
              Compare 2 Outfits at Once (2× Faster Parallel)
            </h2>
            <p style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
              Fires both Clothsy AI try-ons together — plus 1-click “Ask a Friend” voting link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compare modal"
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

        <div className="tf-compare-modal-grid" style={{ marginBottom: 14 }}>
          {[
            { label: "Look A", item: itemA, state: lookA },
            { label: "Look B", item: itemB, state: lookB },
          ].map(({ label, item, state }) => (
            <div
              key={item.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 14,
                padding: 12,
                background: "var(--surface-elevated)",
              }}
            >
              <div style={{ fontSize: "0.72rem", fontWeight: 800, color: "var(--ink)", marginBottom: 4 }}>
                {label} • {item.displayTitle}
              </div>
              <div
                style={{
                  background: "var(--surface-muted)",
                  borderRadius: 10,
                  aspectRatio: "3 / 4.2",
                  overflow: "hidden",
                  marginBottom: 8,
                }}
              >
                <img
                  src={
                    state?.job.status === "success" && !state.job.mockMode && state.job.resultUrl
                      ? state.job.resultUrl
                      : fitPass && state?.job.status === "success"
                      ? fitPass.previewDataUrl
                      : item.imageUrl
                  }
                  alt={item.displayTitle}
                  style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />
              </div>
              {state?.fitReport && (
                <div style={{ fontSize: "0.76rem", color: "var(--ink)", fontWeight: 700 }}>
                  Best Size {state.job.chosenSize} •{" "}
                  {state.fitReport.evaluations[state.job.chosenSize].badgeLabel} (
                  {state.fitReport.evaluations[state.job.chosenSize].fitScore}%)
                </div>
              )}
              {state?.job.status === "blocked_out_of_stock" && (
                <div style={{ fontSize: "0.74rem", color: "var(--rose-ink)", fontWeight: 700 }}>
                  Size {state.job.chosenSize} Sold Out (0 credits used)
                </div>
              )}
            </div>
          ))}
        </div>

        {error && (
          <div style={{ fontSize: "0.8rem", color: "var(--rose-ink)", marginBottom: 10 }}>{error}</div>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className="tf-primary-indigo-btn"
            style={{ flex: 1 }}
            disabled={loading}
            onClick={() => void runParallelCompare()}
          >
            <Layers size={16} />
            {loading ? "Generating Both Outfits Together…" : "Compare Both on Me Now"}
          </button>

          {lookA && lookB && (
            <button
              type="button"
              className="tf-dark-cta-btn"
              style={{ flex: 1 }}
              onClick={() => void createFriendPoll()}
            >
              <Share2 size={16} />
              Create “Ask a Friend” Poll Link
            </button>
          )}
        </div>

        {shareUrl && (
          <div
            style={{
              marginTop: 12,
              background: "var(--emerald-soft)",
              border: "1px solid var(--emerald-border)",
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              flexWrap: "wrap",
              fontSize: "0.8rem",
            }}
          >
            <a href={shareUrl} target="_blank" rel="noreferrer" style={{ color: "var(--emerald-ink)", fontWeight: 700 }}>
              {shareUrl}
            </a>
            <button
              type="button"
              className="tf-action-chip"
              onClick={() => {
                void navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
