import { NextResponse } from "next/server";
import { getAccountCredits } from "@/lib/clothsyService";
import { getServerConfig } from "@/lib/config";

export async function GET() {
  const cfg = getServerConfig();
  let creditsInfo: { credits: number | null; mockMode: boolean; warning?: string } = {
    credits: null,
    mockMode: cfg.mockMode,
  };

  try {
    creditsInfo = await getAccountCredits();
  } catch (err) {
    creditsInfo = {
      credits: null,
      mockMode: cfg.mockMode,
      warning: err instanceof Error ? err.message : "Could not check Clothsy credits.",
    };
  }

  return NextResponse.json({
    ok: true,
    service: "truefit-3d-backend",
    mockMode: cfg.mockMode,
    clothsyKeyConfigured: cfg.clothsyKeyConfigured,
    liveKeyValid: Boolean((creditsInfo as { liveKeyValid?: boolean }).liveKeyValid),
    liveCreditsRemaining:
      (creditsInfo as { liveCreditsRemaining?: number | null }).liveCreditsRemaining ?? null,
    integrations: {
      upstashRedis: cfg.upstash.enabled,
      cloudflareR2: cfg.r2.enabled,
      modal3dGpu: cfg.modal.enabled,
      depthAnythingV2: true,
      posthogTelemetry: Boolean((process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim()),
    },
    account: creditsInfo,
  });
}
