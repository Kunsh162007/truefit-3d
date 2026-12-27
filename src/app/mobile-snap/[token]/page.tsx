"use client";

import React, { use, useState } from "react";
import { AlertTriangle, CheckCircle2, Upload } from "lucide-react";
import { prepareStandingPhotoInBrowser } from "@/lib/clientVision";

export default function MobileSnapPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [consent, setConsent] = useState(false);
  const [heightCm, setHeightCm] = useState(170);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleMobileFile(file: File) {
    if (!consent) {
      setError("Please tick the 18+ consent box first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const prepared = await prepareStandingPhotoInBrowser(file, heightCm);
      if (!prepared.validation.allowed) {
        setError(prepared.validation.message);
        return;
      }

      const form = new FormData();
      form.append("photo", prepared.file);
      form.append("consent", "true");
      form.append("poseValidation", JSON.stringify(prepared.validation));
      const upRes = await fetch("/api/upload", { method: "POST", body: form });
      const upJson = (await upRes.json()) as { personImageId?: string; error?: string };
      if (!upRes.ok || !upJson.personImageId) {
        throw new Error(upJson.error ?? "Upload failed.");
      }

      const handoffRes = await fetch(`/api/qr-handoff/${token}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personImageId: upJson.personImageId,
          imageDataUrl: prepared.dataUrl,
          heightCm,
          fitPreference: "regular",
          body: prepared.body,
        }),
      });
      if (!handoffRes.ok) {
        throw new Error("QR session expired — scan a fresh code on your laptop.");
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 460, margin: "0 auto", padding: 20 }}>
      <div
        style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 16,
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <h1 className="font-display" style={{ fontSize: "1.3rem", fontWeight: 800 }}>
          TrueFit 3D • Phone Photo Bridge
        </h1>
        <p style={{ fontSize: "0.84rem", color: "#64748b" }}>
          Take or pick 1 standing front photo — it will appear directly on your laptop fitting room!
        </p>

        {done ? (
          <div
            style={{
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              borderRadius: 12,
              padding: 16,
              color: "#065f46",
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontWeight: 700,
            }}
          >
            <CheckCircle2 size={22} />
            Sent! Look at your laptop screen now.
          </div>
        ) : (
          <>
            <label style={{ display: "flex", gap: 8, fontSize: "0.82rem", alignItems: "flex-start" }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                style={{ marginTop: 3 }}
              />
              <span>I am 18+ and agree to virtual try-on processing.</span>
            </label>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem" }}>
                <strong>Height</strong>
                <span>{heightCm} cm</span>
              </div>
              <input
                type="range"
                min={145}
                max={205}
                value={heightCm}
                onChange={(e) => setHeightCm(Number(e.target.value))}
                style={{ width: "100%", accentColor: "#4338ca" }}
              />
            </div>

            <label className="tf-primary-indigo-btn" style={{ cursor: "pointer" }}>
              <Upload size={16} />
              {busy ? "Checking & Sending to Laptop…" : "Take or Choose Standing Photo"}
              <input
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleMobileFile(f);
                }}
              />
            </label>

            {error && (
              <div
                style={{
                  background: "#fff1f2",
                  border: "1px solid #fda4af",
                  borderRadius: 10,
                  padding: 10,
                  fontSize: "0.8rem",
                  color: "#be123c",
                  display: "flex",
                  gap: 8,
                }}
              >
                <AlertTriangle size={16} />
                {error}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
