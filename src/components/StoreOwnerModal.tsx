"use client";

import React, { useEffect, useState } from "react";
import { Activity, BarChart3, Clock, ShieldCheck, TrendingUp, X } from "lucide-react";
import { StoreInsightsSnapshot } from "@/types/truefit";

interface DiagnosticToolItem {
  id: string;
  name: string;
  category: string;
  status: "active" | "fallback" | "inactive";
  detail: string;
}

interface DiagnosticsPayload {
  ok: boolean;
  summary: { total: number; active: number; fallback: number; inactive: number };
  tools: DiagnosticToolItem[];
}

interface StoreOwnerModalProps {
  open: boolean;
  onClose: () => void;
}

export default function StoreOwnerModal({ open, onClose }: StoreOwnerModalProps) {
  const [insights, setInsights] = useState<StoreInsightsSnapshot | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsPayload | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      fetch("/api/insights")
        .then((r) => r.json())
        .then((d: { insights: StoreInsightsSnapshot }) => setInsights(d.insights))
        .catch(() => {}),
      fetch("/api/diagnostics")
        .then((r) => r.json())
        .then((d: DiagnosticsPayload) => setDiagnostics(d))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="tf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Store Owner Insights View"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: "1.2rem", fontWeight: 800 }}>
              Store Owner View — Live Fit &amp; Speed Insights
            </h2>
            <p style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
              Shows brands real try-on latency, wasted credits prevented, sold-out size demand &amp; fit trends.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close insights modal"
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

        {loading && <div style={{ padding: 20, color: "var(--muted)" }}>Loading live metrics…</div>}

        {!loading && insights && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12 }}>
              <div style={{ background: "var(--surface-elevated)", border: "1px solid var(--border)", borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--ink-soft)", display: "flex", gap: 5 }}>
                  <Clock size={14} /> Avg Try-On Speed
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--ink)", marginTop: 4 }}>
                  {insights.averageRenderSeconds > 0 ? `${insights.averageRenderSeconds}s` : "—"}
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
                  {insights.totalTryOnsCompleted} completed ({insights.cacheHitCount} instant cached)
                </div>
              </div>

              <div style={{ background: "var(--emerald-soft)", border: "1px solid var(--emerald-border)", borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--emerald-ink)", display: "flex", gap: 5 }}>
                  <ShieldCheck size={14} /> Credits Saved
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--ink)", marginTop: 4 }}>
                  {insights.creditsSavedBreakdown.totalCreditsSaved}
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--emerald-ink)" }}>
                  Selfies blocked: {insights.creditsSavedBreakdown.selfieBlocked} • Stock pre-check:{" "}
                  {insights.creditsSavedBreakdown.outOfStockPreCheck}
                </div>
              </div>

              <div style={{ background: "var(--rose-soft)", border: "1px solid var(--rose-border)", borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--rose-ink)", display: "flex", gap: 5 }}>
                  <TrendingUp size={14} /> Sold-Out Demand
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--ink)", marginTop: 4 }}>
                  {insights.soldOutDemand.reduce((acc, s) => acc + s.requestCount, 0)}
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--rose-ink)" }}>
                  Missed sales tracked before spending API credits
                </div>
              </div>
            </div>

            {insights.soldOutDemand.length > 0 && (
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 14 }}>
                <strong style={{ fontSize: "0.86rem", display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                  <BarChart3 size={15} /> Restock Priority Queue
                </strong>
                {insights.soldOutDemand.map((row) => (
                  <div
                    key={`${row.productId}-${row.size}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.8rem",
                      padding: "6px 0",
                      borderTop: "1px solid var(--border)",
                    }}
                  >
                    <span>
                      <strong>{row.displayTitle}</strong> — Size {row.size}
                    </span>
                    <span style={{ color: "var(--rose-ink)", fontWeight: 700 }}>
                      {row.requestCount} shopper{row.requestCount === 1 ? "" : "s"} waiting
                    </span>
                  </div>
                ))}
              </div>
            )}

            {insights.sizeShiftAlerts.length > 0 && (
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 14 }}>
                <strong style={{ fontSize: "0.86rem", display: "block", marginBottom: 8 }}>
                  Size-Chart Feedback Summary
                </strong>
                {insights.sizeShiftAlerts.map((item) => (
                  <div
                    key={item.productId}
                    style={{
                      fontSize: "0.8rem",
                      padding: "6px 0",
                      borderTop: "1px solid var(--border)",
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <span>{item.displayTitle}</span>
                    <span style={{ color: "var(--ink-soft)" }}>
                      {item.alertText ?? `${item.totalChecks} fit check(s) logged`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {diagnostics && (
              <div style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 14 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <strong style={{ fontSize: "0.86rem", display: "flex", alignItems: "center", gap: 6 }}>
                    <Activity size={15} /> Live Tools &amp; System Diagnostics
                  </strong>
                  <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--emerald-ink)" }}>
                    {diagnostics.summary.active} Active • {diagnostics.summary.fallback} Local Fallback •{" "}
                    {diagnostics.summary.inactive} Offline
                  </span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
                  {diagnostics.tools.map((tool) => {
                    const pill =
                      tool.status === "active"
                        ? { bg: "var(--emerald-soft)", color: "var(--emerald-ink)", label: "Active" }
                        : tool.status === "fallback"
                        ? { bg: "var(--amber-soft)", color: "var(--amber-ink)", label: "Local Mode" }
                        : { bg: "var(--rose-soft)", color: "var(--rose-ink)", label: "Inactive" };
                    return (
                      <div
                        key={tool.id}
                        style={{
                          background: "var(--surface-elevated)",
                          border: "1px solid var(--border)",
                          borderRadius: 10,
                          padding: "8px 10px",
                          fontSize: "0.76rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span style={{ fontWeight: 700, color: "var(--ink)" }}>{tool.name}</span>
                          <span
                            style={{
                              background: pill.bg,
                              color: pill.color,
                              fontWeight: 700,
                              fontSize: "0.68rem",
                              padding: "2px 7px",
                              borderRadius: 999,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {pill.label}
                          </span>
                        </div>
                        <div style={{ color: "var(--muted)", marginTop: 4 }}>{tool.detail}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
