"use client";

import React, { useState } from "react";
import { LogOut, ShieldCheck, Sparkles, UserCheck, X } from "lucide-react";
import { AuthProfileSync, AuthUser } from "@/types/truefit";

interface AuthModalProps {
  open: boolean;
  user: AuthUser | null;
  profile: AuthProfileSync | null;
  onAuthChanged: (user: AuthUser | null, profile: AuthProfileSync | null) => void;
  onClose: () => void;
}

export default function AuthModal({
  open,
  user,
  profile,
  onAuthChanged,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function submitAuth(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "login" ? { email, password } : { name, email, password }),
      });
      const json = (await res.json()) as {
        user?: AuthUser;
        profile?: AuthProfileSync | null;
        error?: string;
      };
      if (!res.ok || !json.user) {
        throw new Error(json.error ?? "Authentication failed.");
      }
      onAuthChanged(json.user, json.profile ?? null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function signInAsJudge() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/demo-judge", { method: "POST" });
      const json = (await res.json()) as {
        user?: AuthUser;
        profile?: AuthProfileSync | null;
      };
      if (json.user) {
        onAuthChanged(json.user, json.profile ?? null);
        onClose();
      }
    } catch {
      setError("Could not start Judge demo session.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    onAuthChanged(null, null);
    onClose();
  }

  return (
    <div
      className="tf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account & Cloud Sync"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card" style={{ maxWidth: 460 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: "1.18rem", fontWeight: 800 }}>
              {user ? "Signed-In Account & Cloud Wardrobe" : "Sign In or Sync Fit Profile"}
            </h2>
            <p style={{ fontSize: "0.76rem", color: "#64748b" }}>
              Optional — guests can always try clothes on without signing in!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: "none", background: "#f1f5f9", borderRadius: 999, width: 32, height: 32 }}
          >
            <X size={16} />
          </button>
        </div>

        {user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                borderRadius: 12,
                padding: 12,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <UserCheck size={20} color="#047857" />
              <div style={{ fontSize: "0.84rem" }}>
                <strong>{user.name}</strong> ({user.email})
                <div style={{ fontSize: "0.74rem", color: "#065f46" }}>
                  Role: {user.role.toUpperCase()} • HttpOnly Signed Cookie Active
                </div>
              </div>
            </div>

            <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
              <strong style={{ fontSize: "0.82rem", display: "block", marginBottom: 6 }}>
                Synced Try-On History ({profile?.history.length ?? 0})
              </strong>
              {profile && profile.history.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 190, overflowY: "auto" }}>
                  {profile.history.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.78rem",
                        padding: "4px 0",
                        borderTop: "1px solid #f1f5f9",
                      }}
                    >
                      <span>{h.displayTitle}</span>
                      <strong>Size {h.size}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "0.78rem", color: "#64748b" }}>
                  Try on any outfit while signed in to sync your looks across devices.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              style={{
                border: "1px solid #fecdd3",
                background: "#fff1f2",
                color: "#be123c",
                borderRadius: 10,
                padding: "10px 14px",
                fontWeight: 700,
                fontSize: "0.84rem",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <LogOut size={15} />
              Sign Out
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* 1-Click Judge Instant Pass */}
            <button
              type="button"
              onClick={() => void signInAsJudge()}
              disabled={busy}
              style={{
                border: "1.5px solid #c7d2fe",
                background: "#eef2ff",
                color: "#3730a3",
                borderRadius: 12,
                padding: "10px 14px",
                fontWeight: 800,
                fontSize: "0.84rem",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Sparkles size={16} />
              1-Click Judge / Reviewer Sign-In (No Typing Needed)
            </button>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, background: "#f1f5f9", padding: 4, borderRadius: 10 }}>
              <button
                type="button"
                className={`tf-step-tab ${mode === "login" ? "active" : ""}`}
                onClick={() => setMode("login")}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`tf-step-tab ${mode === "register" ? "active" : ""}`}
                onClick={() => setMode("register")}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={submitAuth} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {mode === "register" && (
                <input
                  type="text"
                  placeholder="Your Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: "9px 12px", fontSize: "0.85rem" }}
                />
              )}
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: "9px 12px", fontSize: "0.85rem" }}
              />
              <input
                type="password"
                placeholder="Password (min 6 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: "9px 12px", fontSize: "0.85rem" }}
              />

              {error && (
                <div style={{ fontSize: "0.78rem", color: "#be123c", fontWeight: 600 }}>{error}</div>
              )}

              <button type="submit" className="tf-primary-indigo-btn" disabled={busy}>
                <ShieldCheck size={16} />
                {busy
                  ? "Authenticating…"
                  : mode === "login"
                  ? "Sign In & Sync Wardrobe"
                  : "Create Account & Sync"}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
