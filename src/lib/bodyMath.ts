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
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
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
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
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
  const lowerBodyVisible =
    isVisible(getLm(input.landmarks, LM.LEFT_KNEE), 0.4) ||
    isVisible(getLm(input.landmarks, LM.RIGHT_KNEE), 0.4) ||
    isVisible(la, 0.35) ||
    isVisible(ra, 0.35);

  // Hard Selfie Blocker: catches close-up face/chest selfies before Clothsy spends 1 credit,
  // while still allowing valid full-body photos taken from further back in a room.
  if (
    !shouldersVisible ||
    !hipsVisible ||
    !hipsInsideFrame ||
    headToShoulderY > 0.34 ||
    (!lowerBodyVisible && torsoSpanY < 0.14) ||
    torsoSpanY < 0.06
  ) {
    return {
      allowed: false,
      code: "SELFIE_BLOCKED",
      message:
        torsoSpanY < 0.06
          ? "You appear very far from the camera. Step a little closer while keeping your full head-to-toe body in frame."
          : "Looks like a close-up selfie! Please upload a standing front photo showing at least head-to-hips (or full body) so we can drape the outfit and measure your real fit.",
      warnings,
      framingMode: "incomplete",
      shoulderTiltDeg: 0,
      cameraPitchDeg: 0,
      autoCropRect: null,
      whiteBalanceGains: null,
    };
  }

  const aspectRatio =
    input.imageWidth > 0 && input.imageHeight > 0
      ? input.imageWidth / input.imageHeight
      : 1;
  const shoulderDx = Math.abs(ls!.x - rs!.x) * aspectRatio;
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

  // Pose-proportional Head-to-Toe Smart Framing: keeps full image intact when person fills frame,
  // and only zooms in cleanly around crown-to-toes when photographed from far away.
  const visiblePoints = input.landmarks.filter((pt) => isVisible(pt, 0.32));
  const xs = visiblePoints.map((p) => p.x);
  const minBodyX = xs.length > 0 ? Math.min(...xs) : 0.25;
  const maxBodyX = xs.length > 0 ? Math.max(...xs) : 0.75;

  const headIndices = [LM.NOSE, LM.LEFT_EYE, LM.RIGHT_EYE, LM.LEFT_EAR, LM.RIGHT_EAR];
  const visibleHeadYs = headIndices
    .map((idx) => getLm(input.landmarks, idx))
    .filter((pt): pt is PoseLandmark => isVisible(pt, 0.35))
    .map((pt) => pt.y);
  const highestHeadY =
    visibleHeadYs.length > 0 ? Math.min(...visibleHeadYs) : Math.max(0, shoulderMidY - torsoSpanY * 0.42);
  const headRefSpan = Math.max(
    Math.abs(shoulderMidY - (nose?.y ?? shoulderMidY - torsoSpanY * 0.42)),
    torsoSpanY * 0.36
  );
  const estimatedCrownY = clamp(highestHeadY - headRefSpan * 0.95, 0, 1);

  const footIndices = [LM.LEFT_HEEL, LM.RIGHT_HEEL, LM.LEFT_FOOT_INDEX, LM.RIGHT_FOOT_INDEX];
  const visibleFootYs = footIndices
    .map((idx) => getLm(input.landmarks, idx))
    .filter((pt): pt is PoseLandmark => isVisible(pt, 0.28))
    .map((pt) => pt.y);
  const visibleAnkleYs = [la, ra]
    .filter((pt): pt is PoseLandmark => isVisible(pt, 0.35))
    .map((pt) => pt.y);

  let estimatedSoleY = 1;
  if (visibleFootYs.length > 0) {
    estimatedSoleY = clamp(Math.max(...visibleFootYs) + torsoSpanY * 0.22, 0, 1);
  } else if (visibleAnkleYs.length > 0) {
    estimatedSoleY = clamp(Math.max(...visibleAnkleYs) + torsoSpanY * 0.38, 0, 1);
  }

  const personSpanY = Math.max(0.15, estimatedSoleY - estimatedCrownY);
  const personSpanX = Math.max(0.08, maxBodyX - minBodyX);

  let autoCropRect: CropRectNormalized | null = null;
  if (personSpanY < 0.68 || personSpanX < 0.28) {
    const padTop = personSpanY * 0.08;
    const padBottom = personSpanY * 0.08;
    const padSide = Math.max(personSpanX * 0.42, personSpanY * 0.18);

    const top = clamp(estimatedCrownY - padTop, 0, 1);
    const bottom = clamp(estimatedSoleY + padBottom, 0, 1);
    const left = clamp(minBodyX - padSide, 0, 1);
    const right = clamp(maxBodyX + padSide, 0, 1);

    autoCropRect = {
      x: Number(left.toFixed(3)),
      y: Number(top.toFixed(3)),
      width: Number(clamp(right - left, 0.25, 1 - left).toFixed(3)),
      height: Number(clamp(bottom - top, 0.35, 1 - top).toFixed(3)),
    };
  }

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
 * Remaps normalized 0..1 MediaPipe pose landmarks from original image space
 * into cropped image coordinates when autoCropRect was applied.
 */
