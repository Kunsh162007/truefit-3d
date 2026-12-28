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
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedFitPass;
    if (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (parsed.personImageId?.startsWith("img_mock_")) {
      parsed.personImageId = "";
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveFitPass(pass: SavedFitPass): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pass));
  } catch {
    // Handle Safari private / full quota cleanly without crashing upload flow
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
