import { FitPreference, FitReport, SizeCode, TryOnJobRecord } from "@/types/truefit";

interface ClientCachedEntry {
  job: TryOnJobRecord;
  fitReport: FitReport | null;
  displayUrl: string;
  cachedAtMs: number;
}

const CLIENT_RAM_CACHE = new Map<string, ClientCachedEntry>();

function makeKey(params: {
  personHash: string;
  productId: string;
  size: SizeCode;
  fitPreference: FitPreference;
}): string {
  return `${params.personHash}|${params.productId}|${params.size}|${params.fitPreference}`;
}

export function getClientTryOnCache(params: {
  personHash: string;
  productId: string;
  size: SizeCode;
  fitPreference: FitPreference;
}): ClientCachedEntry | null {
  if (!params.personHash) return null;
  return CLIENT_RAM_CACHE.get(makeKey(params)) ?? null;
}

export function setClientTryOnCache(
  params: {
    personHash: string;
    productId: string;
    size: SizeCode;
    fitPreference: FitPreference;
  },
  entry: ClientCachedEntry
): void {
  if (!params.personHash) return;
  if (CLIENT_RAM_CACHE.size > 60) {
    const first = CLIENT_RAM_CACHE.keys().next().value;
    if (first) CLIENT_RAM_CACHE.delete(first);
  }
  CLIENT_RAM_CACHE.set(makeKey(params), entry);
}

export function clearClientTryOnCache(): void {
  CLIENT_RAM_CACHE.clear();
}