export function remapLandmarksToCrop(
  landmarks: PoseLandmark[],
  crop: CropRectNormalized | null
): PoseLandmark[] {
  if (!crop || crop.width <= 0 || crop.height <= 0) {
    return landmarks;
  }
  return landmarks.map((lm) => ({
    ...lm,
    x: (lm.x - crop.x) / crop.width,
    y: (lm.y - crop.y) / crop.height,
  }));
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
  const torsoSpanNorm = Math.max(hipYNorm - shoulderYNorm, 0.06);

  const cameraPitchDeg = computeCameraPitchDeg(input.worldLandmarks);
  const pitchCorrection = 1 / Math.cos((cameraPitchDeg * Math.PI) / 180);
  const aspectRatio =
    input.imageWidth && input.imageHeight && input.imageHeight > 0
      ? input.imageWidth / input.imageHeight
      : 1;
  const distPhysical = (a: PoseLandmark, b: PoseLandmark) =>
    Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y);

  const footPts = [LM.LEFT_HEEL, LM.RIGHT_HEEL, LM.LEFT_FOOT_INDEX, LM.RIGHT_FOOT_INDEX]
    .map((idx) => getLm(input.landmarks, idx))
    .filter((pt): pt is PoseLandmark => isVisible(pt, 0.3) && pt.y > hipYNorm + 0.05);

  let cmPerNormY: number;
  if (footPts.length > 0 || isVisible(la, 0.45) || isVisible(ra, 0.45)) {
    const soleYNorm =
      footPts.length > 0
        ? Math.max(...footPts.map((p) => p.y)) + torsoSpanNorm * 0.06
        : Math.max(la?.y ?? 0, ra?.y ?? 0) + torsoSpanNorm * 0.2;
    const crownYNorm = clamp(
      nose.y - 0.72 * Math.max(Math.abs(shoulderYNorm - nose.y), torsoSpanNorm * 0.34),
      0,
      Math.max(0, shoulderYNorm - torsoSpanNorm * 0.15)
    );
    const bodySpanNorm = Math.max(soleYNorm - crownYNorm, torsoSpanNorm * 2.2);
    cmPerNormY = (heightCm / bodySpanNorm) * pitchCorrection;
  } else {
    // Head-to-hips standing photo fallback using standard human torso-to-stature ratio (0.30).
    const estimatedTorsoCm = heightCm * 0.30;
    cmPerNormY = (estimatedTorsoCm / torsoSpanNorm) * pitchCorrection;
  }

  const shoulderWidthNorm = distPhysical(ls, rs);
  const torsoLengthCm = clamp(torsoSpanNorm * cmPerNormY, 38, 72);

  // Estimate body yaw rotation (when shopper stands slightly angled 10°-30° to camera)
  // from 3D worldLandmarks Z-depth difference so projected 2D horizontal widths aren't foreshortened.
  let yawCompensation = 1;
  let worldShoulderCm: number | null = null;
  if (input.worldLandmarks && input.worldLandmarks.length >= 25) {
    const wls = input.worldLandmarks[LM.LEFT_SHOULDER];
    const wrs = input.worldLandmarks[LM.RIGHT_SHOULDER];
    const wlh = input.worldLandmarks[LM.LEFT_HIP];
    const wrh = input.worldLandmarks[LM.RIGHT_HIP];
    if (
      wls &&
      wrs &&
      wlh &&
      wrh &&
      wls.z !== undefined &&
      wrs.z !== undefined &&
      wlh.z !== undefined &&
      wrh.z !== undefined
    ) {
      const dx3 = Math.abs(wls.x - wrs.x);
      const dz3 = Math.abs(wls.z - wrs.z);
      if (dx3 > 0.1) {
        const yawRad = Math.min((32 * Math.PI) / 180, Math.atan2(dz3, dx3));
        yawCompensation = 1 / Math.max(0.84, Math.cos(yawRad));
      }

      const shoulder3D = Math.hypot(wls.x - wrs.x, wls.y - wrs.y, wls.z - wrs.z);
      const smx = (wls.x + wrs.x) / 2;
      const smy = (wls.y + wrs.y) / 2;
      const smz = (wls.z + wrs.z) / 2;
      const hmx = (wlh.x + wrh.x) / 2;
      const hmy = (wlh.y + wrh.y) / 2;
      const hmz = (wlh.z + wrh.z) / 2;
      const torso3D = Math.hypot(smx - hmx, smy - hmy, smz - hmz);
      if (torso3D > 0.25 && shoulder3D > 0.2 && shoulder3D < 0.7) {
        worldShoulderCm = clamp((shoulder3D / torso3D) * torsoLengthCm * 1.15, 35, 62);
      }
    }
  }

  // MediaPipe landmarks 11/12 sit inside the humeral joint (~0.87 of garment shoulder seam width -> *1.15)
  const raw2DShoulderCm = clamp(shoulderWidthNorm * cmPerNormY * 1.15 * yawCompensation, 35, 62);
  const statureRefShoulderCm = clamp(heightCm * 0.252, 37, 54);
  let shoulderWidthCm =
    worldShoulderCm !== null
      ? clamp(raw2DShoulderCm * 0.65 + worldShoulderCm * 0.35, 35, 62)
      : raw2DShoulderCm;
  // Guard against extreme perspective shrinkage on slightly turned poses when worldLandmarks are absent
  shoulderWidthCm = clamp(Math.max(shoulderWidthCm, statureRefShoulderCm * 0.88), 35, 62);

  const leftArmNorm =
    isVisible(le, 0.4) && isVisible(lw, 0.4)
      ? distPhysical(ls, le) + distPhysical(le, lw)
      : torsoSpanNorm * 1.05;
  const rightArmNorm =
    isVisible(re, 0.4) && isVisible(rw, 0.4)
      ? distPhysical(rs, re) + distPhysical(re, rw)
      : torsoSpanNorm * 1.05;
  const armLengthCm = clamp(((leftArmNorm + rightArmNorm) / 2) * cmPerNormY, 48, 78);

  const inseamLengthCm =
    isVisible(la, 0.45) || isVisible(ra, 0.45)
      ? clamp((Math.max(la?.y ?? 0, ra?.y ?? 0) - hipYNorm) * cmPerNormY, 58, 102)
      : Number((heightCm * 0.46).toFixed(1));

  // Chest & waist silhouette width: fuse MediaPipe SelfieMulticlass mask width (algebraically
  // invariant to photo width since maskFrac * (W/H) * (H * heightCm / bodyPx) = heightCm * maskPx / bodyPx)
  // with skeletal anthropometry + yaw compensation.
  const skeletalChestFrontCm = clamp(shoulderWidthCm * 0.81, 26, 49);
  const rawMaskChestCm =
    input.chestMaskWidthFrac && input.chestMaskWidthFrac > 0
      ? input.chestMaskWidthFrac * aspectRatio * cmPerNormY * yawCompensation
      : null;
  const chestFrontWidthCm =
    rawMaskChestCm !== null
      ? clamp(
          clamp(rawMaskChestCm, skeletalChestFrontCm * 0.84, skeletalChestFrontCm * 1.24) * 0.65 +
            skeletalChestFrontCm * 0.35,
          26,
          50
        )
      : skeletalChestFrontCm;

  // MediaPipe hip joints (23/24) measure interior hip sockets (~0.62 of outer hip width), so scale by 1.62
  const hipWidthCm = clamp(distPhysical(lh, rh) * cmPerNormY * 1.62 * yawCompensation, 28, 50);
  const skeletalWaistFrontCm = clamp(chestFrontWidthCm * 0.86 + (hipWidthCm - 34) * 0.18, 23, 45);
  const rawMaskWaistCm =
    input.waistMaskWidthFrac && input.waistMaskWidthFrac > 0
      ? input.waistMaskWidthFrac * aspectRatio * cmPerNormY * yawCompensation
      : null;
  const waistFrontWidthCm =
    rawMaskWaistCm !== null
      ? clamp(
          clamp(rawMaskWaistCm, skeletalWaistFrontCm * 0.82, skeletalWaistFrontCm * 1.26) * 0.65 +
            skeletalWaistFrontCm * 0.35,
          22,
          47
        )
      : skeletalWaistFrontCm;

  const usedDepthEstimate = Boolean(
    input.depthRatios?.chestDepthRatio !== undefined || input.depthRatios?.waistDepthRatio !== undefined
  );
  const chestDepthRatio = input.depthRatios?.chestDepthRatio ?? 0.71;
  const waistDepthRatio = input.depthRatios?.waistDepthRatio ?? 0.69;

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

