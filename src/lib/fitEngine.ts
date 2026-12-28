import { findSimilarInStockProducts } from "@/lib/catalog";
import {
  BodyMeasurementsCm,
  FitBadge,
  FitPreference,
  FitReport,
  GarmentCategory,
  IntendedFit,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  SizeFitEvaluation,
  SizingSource,
  StockPreCheckResult,
  ZoneEaseDetail,
  isLowerBodyCategory,
} from "@/types/truefit";

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function normalizeChestCircumference(rawChestCm: number): number {
  return rawChestCm < 72 ? rawChestCm * 2 : rawChestCm;
}

function getStretchChestBuffer(stretch: 1 | 2 | 3): number {
  // Stretchy knits forgive smaller positive ease; rigid denim needs more breathing room.
  if (stretch === 3) return -2;
  if (stretch === 2) return 0;
  return 2;
}

function getTargetTopLengthCm(category: GarmentCategory, body: BodyMeasurementsCm): number | null {
  // Ideal garment length scales naturally with the shopper's height & torso length so tall/lean
  // shoppers (e.g. 176 cm) aren't squeezed into short Size S sleeves/hems.
  const baseTorso = Math.max(body.torsoLengthCm, body.heightCm * 0.295);
  switch (category) {
    case "tshirt":
      return baseTorso + 18.0; // ~70 cm for 176 cm shopper (Size M)
    case "shirt":
      return baseTorso + 21.0; // ~73 cm for 176 cm shopper (Size M)
    case "sweater":
      return baseTorso + 15.0; // ~67 cm for 176 cm shopper (Size M)
    case "jacket":
      return baseTorso + 15.5; // ~67.5 cm for 176 cm shopper (Size M)
    case "hoodie":
      return baseTorso + 18.0; // ~70 cm for 176 cm shopper (Size M)
    case "coat":
      return baseTorso + 41.0; // ~93-94 cm for 176 cm shopper (Size M)
    default:
      return null;
  }
}

function getTargetEaseForCategoryAndCut(category: GarmentCategory, cut: IntendedFit): number {
  const baseByCategory: Record<GarmentCategory, number> = {
    tshirt: 9.5,
    dress: 9.0,
    shirt: 13.5,
    sweater: 13.5,
    jacket: 17.5,
    coat: 20.0,
    hoodie: 20.5,
    jeans: 4.5,
    trousers: 4.5,
    joggers: 5.5,
  };
  const base = baseByCategory[category] ?? 10.0;
  if (cut === "slim") return Math.max(5.0, base - 4.0);
  if (cut === "oversized") return base + 4.5;
  return base;
}

function getTargetShoulderEase(category: GarmentCategory, cut: IntendedFit): number {
  const isOuter = category === "jacket" || category === "coat" || category === "hoodie";
  const base = isOuter ? 4.5 : category === "dress" ? 1.0 : category === "tshirt" ? 1.2 : 2.2;
  if (cut === "slim") return Math.max(0.5, base - 1.2);
  if (cut === "oversized") return base + 2.5;
  return base;
}

function classifyBadge(
  chestEaseCm: number,
  shoulderEaseCm: number,
  stretch: 1 | 2 | 3,
  targetEaseCm: number
): FitBadge {
  const stretchBuffer = getStretchChestBuffer(stretch);
  const minTight = Math.max(2, targetEaseCm - 7.5) + stretchBuffer;
  const maxSnug = targetEaseCm - 3.5 + stretchBuffer;
  const maxJustRight = targetEaseCm + 4.5 + Math.max(0, stretchBuffer);

  if (chestEaseCm < minTight || shoulderEaseCm < -2.2) {
    return "too_tight";
  }
  if (chestEaseCm <= maxSnug) {
    return "fitted_snug";
  }
  if (chestEaseCm <= maxJustRight) {
    return "just_right";
  }
  return "relaxed_loose";
}

