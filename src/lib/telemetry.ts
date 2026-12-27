export type TelemetryEventName =
  | "photo_validated"
  | "selfie_blocked"
  | "depth_estimated"
  | "tryon_started"
  | "tryon_completed"
  | "color_swatch_changed"
  | "size_switched"
  | "3d_generated"
  | "qr_handoff_used"
  | "auth_signed_in";

let posthogInitAttempted = false;
let posthogReady = false;

/**
 * Initializes browser telemetry cleanly. When NEXT_PUBLIC_POSTHOG_KEY is present,
 * boots MIT/Apache PostHog SDK in cookieless memory persistence mode; otherwise uses
 * TrueFit's zero-config first-party /api/telemetry endpoint so metrics still flow cleanly.
 */
export async function initTelemetry(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (posthogInitAttempted) return posthogReady;
  posthogInitAttempted = true;

  const key = (process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim();
  if (!key) {
    posthogReady = false;
    return false;
  }

  try {
    const { default: posthog } = await import("posthog-js");
    posthog.init(key, {
      api_host: (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").trim(),
      persistence: "memory",
      autocapture: false,
      capture_pageview: false,
    });
    posthogReady = true;
    return true;
  } catch {
    posthogReady = false;
    return false;
  }
}

export async function trackEvent(
  event: TelemetryEventName,
  props?: {
    durationMs?: number;
    ok?: boolean;
    meta?: Record<string, string | number | boolean>;
  }
): Promise<void> {
  if (typeof window === "undefined") return;

  if (posthogReady) {
    try {
      const { default: posthog } = await import("posthog-js");
      posthog.capture(event, {
        ...(props?.meta ?? {}),
        ...(props?.durationMs !== undefined ? { duration_ms: props.durationMs } : {}),
        ...(props?.ok !== undefined ? { ok: props.ok } : {}),
      });
    } catch {
      // Fall through cleanly to first-party route
    }
  }

  void fetch("/api/telemetry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event,
      durationMs: props?.durationMs,
      ok: props?.ok ?? true,
    }),
    keepalive: true,
  }).catch(() => {});
}
