import { kvGet, kvSet } from "@/lib/cache";

export interface TelemetrySummary {
  totalEvents: number;
  errorCount: number;
  avgTryOnMs: number;
  countsByEvent: Record<string, number>;
  lastEventAt: string | null;
}

const TELEMETRY_KEY = "telemetry:summary:v1";
const TELEMETRY_TTL_SEC = 7 * 24 * 3600;

export async function recordServerTelemetryEvent(params: {
  event: string;
  durationMs?: number;
  ok?: boolean;
}): Promise<TelemetrySummary> {
  const existing = (await kvGet<TelemetrySummary>(TELEMETRY_KEY)) ?? {
    totalEvents: 0,
    errorCount: 0,
    avgTryOnMs: 0,
    countsByEvent: {},
    lastEventAt: null,
  };

  const prevCount = existing.countsByEvent[params.event] ?? 0;
  existing.countsByEvent[params.event] = prevCount + 1;
  existing.totalEvents += 1;
  if (params.ok === false) {
    existing.errorCount += 1;
  }
  if (params.event === "tryon_completed" && typeof params.durationMs === "number" && params.durationMs > 0) {
    const completedTotal = existing.countsByEvent["tryon_completed"];
    existing.avgTryOnMs = Math.round(
      ((existing.avgTryOnMs * Math.max(0, completedTotal - 1)) + params.durationMs) / completedTotal
    );
  }
  existing.lastEventAt = new Date().toISOString();

  await kvSet(TELEMETRY_KEY, existing, TELEMETRY_TTL_SEC);
  return existing;
}

export async function getServerTelemetrySummary(): Promise<TelemetrySummary> {
  return (
    (await kvGet<TelemetrySummary>(TELEMETRY_KEY)) ?? {
      totalEvents: 0,
      errorCount: 0,
      avgTryOnMs: 0,
      countsByEvent: {},
      lastEventAt: null,
    }
  );
}
