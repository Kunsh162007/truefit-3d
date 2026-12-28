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

const STORAGE_KEY = "truefit3d.tryon.cache.v3";
const LEGACY_STORAGE_KEY = "truefit3d.tryon.cache.v2";
const MAX_PERSISTED_ITEMS = 18;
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
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredTryOnHistoryItem[];
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (const item of parsed) {
      if (!item?.key || !item.displayUrl) continue;
      if (now - (item.cachedAtMs ?? 0) > MAX_AGE_MS) continue;
      if (item.job?.mockMode) continue;
      CLIENT_RAM_CACHE.set(item.key, {
        job: item.job,
        fitReport: item.fitReport,
        displayUrl: item.displayUrl,
        cachedAtMs: item.cachedAtMs,
        productId: item.productId,
        displayTitle: item.displayTitle,
        colorName: item.colorName,
        size: item.size,
      });
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistCache(): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  // Persist lightweight HTTPS / /api/media URLs only (never multi-MB base64 data URLs) so reloads stay instant & lag-free.
  const entries: StoredTryOnHistoryItem[] = Array.from(CLIENT_RAM_CACHE.entries())
    .map(([key, val]) => ({ key, ...val }))
    .filter(
      (item) =>
        Boolean(item.displayUrl) &&
        !item.displayUrl.startsWith("data:") &&
        !item.job?.mockMode &&
        now - item.cachedAtMs <= MAX_AGE_MS
    )
    .sort((a, b) => b.cachedAtMs - a.cachedAtMs)
    .slice(0, MAX_PERSISTED_ITEMS);

  for (let limit = entries.length; limit >= 1; limit -= 1) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, limit)));
      return;
    } catch {
      // Shrink saved history count cleanly if quota is tight
    }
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
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