function badgeToLabel(badge: FitBadge): string {
  switch (badge) {
    case "too_tight":
      return "Too Tight";
    case "fitted_snug":
      return "Fitted / Snug";
    case "just_right":
      return "Just Right";
    case "relaxed_loose":
      return "Relaxed / Loose";
  }
}

function describeHemPlacement(hemLineYNorm: number, hipYNorm: number, shoulderYNorm: number): string {
  const torsoSpan = Math.max(hipYNorm - shoulderYNorm, 0.12);
  const relFromHip = (hemLineYNorm - hipYNorm) / torsoSpan;
  if (relFromHip < -0.18) return "Cropped above waist";
  if (relFromHip < 0.05) return "Hits right at waist";
  if (relFromHip < 0.25) return "Hits mid-hip";
  if (relFromHip < 0.55) return "Hits upper-to-mid thigh";
  return "Longline / below mid-thigh";
}

function evaluateSingleSize(
  size: SizeCode,
  body: BodyMeasurementsCm,
  product: ProductItem
): SizeFitEvaluation {
  const spec = product.sizes[size];
  const isLowerBody = isLowerBodyCategory(product.category) || Boolean(spec.waistCm);

  if (isLowerBody) {
    const garmentWaistCm = spec.waistCm ?? spec.chestCm;
    const stretchBuf = product.fabricFeel.stretch === 3 ? -1.5 : product.fabricFeel.stretch === 2 ? -0.5 : 0;
    const waistEaseCm = Number((garmentWaistCm - body.waistCircumferenceCm).toFixed(1));
    const inseamCm = spec.inseamCm ?? Number((spec.lengthCm * 0.74).toFixed(1));
    const inseamEaseCm = Number((inseamCm - body.inseamLengthCm).toFixed(1));
    const targetWaistEase =
      product.intendedFit === "slim" ? 1.0 : product.intendedFit === "oversized" ? 4.0 : 2.0;

    let badge: FitBadge = "just_right";
    if (waistEaseCm < -2.0 + stretchBuf) badge = "too_tight";
    else if (waistEaseCm < 0.0 + stretchBuf) badge = "fitted_snug";
    else if (waistEaseCm <= 4.5 + Math.max(0, stretchBuf)) badge = "just_right";
    else badge = "relaxed_loose";

    const fitScore = Math.round(
      clamp(
        99 - Math.abs(waistEaseCm - targetWaistEase) * 4.2 - Math.max(0, Math.abs(inseamEaseCm) - 3) * 2.0,
        35,
        99
      )
    );

    const legSpanNorm = Math.max(0.92 - body.hipYNorm, 0.32);
    const hemLineYNorm = Number(
      clamp(body.hipYNorm + (inseamCm / Math.max(body.inseamLengthCm, 58)) * legSpanNorm, 0.62, 0.96).toFixed(4)
    );
    const hemPlacementLabel =
      inseamEaseCm < -3.5
        ? "Cropped above ankle"
        : inseamEaseCm <= 2.5
        ? "Clean ankle break"
        : "Relaxed stack at shoe";

    const waistStatus = badge;
    const hipStatus: FitBadge =
      waistEaseCm < -1.5 ? "too_tight" : waistEaseCm <= 8.0 ? "just_right" : "relaxed_loose";
    const inseamStatus: FitBadge =
      Math.abs(inseamEaseCm) <= 3.5 ? "just_right" : inseamEaseCm < 0 ? "fitted_snug" : "relaxed_loose";

    const zoneBreakdown: ZoneEaseDetail[] = [
      {
        zone: "waist",
        easeCm: waistEaseCm,
        status: waistStatus,
        summary:
          waistEaseCm < 0
            ? `Snug waist (${waistEaseCm.toFixed(1)} cm)`
            : `Comfy waist (+${waistEaseCm.toFixed(1)} cm room)`,
      },
      {
        zone: "hips",
        easeCm: waistEaseCm,
        status: hipStatus,
        summary: `${Math.round(spec.chestCm)} cm seat / hip room`,
      },
      {
        zone: "inseam",
        easeCm: inseamEaseCm,
        status: inseamStatus,
        summary: `${inseamCm} cm inseam (${hemPlacementLabel})`,
      },
    ];

    return {
      size,
      inStock: spec.inStock,
      badge,
      badgeLabel: badgeToLabel(badge),
      fitScore,
      shoulderEaseCm: waistEaseCm,
      chestEaseCm: waistEaseCm,
      lengthCm: spec.lengthCm,
      hemLineYNorm,
      hemPlacementLabel,
      zoneBreakdown,
    };
  }

  const garmentChestCm = normalizeChestCircumference(spec.chestCm);
  const chestEaseCm = Number((garmentChestCm - body.chestCircumferenceCm).toFixed(1));
  const shoulderEaseCm = Number((spec.shoulderCm - body.shoulderWidthCm).toFixed(1));

  const targetEase = getTargetEaseForCategoryAndCut(product.category, product.intendedFit);
  const targetShoulderEase = getTargetShoulderEase(product.category, product.intendedFit);
  const targetLengthCm = getTargetTopLengthCm(product.category, body);
  const badge = classifyBadge(chestEaseCm, shoulderEaseCm, product.fabricFeel.stretch, targetEase);
  const chestPenalty = Math.abs(chestEaseCm - targetEase) * 2.8;
  const shoulderPenalty =
    shoulderEaseCm < -1.5
      ? Math.abs(shoulderEaseCm) * 5.5
      : Math.abs(shoulderEaseCm - targetShoulderEase) * 2.0;
  // Penalize garments that run noticeably short for the shopper's height/torso (prevents pushing 176+ cm lean frames into short Size S)
  const lengthDeltaCm = targetLengthCm !== null ? spec.lengthCm - targetLengthCm : 0;
  const lengthPenalty =
    targetLengthCm !== null
      ? lengthDeltaCm < -1.5
        ? Math.abs(lengthDeltaCm) * 2.8
        : Math.max(0, lengthDeltaCm - 3.5) * 0.9
      : 0;
  const fitScore = Math.round(clamp(99 - chestPenalty - shoulderPenalty - lengthPenalty, 35, 99));

  const torsoNormSpan = Math.max(body.hipYNorm - body.shoulderYNorm, 0.14);
  const lengthRatio = spec.lengthCm / Math.max(body.torsoLengthCm, 38);
  const hemLineYNorm = Number(clamp(body.shoulderYNorm + lengthRatio * torsoNormSpan, 0.25, 0.96).toFixed(4));
  const hemPlacementLabel = describeHemPlacement(hemLineYNorm, body.hipYNorm, body.shoulderYNorm);

  const idealShoulderMax = targetShoulderEase + 3.0;
  const shoulderStatus: FitBadge =
    shoulderEaseCm < -1.5
      ? "too_tight"
      : shoulderEaseCm < Math.max(0.5, targetShoulderEase - 2.0)
      ? "fitted_snug"
      : shoulderEaseCm <= idealShoulderMax
      ? "just_right"
      : "relaxed_loose";
  const chestStatus = badge;
  const lengthStatus: FitBadge = hemLineYNorm < body.hipYNorm - 0.08 ? "fitted_snug" : "just_right";

  const zoneBreakdown: ZoneEaseDetail[] = [
    {
      zone: "shoulders",
      easeCm: shoulderEaseCm,
      status: shoulderStatus,
      summary:
        shoulderEaseCm < -1.5
          ? `Narrow by ${Math.abs(shoulderEaseCm).toFixed(1)} cm`
          : shoulderEaseCm <= idealShoulderMax
          ? `Ideal (+${shoulderEaseCm.toFixed(1)} cm)`
          : `Relaxed drop (+${shoulderEaseCm.toFixed(1)} cm)`,
    },
    {
      zone: "chest",
      easeCm: chestEaseCm,
      status: chestStatus,
      summary:
        chestEaseCm < 2
          ? `Tight (${chestEaseCm >= 0 ? "+" : ""}${chestEaseCm.toFixed(1)} cm)`
          : `Comfy (+${chestEaseCm.toFixed(1)} cm room)`,
    },
    {
      zone: "length",
      easeCm: Number((spec.lengthCm - body.torsoLengthCm).toFixed(1)),
      status: lengthStatus,
      summary: `${spec.lengthCm} cm (${hemPlacementLabel})`,
    },
  ];

  return {
    size,
    inStock: spec.inStock,
    badge,
    badgeLabel: badgeToLabel(badge),
    fitScore,
    shoulderEaseCm,
    chestEaseCm,
    lengthCm: spec.lengthCm,
    hemLineYNorm,
    hemPlacementLabel,
    zoneBreakdown,
  };
}

