import {
  BodyMeasurementsCm,
  BodyMeasurementsInput,
  CropRectNormalized,
  PhotoValidationInput,
  PhotoValidationResult,
  PoseLandmark,
} from "@/types/truefit";

const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MIN_VISIBILITY = 0.55;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getLm(landmarks: PoseLandmark[], index: number): PoseLandmark | null {
  const lm = landmarks[index];
  if (!lm || !Number.isFinite(lm.x) || !Number.isFinite(lm.y)) {
    return null;
  }
  return lm;
}

function isVisible(lm: PoseLandmark | null, threshold = MIN_VISIBILITY): lm is PoseLandmark {
  if (!lm) return false;
  const vis = lm.visibility ?? 1;
  return vis >= threshold && lm.x >= -0.05 && lm.x <= 1.05 && lm.y >= -0.05 && lm.y <= 1.05;
}

function dist2D(a: PoseLandmark, b: PoseLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Estimates camera pitch angle (degrees, clamped to 25 deg) from 3D worldLandmarks
 * so slightly tilted phone selfies still preserve accurate torso proportions.
 */
export function computeCameraPitchDeg(worldLandmarks?: PoseLandmark[]): number {
  if (!worldLandmarks || worldLandmarks.length < 25) {
    return 0;
  }
  const ls = worldLandmarks[LM.LEFT_SHOULDER];
  const rs = worldLandmarks[LM.RIGHT_SHOULDER];
  const lh = worldLandmarks[LM.LEFT_HIP];
  const rh = worldLandmarks[LM.RIGHT_HIP];

  if (!ls || !rs || !lh || !rh) return 0;
  if (ls.z === undefined || rs.z === undefined || lh.z === undefined || rh.z === undefined) {
    return 0;
  }

  const shoulderMidY = (ls.y + rs.y) / 2;
  const hipMidY = (lh.y + rh.y) / 2;
  const shoulderMidZ = (ls.z + rs.z) / 2;
  const hipMidZ = (lh.z + rh.z) / 2;

  const dy = Math.abs(hipMidY - shoulderMidY);
  const dz = Math.abs(hipMidZ - shoulderMidZ);
  if (dy < 0.05) return 0;

  const rawDeg = (Math.atan2(dz, dy) * 180) / Math.PI;
  return Number(clamp(rawDeg, 0, 25).toFixed(1));
}

/** Computes Ramanujan's ellipse perimeter in cm from front width (cm) and front-to-back depth ratio. */
function ellipseCircumferenceCm(widthCm: number, depthRatio: number): number {
  const a = Math.max(widthCm / 2, 4);
  const b = Math.max(a * clamp(depthRatio, 0.45, 0.92), 3);
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/**
 * 6-Point Photo & Close-Up Selfie Filter.
 * Runs in <50ms before touching Clothsy AI so close-up selfies spend 0 credits.
 */
export function validateStandingPhoto(input: PhotoValidationInput): PhotoValidationResult {
  const warnings: Array<{ code: PhotoValidationResult["code"]; message: string }> = [];

  if (input.fileSizeBytes && input.fileSizeBytes > MAX_UPLOAD_BYTES) {
    return {
      allowed: false,
      code: "FILE_TOO_LARGE",
      message: "Photo is over 4 MB. Please let the browser shrink it or pick a smaller JPEG/PNG.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  if (input.imageWidth < 360 || input.imageHeight < 520) {
    return {
      allowed: false,
      code: "LOW_RESOLUTION",
      message: "Photo resolution is too blurry for an accurate try-on. Please upload a sharper photo.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  if (input.poseCount === 0 || !input.landmarks || input.landmarks.length < 25) {
    return {
      allowed: false,
      code: "NO_PERSON_DETECTED",
      message: "We couldn’t detect a person standing in this photo. Please upload a clear standing front photo.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  if (input.poseCount > 1) {
    return {
      allowed: false,
      code: "MULTIPLE_PEOPLE_DETECTED",
      message: "Multiple people detected. Please upload a standing photo with only 1 adult in view.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  const nose = getLm(input.landmarks, LM.NOSE);
  const ls = getLm(input.landmarks, LM.LEFT_SHOULDER);
  const rs = getLm(input.landmarks, LM.RIGHT_SHOULDER);
  const lh = getLm(input.landmarks, LM.LEFT_HIP);
  const rh = getLm(input.landmarks, LM.RIGHT_HIP);
  const la = getLm(input.landmarks, LM.LEFT_ANKLE);
  const ra = getLm(input.landmarks, LM.RIGHT_ANKLE);

  const shouldersVisible = isVisible(ls) && isVisible(rs);
  const hipsVisible = isVisible(lh) && isVisible(rh);
  const shoulderMidY = ls && rs ? (ls.y + rs.y) / 2 : 0;
  const hipMidY = lh && rh ? (lh.y + rh.y) / 2 : 0;
  const torsoSpanY = hipMidY - shoulderMidY;
  const headToShoulderY = nose ? shoulderMidY - nose.y : 0.12;

  const hipsInsideFrame =
    lh !== null && rh !== null && lh.y >= 0.05 && lh.y <= 0.985 && rh.y >= 0.05 && rh.y <= 0.985;

  // Hard Selfie Blocker: catches close-up face/chest selfies before Clothsy spends 1 credit.
  if (
    !shouldersVisible ||
    !hipsVisible ||
    !hipsInsideFrame ||
    torsoSpanY < 0.16 ||
    headToShoulderY > 0.34
  ) {
    return {
      allowed: false,
      code: "SELFIE_BLOCKED",
      message:
        "Looks like a close-up selfie! Please upload a standing front photo showing at least head-to-hips (or full body) so we can drape the outfit and measure your real fit.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  const shoulderDx = Math.abs(ls!.x - rs!.x);
  const shoulderDy = Math.abs(ls!.y - rs!.y);
  const shoulderTiltDeg = Number(((Math.atan2(shoulderDy, Math.max(shoulderDx, 0.01)) * 180) / Math.PI).toFixed(1));
  const cameraPitchDeg = computeCameraPitchDeg(input.worldLandmarks);

  if (shoulderTiltDeg > 8) {
    warnings.push({
      code: "BODY_TILTED",
      message: "You look slightly tilted — standing straight with relaxed arms improves garment drape.",
    });
  }

  if (input.meanLuma !== undefined && (input.meanLuma < 50 || input.meanLuma > 228)) {
    warnings.push({
      code: "POOR_LIGHTING",
      message:
        input.meanLuma < 50
          ? "Photo looks dark — brighter front lighting makes fabric colors look more lifelike."
          : "Photo looks overexposed — softer room lighting keeps fabric details crisp.",
    });
  }

  if (input.upperClothingMaskWidthRatio !== undefined && input.upperClothingMaskWidthRatio > 1.55) {
    warnings.push({
      code: "BAGGY_CLOTHING_TIP",
      message:
        "Tip: You appear to be wearing a bulky coat or oversized top. A fitted tee gives sharper body measurements.",
    });
  }

  // Auto White-Balance correction vector for overly warm bedroom bulbs.
  let whiteBalanceGains: { r: number; g: number; b: number } | null = null;
  if (input.meanRgb && input.meanRgb.b > 10 && input.meanRgb.r / input.meanRgb.b > 1.22) {
    const avg = (input.meanRgb.r + input.meanRgb.g + input.meanRgb.b) / 3;
    whiteBalanceGains = {
      r: Number(clamp(avg / input.meanRgb.r, 0.8, 1.15).toFixed(3)),
      g: Number(clamp(avg / input.meanRgb.g, 0.85, 1.15).toFixed(3)),
      b: Number(clamp(avg / input.meanRgb.b, 0.85, 1.28).toFixed(3)),
    };
  }

  // Auto-Crop Bounding Box with 10% breathing margin around visible pose points.
  const visiblePoints = input.landmarks.filter((pt) => isVisible(pt, 0.45));
  const xs = visiblePoints.map((p) => p.x);
  const ys = visiblePoints.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.max(0, (nose ? Math.min(nose.y - 0.1, ...ys) : Math.min(...ys)));
  const maxY = Math.min(1, Math.max(...ys));

  const cropX = clamp(minX - 0.12, 0, 0.5);
  const cropY = clamp(minY - 0.05, 0, 0.5);
  const autoCropRect: CropRectNormalized = {
    x: Number(cropX.toFixed(3)),
    y: Number(cropY.toFixed(3)),
    width: Number(clamp(maxX + 0.12 - cropX, 0.35, 1 - cropX).toFixed(3)),
    height: Number(clamp(maxY + 0.05 - cropY, 0.45, 1 - cropY).toFixed(3)),
  };

  const fullBody = isVisible(la, 0.5) && isVisible(ra, 0.5);

  return {
    allowed: true,
    code: "OK",
    message: fullBody
      ? "Full-body standing photo looks great!"
      : "Standing upper-body photo looks great (head-to-hips detected).",
    warnings,
    framingMode: fullBody ? "full_body" : "head_to_hips",
    shoulderTiltDeg,
    cameraPitchDeg,
    autoCropRect,
    whiteBalanceGains,
  };
}

/**
 * Extracts real-world centimeter body measurements from 1 standing front photo + height slider.
 * Automatically compensates for camera pitch and optional Depth-Anything-V2-Small depth ratios.
 */
export function extractBodyMeasurements(input: BodyMeasurementsInput): BodyMeasurementsCm {
  const heightCm = clamp(input.heightCm, 130, 215);
  const nose = getLm(input.landmarks, LM.NOSE) ?? { x: 0.5, y: 0.14, visibility: 1 };
  const ls = getLm(input.landmarks, LM.LEFT_SHOULDER)!;
  const rs = getLm(input.landmarks, LM.RIGHT_SHOULDER)!;
  const lh = getLm(input.landmarks, LM.LEFT_HIP)!;
  const rh = getLm(input.landmarks, LM.RIGHT_HIP)!;
  const le = getLm(input.landmarks, LM.LEFT_ELBOW);
  const lw = getLm(input.landmarks, LM.LEFT_WRIST);
  const re = getLm(input.landmarks, LM.RIGHT_ELBOW);
  const rw = getLm(input.landmarks, LM.RIGHT_WRIST);
  const la = getLm(input.landmarks, LM.LEFT_ANKLE);
  const ra = getLm(input.landmarks, LM.RIGHT_ANKLE);

  const shoulderYNorm = (ls.y + rs.y) / 2;
  const hipYNorm = (lh.y + rh.y) / 2;
  const torsoSpanNorm = Math.max(hipYNorm - shoulderYNorm, 0.12);

  const cameraPitchDeg = computeCameraPitchDeg(input.worldLandmarks);
  const pitchCorrection = 1 / Math.cos((cameraPitchDeg * Math.PI) / 180);

  let cmPerNormY: number;
  if (isVisible(la, 0.5) || isVisible(ra, 0.5)) {
    const ankleYNorm = Math.max(la?.y ?? 0, ra?.y ?? 0);
    const headTopYNorm = clamp(nose.y - 0.55 * Math.abs(shoulderYNorm - nose.y), 0, shoulderYNorm - 0.04);
    const bodySpanNorm = Math.max(ankleYNorm - headTopYNorm, torsoSpanNorm * 2.2);
    cmPerNormY = (heightCm / bodySpanNorm) * pitchCorrection;
  } else {
    // Head-to-hips standing photo fallback using standard human torso-to-stature ratio (0.30).
    const estimatedTorsoCm = heightCm * 0.30;
    cmPerNormY = (estimatedTorsoCm / torsoSpanNorm) * pitchCorrection;
  }

  const shoulderWidthNorm = dist2D(ls, rs);
  const shoulderWidthCm = clamp(shoulderWidthNorm * cmPerNormY * 1.12, 34, 62);

  const torsoLengthCm = clamp(torsoSpanNorm * cmPerNormY, 38, 72);

  const leftArmNorm =
    isVisible(le, 0.4) && isVisible(lw, 0.4) ? dist2D(ls, le) + dist2D(le, lw) : torsoSpanNorm * 1.05;
  const rightArmNorm =
    isVisible(re, 0.4) && isVisible(rw, 0.4) ? dist2D(rs, re) + dist2D(re, rw) : torsoSpanNorm * 1.05;
  const armLengthCm = clamp(((leftArmNorm + rightArmNorm) / 2) * cmPerNormY, 48, 78);

  const inseamLengthCm =
    isVisible(la, 0.45) || isVisible(ra, 0.45)
      ? clamp((Math.max(la?.y ?? 0, ra?.y ?? 0) - hipYNorm) * cmPerNormY, 58, 102)
      : Number((heightCm * 0.46).toFixed(1));

  // Chest & waist silhouette width (use browser MediaPipe mask width when available, else shoulder/hip geometry).
  const chestFrontWidthCm = input.chestMaskWidthFrac
    ? clamp(input.chestMaskWidthFrac * cmPerNormY, 24, 52)
    : clamp(shoulderWidthCm * 0.78, 25, 48);

  const hipWidthCm = clamp(dist2D(lh, rh) * cmPerNormY * 1.25, 22, 48);
  const waistFrontWidthCm = input.waistMaskWidthFrac
    ? clamp(input.waistMaskWidthFrac * cmPerNormY, 20, 48)
    : clamp((chestFrontWidthCm + hipWidthCm) * 0.45, 21, 45);

  const usedDepthEstimate = Boolean(
    input.depthRatios?.chestDepthRatio !== undefined || input.depthRatios?.waistDepthRatio !== undefined
  );
  const chestDepthRatio = input.depthRatios?.chestDepthRatio ?? 0.71;
  const waistDepthRatio = input.depthRatios?.waistDepthRatio ?? 0.68;

  const chestCircumferenceCm = clamp(ellipseCircumferenceCm(chestFrontWidthCm, chestDepthRatio), 72, 138);
  const waistCircumferenceCm = clamp(ellipseCircumferenceCm(waistFrontWidthCm, waistDepthRatio), 58, 130);

  return {
    heightCm: Number(heightCm.toFixed(1)),
    cmPerNormY: Number(cmPerNormY.toFixed(2)),
    cameraPitchDeg,
    shoulderWidthCm: Number(shoulderWidthCm.toFixed(1)),
    chestCircumferenceCm: Number(chestCircumferenceCm.toFixed(1)),
    waistCircumferenceCm: Number(waistCircumferenceCm.toFixed(1)),
    torsoLengthCm: Number(torsoLengthCm.toFixed(1)),
    armLengthCm: Number(armLengthCm.toFixed(1)),
    inseamLengthCm: Number(inseamLengthCm.toFixed(1)),
    shoulderYNorm: Number(shoulderYNorm.toFixed(4)),
    hipYNorm: Number(hipYNorm.toFixed(4)),
    usedDepthEstimate,
  };
}
