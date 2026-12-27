import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { getServerTelemetrySummary, recordServerTelemetryEvent } from "@/lib/telemetryServer";

export async function GET() {
  const summary = await getServerTelemetrySummary();
  return NextResponse.json({
    ok: true,
    posthogKeyConfigured: Boolean((process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim()),
    summary,
  });
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit({
    key: `telemetry:${getClientIp(req)}`,
    limit: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many telemetry events" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      event?: string;
      durationMs?: number;
      ok?: boolean;
    };
    const event = typeof body.event === "string" ? body.event.trim().slice(0, 64) : "";
    if (!event) {
      return NextResponse.json({ error: "Missing telemetry event name" }, { status: 400 });
    }

    const summary = await recordServerTelemetryEvent({
      event,
      durationMs: typeof body.durationMs === "number" ? body.durationMs : undefined,
      ok: typeof body.ok === "boolean" ? body.ok : true,
    });

    return NextResponse.json({ ok: true, summary });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