function shiftSize(size: SizeCode, delta: -1 | 0 | 1): SizeCode {
  const idx = SIZE_ORDER.indexOf(size);
  const nextIdx = clamp(idx + delta, 0, SIZE_ORDER.length - 1);
  return SIZE_ORDER[nextIdx];
}

function findClosestInStockAlternative(
  evaluations: Record<SizeCode, SizeFitEvaluation>,
  recommendedSize: SizeCode,
  fitPreference: FitPreference
): SizeCode | null {
  const recIdx = SIZE_ORDER.indexOf(recommendedSize);
  const inStock = SIZE_ORDER.filter((s) => evaluations[s].inStock);
  if (inStock.length === 0) return null;

  // Prefer in-stock sizes that don't pinch shoulders (< 0 cm ease) or feel too tight.
  const comfortable = inStock.filter(
    (s) => evaluations[s].badge !== "too_tight" && evaluations[s].shoulderEaseCm >= 0
  );
  const nonTight = inStock.filter((s) => evaluations[s].badge !== "too_tight");
  const pool = comfortable.length > 0 ? comfortable : nonTight.length > 0 ? nonTight : inStock;

  return pool
    .slice()
    .sort((a, b) => {
      const idxA = SIZE_ORDER.indexOf(a);
      const idxB = SIZE_ORDER.indexOf(b);
      const distA = Math.abs(idxA - recIdx);
      const distB = Math.abs(idxB - recIdx);
      if (distA !== distB) return distA - distB;
      // Tie-break same distance: prefer sizing up (safer ease) unless user specifically wants Slim.
      return fitPreference === "slim" ? idxA - idxB : idxB - idxA;
    })[0];
}

