"use client";

import React, { useState } from "react";
import { Link2, Ruler, Sparkles, Upload, X } from "lucide-react";
import { CustomSandboxSpec } from "@/components/FittingRoomDrawer";
import { GarmentCategory, SizeCode } from "@/types/truefit";

interface JudgeSandboxModalProps {
  open: boolean;
  onClose: () => void;
  onLaunchSandbox: (spec: CustomSandboxSpec) => void;
}

const CATEGORIES: Array<{ id: GarmentCategory; label: string }> = [
  { id: "tshirt", label: "T-Shirt" },
  { id: "shirt", label: "Button Shirt" },
  { id: "jacket", label: "Jacket" },
  { id: "coat", label: "Coat / Blazer" },
  { id: "hoodie", label: "Oversized Hoodie" },
  { id: "sweater", label: "Knit Sweater" },
  { id: "jeans", label: "Denim Jeans" },
  { id: "trousers", label: "Trousers & Chinos" },
  { id: "joggers", label: "Joggers & Trackpants" },
  { id: "dress", label: "Dress" },
];

export default function JudgeSandboxModal({
  open,
  onClose,
  onLaunchSandbox,
}: JudgeSandboxModalProps) {
  const [imageUrl, setImageUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<GarmentCategory>("jacket");
  const [showExactCm, setShowExactCm] = useState(false);
  const [chestCm, setChestCm] = useState("112");
  const [lengthCm, setLengthCm] = useState("66");
  const [refSize, setRefSize] = useState<SizeCode>("M");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleFileChange(file: File) {
    setImageFile(file);
    setImageUrl("");
    setError(null);
    const reader = new FileReader();
    reader.onload = () => setPreviewDataUrl(String(reader.result));
    reader.readAsDataURL(file);
  }

  function handleLaunch() {
    if (!imageFile && !imageUrl.trim()) {
      setError("Upload a flat .jpg/.png garment photo or paste a direct HTTPS image link.");
      return;
    }
    if (!imageFile && !imageUrl.trim().startsWith("https://")) {
      setError("Please paste a direct HTTPS image URL (starting with https://).");
      return;
    }

    const parsedChest = Number(chestCm);
    const parsedLength = Number(lengthCm);

    onLaunchSandbox({
      title: title.trim() || `Custom ${category}`,
      category,
      imageUrl: imageFile ? undefined : imageUrl.trim(),
      imageFile: imageFile ?? undefined,
      previewDataUrl: imageFile ? previewDataUrl : imageUrl.trim(),
      measurementsCm:
        showExactCm && parsedChest > 30 && parsedLength > 30
          ? { chestCm: parsedChest, lengthCm: parsedLength, referenceSize: refSize }
          : undefined,
    });
    onClose();
  }

  return (
    <div
      className="tf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Try Any Custom Outfit"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card" style={{ maxWidth: 560 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: "1.2rem", fontWeight: 800 }}>
              Try Any External Piece
            </h2>
          <div style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
            Upload any clothing photo from your device or paste an image link from any store to check your size &amp; try it on.
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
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

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, display: "block", marginBottom: 4 }}>
              Paste Direct HTTPS Garment Link (.jpg / .png under 4 MB)
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
                <Link2
                  size={15}
                  style={{ position: "absolute", left: 10, top: 11, color: "var(--muted)" }}
                />
                <input
                  type="url"
                  placeholder="https://example.com/studio-jacket.jpg"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setImageFile(null);
                    setError(null);
                  }}
                  style={{
                    width: "100%",
                    border: "1px solid var(--border)",
                    background: "var(--surface)",
                    color: "var(--ink)",
                    borderRadius: 10,
                    padding: "9px 10px 9px 32px",
                    fontSize: "0.84rem",
                  }}
                />
              </div>

              <label
                className="tf-action-chip"
                style={{ cursor: "pointer", borderRadius: 10, padding: "0 12px" }}
              >
                <Upload size={14} /> Upload File
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileChange(f);
                  }}
                />
              </label>
            </div>
            {imageFile && (
              <div style={{ fontSize: "0.74rem", color: "var(--emerald-ink)", marginTop: 4, fontWeight: 600 }}>
                ✓ Attached: {imageFile.name}
              </div>
            )}
          </div>

          <div>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, display: "block", marginBottom: 4 }}>
              Garment Name
            </label>
            <input
              type="text"
              placeholder="e.g. Cropped beige corduroy overshirt"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{
                width: "100%",
                border: "1px solid var(--border)",
                background: "var(--surface)",
                color: "var(--ink)",
                borderRadius: 10,
                padding: "9px 12px",
                fontSize: "0.84rem",
              }}
            />
          </div>

          <div>
            <div style={{ fontSize: "0.78rem", fontWeight: 700, marginBottom: 6 }}>
              1-Tap Garment Type → Loads Standard Retail Size Chart
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`tf-pill-btn ${category === cat.id ? "active" : ""}`}
                  style={{
                    padding: "6px 11px",
                    fontSize: "0.78rem",
                  }}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <p style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 5 }}>
              Estimated using standard sizing unless you enter garment measurements below.
            </p>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowExactCm((s) => !s)}
              style={{
                border: "1px dashed var(--border-strong)",
                background: "var(--surface-elevated)",
                color: "var(--ink)",
                borderRadius: 10,
                padding: "7px 12px",
                fontSize: "0.78rem",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Ruler size={14} />
              {showExactCm
                ? "Hide Custom Brand cm Inputs"
                : "+ Enter Brand Chest & Length (cm) for Exact Match"}
            </button>

            {showExactCm && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  gap: 8,
                  marginTop: 8,
                  background: "var(--surface-elevated)",
                  padding: 10,
                  borderRadius: 10,
                  border: "1px solid var(--border)",
                }}
              >
                <div>
                  <label style={{ fontSize: "0.72rem", fontWeight: 700 }}>Ref Size</label>
                  <select
                    value={refSize}
                    onChange={(e) => setRefSize(e.target.value as SizeCode)}
                    style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid var(--border)" }}
                  >
                    <option value="S">S</option>
                    <option value="M">M</option>
                    <option value="L">L</option>
                    <option value="XL">XL</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: "0.72rem", fontWeight: 700 }}>Chest (cm)</label>
                  <input
                    type="number"
                    value={chestCm}
                    onChange={(e) => setChestCm(e.target.value)}
                    style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid var(--border)" }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: "0.72rem", fontWeight: 700 }}>Length (cm)</label>
                  <input
                    type="number"
                    value={lengthCm}
                    onChange={(e) => setLengthCm(e.target.value)}
                    style={{ width: "100%", padding: 6, borderRadius: 6, border: "1px solid var(--border)" }}
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div style={{ fontSize: "0.8rem", color: "var(--rose-ink)", fontWeight: 600 }}>{error}</div>
          )}

          <button type="button" className="tf-primary-indigo-btn" onClick={handleLaunch}>
            <Sparkles size={16} />
            Try On Custom Garment in Fitting Room
          </button>
        </div>
      </div>
    </div>
  );
}
