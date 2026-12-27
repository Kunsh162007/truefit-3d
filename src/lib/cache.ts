import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { getServerConfig } from "@/lib/config";
import { coalesceInFlight } from "@/lib/singleflight";

interface CacheEntry {
  value: string;
  expiresAtMs: number | null;
}

const MAX_L1_ENTRIES = 500;

function resolveCacheDir(): string {
  const isServerless = Boolean(
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AWS_EXECUTION_ENV ||
      process.env.VERCEL
  );
  return isServerless
    ? path.join(os.tmpdir(), "truefit3d-cache")
    : path.join(process.cwd(), ".cache");
}

const LOCAL_CACHE_DIR = resolveCacheDir();
const LOCAL_KV_FILE = path.join(LOCAL_CACHE_DIR, "kv.json");

// L1 Hot In-Memory LRU Store (< 0.1ms reads before any Redis / disk round-trip)
const memoryStore = new Map<string, CacheEntry>();
let loadedFromDisk = false;

function setL1(key: string, entry: CacheEntry): void {
  if (memoryStore.has(key)) {
    memoryStore.delete(key);
  } else if (memoryStore.size >= MAX_L1_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey !== undefined) {
      memoryStore.delete(oldestKey);
    }
  }
  memoryStore.set(key, entry);
}

function getL1(key: string): CacheEntry | null {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAtMs !== null && entry.expiresAtMs <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  // Refresh LRU recency
  memoryStore.delete(key);
  memoryStore.set(key, entry);
  return entry;
}

function ensureDiskLoaded(): void {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    const raw = readFileSync(LOCAL_KV_FILE, "utf8");
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (entry.expiresAtMs === null || entry.expiresAtMs > now) {
        setL1(k, entry);
      }
    }
  } catch {
    // Fresh cache
  }
}

function flushToDisk(): void {
  try {
    mkdirSync(LOCAL_CACHE_DIR, { recursive: true });
    const now = Date.now();
    const serializable: Record<string, CacheEntry> = {};
    for (const [k, entry] of memoryStore.entries()) {
      if (entry.expiresAtMs === null || entry.expiresAtMs > now) {
        serializable[k] = entry;
      }
    }
    writeFileSync(LOCAL_KV_FILE, JSON.stringify(serializable), "utf8");
  } catch {
    // Ignore read-only filesystem edge cases gracefully
  }
}

async function upstashCommand(commandArgs: Array<string | number>): Promise<unknown> {
  const { upstash } = getServerConfig();
  const res = await fetch(upstash.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstash.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commandArgs),
    signal: AbortSignal.timeout(4_500),
  });
  if (!res.ok) {
    throw new Error(`Upstash HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { result?: unknown; error?: string };
  if (payload.error) {
    throw new Error(`Upstash error: ${payload.error}`);
  }
  return payload.result ?? null;
}

export async function kvGet<T>(key: string): Promise<T | null> {
  ensureDiskLoaded();
  const l1Hit = getL1(key);
  if (l1Hit) {
    try {
      return JSON.parse(l1Hit.value) as T;
    } catch {
      return null;
    }
  }

  const { upstash } = getServerConfig();
  if (upstash.enabled) {
    return coalesceInFlight(`kvget:${key}`, async () => {
      try {
        const raw = (await upstashCommand(["GET", key])) as string | null;
        if (!raw) return null;
        // Backfill L1 hot cache for 60s
        setL1(key, { value: raw, expiresAtMs: Date.now() + 60_000 });
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    });
  }

  return null;
}

export async function kvSet<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
  const serialized = JSON.stringify(value);
  const expiresAtMs = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
  ensureDiskLoaded();
  setL1(key, { value: serialized, expiresAtMs });

  const { upstash } = getServerConfig();
  if (upstash.enabled) {
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await upstashCommand(["SET", key, serialized, "EX", Math.round(ttlSeconds)]);
      } else {
        await upstashCommand(["SET", key, serialized]);
      }
      return;
    } catch {
      // Continue writing local tmp fallback
    }
  }

  flushToDisk();
}

export async function kvDel(key: string): Promise<void> {
  ensureDiskLoaded();
  memoryStore.delete(key);
  const { upstash } = getServerConfig();
  if (upstash.enabled) {
    try {
      await upstashCommand(["DEL", key]);
    } catch {
      // Ignore
    }
  }
  flushToDisk();
}

export async function kvIncr(key: string): Promise<number> {
  const { upstash } = getServerConfig();
  if (upstash.enabled) {
    try {
      const val = await upstashCommand(["INCR", key]);
      const num = Number(val) || 0;
      setL1(key, { value: JSON.stringify(num), expiresAtMs: Date.now() + 15_000 });
      return num;
    } catch {
      // Fallback locally
    }
  }

  ensureDiskLoaded();
  const existing = getL1(key);
  const current = existing ? Number(JSON.parse(existing.value)) || 0 : 0;
  const next = current + 1;
  setL1(key, { value: JSON.stringify(next), expiresAtMs: null });
  flushToDisk();
  return next;
}

export function getCacheStats(): { l1Size: number; localDir: string } {
  return { l1Size: memoryStore.size, localDir: LOCAL_CACHE_DIR };
}