/**
 * Evaluates all sizes (S/M/L/XL) in 0ms for 0 Clothsy credits.
 * Enforces:
 * 1) Fit Preference x Built-In Cut rules (never double-bumping already-oversized items),
 * 2) Shoulder/chest safety guard before downsizing for Slim preference,
 * 3) Model vs. You height translation,
 * 4) Out-of-Stock Pre-Check before calling Clothsy AI.
 */
export function evaluateProductFit(params: {
  body: BodyMeasurementsCm;
  product: ProductItem;
  fitPreference: FitPreference;
  sizingSource?: SizingSource;
}): FitReport {
  const { body, product, fitPreference } = params;
  const sizingSource: SizingSource = params.sizingSource ?? "store_catalog";

  const evaluations: Record<SizeCode, SizeFitEvaluation> = {
    S: evaluateSingleSize("S", body, product),
    M: evaluateSingleSize("M", body, product),
    L: evaluateSingleSize("L", body, product),
    XL: evaluateSingleSize("XL", body, product),
  };

  // True base size: highest fitScore, tie-breaking clamped scores by closest chest/waist ease to target.
  const targetEaseForTieBreak = getTargetEaseForCategoryAndCut(product.category, product.intendedFit);
  const trueBaseSize = SIZE_ORDER.slice().sort((a, b) => {
    const scoreDiff = evaluations[b].fitScore - evaluations[a].fitScore;
    if (scoreDiff !== 0) return scoreDiff;
    return (
      Math.abs(evaluations[a].chestEaseCm - targetEaseForTieBreak) -
      Math.abs(evaluations[b].chestEaseCm - targetEaseForTieBreak)
    );
  })[0];

  let recommendedSize: SizeCode = trueBaseSize;
  let adjustmentNote = `True Size ${trueBaseSize} gives the intended ${product.intendedFit} drape.`;

  const cut = product.intendedFit;

  if (cut === "oversized") {
    if (fitPreference === "relaxed") {
      // STRICT RULE: Never double-bump already-oversized clothes!
      recommendedSize = trueBaseSize;
      adjustmentNote = `Already cut oversized — your normal Size ${trueBaseSize} already gives the relaxed drape you want without bumping up.`;
    } else if (fitPreference === "slim") {
      const candidate = shiftSize(trueBaseSize, -1);
      const candEval = evaluations[candidate];
      if (candidate !== trueBaseSize && candEval.badge !== "too_tight") {
        recommendedSize = candidate;
        adjustmentNote = `Sized down to ${candidate} for a trimmer silhouette since this garment is cut boxy/oversized.`;
      } else {
        recommendedSize = trueBaseSize;
        adjustmentNote = `Kept ${trueBaseSize} — sizing down would narrow your shoulders too much, though this style remains boxy by design.`;
      }
    } else {
      recommendedSize = trueBaseSize;
      adjustmentNote = `Size ${trueBaseSize} keeps the designer boxy silhouette (tap ${shiftSize(trueBaseSize, -1)} if you prefer a neater waist).`;
    }
  } else if (cut === "slim") {
    if (fitPreference === "slim") {
      recommendedSize = trueBaseSize;
      adjustmentNote = `Already cut slim — keeping your true Size ${trueBaseSize} without shrinking further.`;
    } else {
      const candidate = shiftSize(trueBaseSize, 1);
      recommendedSize = candidate;
      adjustmentNote =
        candidate !== trueBaseSize
          ? `Sized up to ${candidate} because this piece has tailored slim proportions and you prefer ${fitPreference} comfort.`
          : `Size ${trueBaseSize} is the roomiest option in this tailored cut.`;
    }
  } else {
    // Standard Regular Cut
    if (fitPreference === "slim") {
      const candidate = shiftSize(trueBaseSize, -1);
      const candEval = evaluations[candidate];
      if (candidate !== trueBaseSize && candEval.badge !== "too_tight" && candEval.shoulderEaseCm >= -1.0) {
        recommendedSize = candidate;
        adjustmentNote = `Sized down to ${candidate} for a closer slim fit while keeping safe shoulder width.`;
      } else {
        recommendedSize = trueBaseSize;
        adjustmentNote = `Kept Size ${trueBaseSize} — sizing down to ${candidate} would pull tight across your shoulders or chest.`;
      }
    } else if (fitPreference === "relaxed") {
      const candidate = shiftSize(trueBaseSize, 1);
      recommendedSize = candidate;
      adjustmentNote =
        candidate !== trueBaseSize
          ? `Bumped up +1 to Size ${candidate} for your Relaxed fit preference (+${evaluations[candidate].chestEaseCm.toFixed(0)} cm room).`
          : `Size ${trueBaseSize} already gives maximum relaxed room.`;
    }
  }

  const chosenEval = evaluations[recommendedSize];
  const roomLabel = isLowerBodyCategory(product.category) ? "waist room" : "chest room";
  let modelVsYouText = `On your ${Math.round(body.heightCm)} cm frame, Size ${recommendedSize} (${chosenEval.hemPlacementLabel.toLowerCase()}, ${chosenEval.lengthCm} cm long) gives +${Math.max(0, chosenEval.chestEaseCm).toFixed(0)} cm ${roomLabel}.`;

  if (product.modelReference) {
    const modelHeightDiffCm = Number((product.modelReference.modelHeightCm - body.heightCm).toFixed(0));
    const hemDeltaNote =
      Math.abs(modelHeightDiffCm) <= 2
        ? "almost the exact same height as the store model"
        : modelHeightDiffCm > 0
        ? `${Math.round(modelHeightDiffCm * 0.35)} cm lower than on the ${product.modelReference.modelHeightCm} cm model`
        : `${Math.round(Math.abs(modelHeightDiffCm) * 0.35)} cm higher than on the ${product.modelReference.modelHeightCm} cm model`;
    modelVsYouText = `On your ${Math.round(body.heightCm)} cm frame, Size ${recommendedSize} (${chosenEval.hemPlacementLabel.toLowerCase()}) lands ${hemDeltaNote}, with +${Math.max(0, chosenEval.chestEaseCm).toFixed(0)} cm ${roomLabel}.`;
  }

  // Out-of-Stock Pre-Check
  const isRecommendedInStock = evaluations[recommendedSize].inStock;
  const closestInStockSize = isRecommendedInStock
    ? recommendedSize
    : findClosestInStockAlternative(evaluations, recommendedSize, fitPreference);

  const stockPreCheck: StockPreCheckResult = isRecommendedInStock
    ? {
        requestedOrRecommendedSize: recommendedSize,
        isRecommendedInStock: true,
        creditSaved: false,
        headline: `Size ${recommendedSize} is in stock and ready to try on.`,
        closestInStockSize: recommendedSize,
        closestInStockNote: null,
        similarInStockProductIds: [],
      }
    : {
        requestedOrRecommendedSize: recommendedSize,
        isRecommendedInStock: false,
        creditSaved: true,
        headline: `Your best fit (Size ${recommendedSize}) is currently out of stock — we didn’t spend a try-on credit yet.`,
        closestInStockSize,
        closestInStockNote: closestInStockSize
          ? `Closest in-stock Size ${closestInStockSize} will feel ${evaluations[closestInStockSize].badgeLabel} (+${evaluations[closestInStockSize].chestEaseCm.toFixed(0)} cm room).`
          : "All sizes are currently sold out for this item.",
        similarInStockProductIds: findSimilarInStockProducts(product, recommendedSize).map((p) => p.id),
      };

  const sizingDisclaimer =
    sizingSource === "store_catalog"
      ? "Matched using this item’s exact store centimeter chart."
      : sizingSource === "exact_custom_cm"
      ? "Exact Match using the custom brand chest & length cm you entered."
      : "Estimated using US/EU Standard Retail Sizing (custom JPGs don’t carry brand size tags).";

  return {
    productId: product.id,
    sizingSource,
    sizingDisclaimer,
    fitPreference,
    intendedFit: product.intendedFit,
    trueBaseSize,
    recommendedSize,
    adjustmentNote,
    modelVsYouText,
    stockPreCheck,
    evaluations,
  };
}

