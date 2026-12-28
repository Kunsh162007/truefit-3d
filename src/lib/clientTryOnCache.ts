import { FitPreference, FitReport, SizeCode, TryOnJobRecord } from "@/types/truefit";

export interface ClientCachedEntry {
  job: TryOnJobRecord;
  fitReport: FitReport | null;
  displayUrl: string;
  cachedAtMs: number;
  productId?: string;
  displayTitle?: string;
  colorName?: string;
  size?: SizeCode;
}

interface StoredTryOnHistoryItem extends ClientCachedEntry {
  key: string;
}

const STORAGE_KEY = "truefit3d.tryon.cache.v2";
const MAX_PERSISTED_ITEMS = 24;
const MAX_AGE_MS = 23.5 * 3600 * 1000;

const CLIENT_RAM_CACHE = new Map<string, ClientCachedEntry>();
let hydratedFromStorage = false;

function makeKey(params: {
  personHash: string;
  productId: string;
  size: SizeCode;
  fitPreference: FitPreference;
}): string {
  return `${params.personHash}|${params.productId}|${params.size}|${params.fitPreference}`;
}

function hydrateOnce(): void {
  if (hydratedFromStorage || typeof window === "undefined") return;
  hydratedFromStorage = true;
  try {
    // Purge legacy heavy localStorage try-on cache so reloads stay fast & clean
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function persistCache(): void {
  // Keep generated try-on previews strictly in fast in-memory RAM during this session
  // (avoids synchronous localStorage JSON stalls and clears cleanly on reload).
  if (CLIENT_RAM_CACHE.size > MAX_PERSISTED_ITEMS) {
    const oldestKey = CLIENT_RAM_CACHE.keys().next().value;
    if (oldestKey) CLIENT_RAM_CACHE.delete(oldestKey);
  }
}

export function getClientTryOnCache(params: {
  personHash: string;
  productId: string;
  size: SizeCode;
  fitPreference: FitPreference;
}): ClientCachedEntry | null {
  hydrateOnce();
  if (!params.personHash) return null;
  const exact = CLIENT_RAM_CACHE.get(makeKey(params));
  if (exact) return exact;

  // Fallback: match same person + product regardless of size/fitPreference so earlier generated looks
  // are still remembered instantly without burning another Clothsy credit.
  const prefix = `${params.personHash}|${params.productId}|`;
  let latest: ClientCachedEntry | null = null;
  for (const [k, v] of CLIENT_RAM_CACHE.entries()) {
    if (k.startsWith(prefix) && (!latest || v.cachedAtMs > latest.cachedAtMs)) {
      latest = v;
    }
  }
  return latest;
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
  hydrateOnce();
  if (!params.personHash) return;
  if (CLIENT_RAM_CACHE.size >= 60) {
    const first = CLIENT_RAM_CACHE.keys().next().value;
    if (first) CLIENT_RAM_CACHE.delete(first);
  }
  const key = makeKey(params);
  CLIENT_RAM_CACHE.set(key, entry);
  persistCache();
}

/** Returns all recently generated try-on photos (newest first) remembered across reloads & tabs. */
export function listSavedTryOnHistory(limit = 10): Array<ClientCachedEntry & { key: string }> {
  hydrateOnce();
  const now = Date.now();
  const seenUrls = new Set<string>();
  const list: Array<ClientCachedEntry & { key: string }> = [];
  const sorted = Array.from(CLIENT_RAM_CACHE.entries())
    .map(([key, val]) => ({ key, ...val }))
    .filter((item) => Boolean(item.displayUrl) && now - item.cachedAtMs <= MAX_AGE_MS)
    .sort((a, b) => b.cachedAtMs - a.cachedAtMs);

  for (const item of sorted) {
    if (seenUrls.has(item.displayUrl)) continue;
    seenUrls.add(item.displayUrl);
    list.push(item);
    if (list.length >= limit) break;
  }
  return list;
}

export function clearClientTryOnCache(): void {
  CLIENT_RAM_CACHE.clear();
  hydratedFromStorage = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
