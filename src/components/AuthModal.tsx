"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, LogOut, ShieldCheck, UserCheck, X } from "lucide-react";
import { AuthProfileSync, AuthUser } from "@/types/truefit";

interface AuthModalProps {
  open: boolean;
  user: AuthUser | null;
  profile: AuthProfileSync | null;
  reasonMessage?: string | null;
  googleClientIdConfigured?: boolean;
  onAuthChanged: (user: AuthUser | null, profile: AuthProfileSync | null) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, string | number>
          ) => void;
          prompt: () => void;
        };
        oauth2?: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            prompt?: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
        };
      };
    };
  }
}

function GoogleLogoSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function AuthModal({
  open,
  user,
  profile,
  reasonMessage,
  googleClientIdConfigured,
  onAuthChanged,
  onClose,
}: AuthModalProps) {
  const [busy, setBusy] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const oneTapBtnRef = useRef<HTMLDivElement>(null);

  const liveClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "").trim();
  const hasGoogleClientId = Boolean(liveClientId || googleClientIdConfigured);

  async function completeGoogleSignIn(payload: { idToken?: string; accessToken?: string }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        user?: AuthUser;
        profile?: AuthProfileSync | null;
        error?: string;
      };
      if (!res.ok || !json.user) {
        throw new Error(json.error ?? "Google Gmail authentication failed.");
      }
      onAuthChanged(json.user, json.profile ?? null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not authenticate with Google.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open || user || !liveClientId) return;

    const setupGsi = () => {
      if (!window.google?.accounts?.id) return;
      setGsiReady(true);
      window.google.accounts.id.initialize({
        client_id: liveClientId,
        callback: (res) => {
          if (res.credential) {
            void completeGoogleSignIn({ idToken: res.credential });
          } else {
            setBusy(false);
            setError("Google Sign-In was cancelled.");
          }
        },
      });
      if (oneTapBtnRef.current) {
        oneTapBtnRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(oneTapBtnRef.current, {
          theme: "outline",
          size: "large",
          text: "signin_with",
          shape: "pill",
          width: typeof window !== "undefined" ? Math.min(320, Math.max(220, window.innerWidth - 56)) : 320,
        });
      }
    };

    if (window.google?.accounts?.id) {
      setupGsi();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", setupGsi, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = setupGsi;
    script.onerror = () => {
      setError("Could not load Google Sign-In SDK (accounts.google.com).");
    };
    document.head.appendChild(script);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user, liveClientId]);

  if (!open) return null;

  function handleRealGooglePopup() {
    setError(null);
    if (!liveClientId) {
      setError(
        "Google OAuth Client ID (NEXT_PUBLIC_GOOGLE_CLIENT_ID) is not configured yet. See the instructions below."
      );
      return;
    }

    if (window.google?.accounts?.oauth2) {
      setBusy(true);
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: liveClientId,
        scope: "openid email profile",
        prompt: "select_account",
        callback: (resp) => {
          if (resp.access_token) {
            void completeGoogleSignIn({ accessToken: resp.access_token });
          } else {
            setBusy(false);
            setError(resp.error ? `Google Sign-In: ${resp.error}` : "Google Sign-In cancelled.");
          }
        },
      });
      tokenClient.requestAccessToken({ prompt: "select_account" });
      return;
    }

    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
      return;
    }

    setError("Google Sign-In script is still loading. Please try again in a second.");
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
      aria-label="Google Sign In"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card" style={{ maxWidth: 460 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 14,
          }}
        >
          <div>
            <h2 className="font-display" style={{ fontSize: "1.18rem", fontWeight: 800 }}>
              {user ? "Google Account & Synced Wardrobe" : "Sign In with Google"}
            </h2>
            <p style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
              Sign in with Google to save your looks and compare items side by side.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sign-In modal"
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
            }}
          >
            <X size={16} />
          </button>
        </div>

        {user ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                background: "var(--emerald-soft)",
                border: "1px solid var(--emerald-border)",
                borderRadius: 12,
                padding: 12,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  style={{ width: 32, height: 32, borderRadius: 99, objectFit: "cover" }}
                />
              ) : (
                <UserCheck size={20} color="var(--emerald-ink)" />
              )}
              <div style={{ fontSize: "0.84rem" }}>
                <strong>{user.name}</strong> ({user.email})
                <div style={{ fontSize: "0.74rem", color: "var(--emerald-ink)" }}>
                  Verified via Google Gmail • Compare &amp; Cloud Sync Active
                </div>
              </div>
            </div>

            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: 12,
                background: "var(--surface-elevated)",
              }}
            >
              <strong style={{ fontSize: "0.82rem", display: "block", marginBottom: 6 }}>
                Synced Try-On History ({profile?.history.length ?? 0})
              </strong>
              {profile && profile.history.length > 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    maxHeight: 190,
                    overflowY: "auto",
                  }}
                >
                  {profile.history.map((h) => (
                    <div
                      key={h.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.78rem",
                        padding: "4px 0",
                        borderTop: "1px solid var(--border)",
                      }}
                    >
                      <span>{h.displayTitle}</span>
                      <strong>Size {h.size}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  Try on any outfit while signed in to sync your looks across devices.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              style={{
                border: "1px solid var(--rose-border)",
                background: "var(--rose-soft)",
                color: "var(--rose-ink)",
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
            {reasonMessage && (
              <div
                style={{
                  background: "var(--amber-soft)",
                  border: "1px solid var(--amber-border)",
                  color: "var(--amber-ink)",
                  borderRadius: 12,
                  padding: "10px 12px",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{reasonMessage}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleRealGooglePopup}
              disabled={busy || !hasGoogleClientId}
              className="tf-google-signin-btn"
              style={{
                width: "100%",
                justifyContent: "center",
                padding: "12px 16px",
                fontSize: "0.9rem",
                borderRadius: 12,
              }}
            >
              <GoogleLogoSvg />
              {busy ? "Verifying with Google…" : "Sign in with Google Gmail"}
            </button>

            {liveClientId && (
              <div
                ref={oneTapBtnRef}
                style={{
                  display: gsiReady ? "flex" : "none",
                  justifyContent: "center",
                }}
              />
            )}

            {!hasGoogleClientId && (
              <div
                style={{
                  background: "var(--surface-elevated)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: 12,
                  fontSize: "0.78rem",
                  color: "var(--ink-soft)",
                  lineHeight: 1.5,
                }}
              >
                <strong style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <ShieldCheck size={14} /> Real Google OAuth Setup Required
                </strong>
                Add <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID=&lt;your-client-id&gt;.apps.googleusercontent.com</code>{" "}
                in <code>.env.local</code> (and in AWS Amplify Environment Variables) with Authorized JS Origins{" "}
                <code>http://localhost:3000</code> and <code>https://truefit-3d.amplify.app</code>.
              </div>
            )}

            {error && (
              <div style={{ fontSize: "0.78rem", color: "var(--rose-ink)", fontWeight: 600 }}>
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
