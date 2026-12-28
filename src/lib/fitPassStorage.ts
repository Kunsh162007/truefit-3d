import {
  BodyMeasurementsCm,
  FitPreference,
  PhotoValidationResult,
} from "@/types/truefit";

const STORAGE_KEY = "truefit3d.fitpass.v2";
const LEGACY_STORAGE_KEY = "truefit3d.fitpass.v1";

export interface SavedFitPass {
  heightCm: number;
  fitPreference: FitPreference;
  personImageId: string;
  personHash: string;
  expiresAt: string;
  previewDataUrl: string;
  body: BodyMeasurementsCm;
  validation: PhotoValidationResult;
  savedAt: string;
}

export function needsFreshPersonUpload(
  personImageId?: string | null,
  expiresAt?: string | null
): boolean {
  if (!personImageId || !personImageId.trim()) return true;
  if (personImageId.startsWith("img_mock_")) return true;
  if (!expiresAt) return true;
  const expMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(expMs) || expMs <= Date.now() + 5 * 60_000) return true;
  return false;
}

export function loadSavedFitPass(): SavedFitPass | null {
  if (typeof window === "undefined") return null;
  try {
    // Always purge old persisted standing photos / stale Clothsy personImageIds across reloads
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function saveFitPass(_pass: SavedFitPass): void {
  // Keep standing photo strictly in active page memory (never persisted to localStorage)
  // so reloads start fresh with zero base64 storage lag and zero stale personImageIds.
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function clearSavedFitPass(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
