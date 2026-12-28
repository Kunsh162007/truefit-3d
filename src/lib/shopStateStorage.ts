import type { CartEntry } from "@/components/CartDrawer";
import type {
  CompareSelection,
  FitPreference,
  OutfitLayerSelection,
  OutfitLayerSlot,
} from "@/types/truefit";

export const SHOP_STORAGE_KEYS = {
  cart: "truefit_cart_items",
  compare: "truefit_compare_items",
  outfit: "truefit_outfit_slots",
  theme: "truefit_theme",
  fitPass: "truefit3d.fitpass.v2",
  heightCm: "truefit_user_height_cm",
  fitPreference: "truefit_user_fit_pref",
} as const;

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/** Purges previously stored standing photos, selected outfits, compare picks & base64 try-on caches. */
export function purgeStaleShopStorage(): void {
  if (typeof window === "undefined") return;
  const keysToClear = [
    SHOP_STORAGE_KEYS.compare,
    SHOP_STORAGE_KEYS.outfit,
    SHOP_STORAGE_KEYS.fitPass,
    "truefit3d.fitpass.v1",
    "truefit3d.tryon.cache.v2",
  ];
  for (const key of keysToClear) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

/** Loads persisted shopping bag items shared across storefront tabs. */
export function loadStoredCart(): CartEntry[] {
  const parsed = readJsonStorage<CartEntry[]>(SHOP_STORAGE_KEYS.cart, []);
  return Array.isArray(parsed) ? parsed : [];
}

/** Persists shopping bag items so open tabs stay in sync. */
export function saveStoredCart(items: CartEntry[]): void {
  writeJsonStorage(SHOP_STORAGE_KEYS.cart, items);
}

/** Compare selections start fresh on reload (not persisted in localStorage). */
export function loadStoredCompare(): CompareSelection[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SHOP_STORAGE_KEYS.compare);
    } catch {
      // Ignore
    }
  }
  return [];
}

/** No-op: keep compare selections strictly in active session memory. */
export function saveStoredCompare(_items: CompareSelection[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SHOP_STORAGE_KEYS.compare);
    } catch {
      // Ignore
    }
  }
}

/** Complete Look outfit selections start fresh on reload (not persisted in localStorage). */
export function loadStoredOutfitSlots(): Partial<Record<OutfitLayerSlot, OutfitLayerSelection>> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SHOP_STORAGE_KEYS.outfit);
    } catch {
      // Ignore
    }
  }
  return {};
}

/** No-op: keep Complete Look selections strictly in active session memory. */
export function saveStoredOutfitSlots(
  _slots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>
): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SHOP_STORAGE_KEYS.outfit);
    } catch {
      // Ignore
    }
  }
}

/** Loads persisted color theme ("light" | "dark"). */
export function loadStoredTheme(): "light" | "dark" | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(SHOP_STORAGE_KEYS.theme);
    return val === "dark" || val === "light" ? val : null;
  } catch {
    return null;
  }
}

/** Persists color theme and applies it on documentElement. */
export function saveStoredTheme(theme: "light" | "dark"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOP_STORAGE_KEYS.theme, theme);
  } catch {
    // Ignore storage errors
  }
}

/** Loads persisted user height in cm (clamped to valid slider range). */
export function loadStoredHeightCm(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SHOP_STORAGE_KEYS.heightCm);
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 140 || n > 215) return null;
    return Math.round(n);
  } catch {
    return null;
  }
}

/** Persists user height in cm so reloads always keep the chosen height. */
export function saveStoredHeightCm(heightCm: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOP_STORAGE_KEYS.heightCm, String(Math.round(heightCm)));
  } catch {
    // Ignore storage errors
  }
}

/** Loads persisted user fit preference ("slim" | "regular" | "relaxed"). */
export function loadStoredFitPreference(): FitPreference | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SHOP_STORAGE_KEYS.fitPreference);
    if (raw === "slim" || raw === "regular" || raw === "relaxed") return raw;
    return null;
  } catch {
    return null;
  }
}

/** Persists user fit preference across reloads and tabs. */
export function saveStoredFitPreference(pref: FitPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHOP_STORAGE_KEYS.fitPreference, pref);
  } catch {
    // Ignore storage errors
  }
}

/** Subscribes to cross-window localStorage updates for shared shopping state. */
export function subscribeShopState(onSync: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const watchedKeys = new Set<string>(Object.values(SHOP_STORAGE_KEYS));
  const handler = (event: StorageEvent) => {
    if (event.key === null || watchedKeys.has(event.key)) {
      onSync();
    }
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}