/**
 * Proportionally rescales previously extracted body measurements when the shopper
 * adjusts their height slider, preserving exact pose/depth proportions.
 */
export function rescaleBodyMeasurements(
  body: BodyMeasurementsCm,
  nextHeightCm: number
): BodyMeasurementsCm {
  const clampedHeight = clamp(nextHeightCm, 130, 215);
  const ratio = clampedHeight / Math.max(body.heightCm, 120);
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 0.001) {
    return { ...body, heightCm: Number(clampedHeight.toFixed(1)) };
  }
  return {
    ...body,
    heightCm: Number(clampedHeight.toFixed(1)),
    cmPerNormY: Number((body.cmPerNormY * ratio).toFixed(2)),
    shoulderWidthCm: Number(clamp(body.shoulderWidthCm * ratio, 34, 62).toFixed(1)),
    chestCircumferenceCm: Number(clamp(body.chestCircumferenceCm * ratio, 72, 138).toFixed(1)),
    waistCircumferenceCm: Number(clamp(body.waistCircumferenceCm * ratio, 58, 130).toFixed(1)),
    torsoLengthCm: Number(clamp(body.torsoLengthCm * ratio, 38, 72).toFixed(1)),
    armLengthCm: Number(clamp(body.armLengthCm * ratio, 48, 78).toFixed(1)),
    inseamLengthCm: Number(clamp(body.inseamLengthCm * ratio, 58, 102).toFixed(1)),
  };
}
