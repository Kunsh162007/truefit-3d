import type { CartEntry } from "@/components/CartDrawer";
import type {
  CompareSelection,
  FitPreference,
  OutfitLayerSelection,
  OutfitLayerSlot,
} from "@/types/truefit";

export const SHOP_STORAGE_KEYS = {
  cart: "truefit_cart_items",
  wishlist: "truefit_wishlist_items",
  compare: "truefit_compare_items",
  outfit: "truefit_outfit_slots",
  theme: "truefit_theme",
  fitPass: "truefit3d.fitpass.v3",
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

/** Purges only legacy Practice Mode cache keys (keeps current Live Mode photo, try-on history & selections). */
export function purgeStaleShopStorage(): void {
  if (typeof window === "undefined") return;
  const legacyKeys = [
    "truefit3d.fitpass.v1",
    "truefit3d.fitpass.v2",
    "truefit3d.tryon.cache.v2",
  ];
  for (const key of legacyKeys) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

/** Loads persisted wishlist product IDs across reloads and tabs. */
export function loadStoredWishlist(): string[] {
  const parsed = readJsonStorage<string[]>(SHOP_STORAGE_KEYS.wishlist, []);
  return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
}

/** Persists wishlist product IDs across reloads and tabs. */
export function saveStoredWishlist(ids: string[]): void {
  writeJsonStorage(SHOP_STORAGE_KEYS.wishlist, ids);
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

/** Loads persisted compare selections shared across storefront tabs. */
export function loadStoredCompare(): CompareSelection[] {
  const parsed = readJsonStorage<CompareSelection[]>(SHOP_STORAGE_KEYS.compare, []);
  return Array.isArray(parsed) ? parsed : [];
}

/** Persists compare selections across reloads and tabs. */
export function saveStoredCompare(items: CompareSelection[]): void {
  writeJsonStorage(SHOP_STORAGE_KEYS.compare, items);
}

/** Loads persisted Complete Look layer selections across storefront tabs. */
export function loadStoredOutfitSlots(): Partial<Record<OutfitLayerSlot, OutfitLayerSelection>> {
  const parsed = readJsonStorage<Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>>(
    SHOP_STORAGE_KEYS.outfit,
    {}
  );
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

/** Persists Complete Look layer selections across reloads and tabs. */
export function saveStoredOutfitSlots(
  slots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>
): void {
  writeJsonStorage(SHOP_STORAGE_KEYS.outfit, slots);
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