/** Formats a descriptive <=120 char hint for Clothsy AI (directly boosts garment region & color accuracy). */
export function buildClothsyPromptTitle(
  product: ProductItem,
  fitPreference: FitPreference,
  chosenSize: SizeCode,
  isLayeredOuterwear?: boolean,
  colorVariant?: string
): string {
  const fitWord = fitPreference === "relaxed" && product.intendedFit !== "oversized" ? "Relaxed " : "";
  const colorWord =
    colorVariant &&
    colorVariant.trim() &&
    colorVariant.trim().toLowerCase() !== "default" &&
    !product.clothsyTitle.toLowerCase().includes(colorVariant.trim().toLowerCase())
      ? `${colorVariant.trim()} `
      : "";
  let layerPrefix = "";
  if (isLayeredOuterwear) {
    layerPrefix = "Layer open outerwear over inner top: ";
  } else if (isLowerBodyCategory(product.category)) {
    layerPrefix = "Replace jeans/pants only: ";
  } else if (product.category === "jacket" || product.category === "coat") {
    layerPrefix = "Replace outer jacket/coat only: ";
  } else {
    layerPrefix = "Replace upper shirt/top only: ";
  }
  const raw = `${layerPrefix}${fitWord}${colorWord}${product.clothsyTitle} (Size ${chosenSize})`;
  return raw.slice(0, 120);
}
