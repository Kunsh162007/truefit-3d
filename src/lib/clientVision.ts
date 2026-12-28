import imageCompression from "browser-image-compression";
import {
  extractBodyMeasurements,
  remapLandmarksToCrop,
  validateStandingPhoto,
} from "@/lib/bodyMath";
import {
  BodyMeasurementsCm,
  CropRectNormalized,
  PhotoValidationResult,
  PoseLandmark,
} from "@/types/truefit";

export interface PreparedStandingPhoto {
  file: File;
  dataUrl: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  meanLuma: number;
  meanRgb: { r: number; g: number; b: number };
  validation: PhotoValidationResult;
  body: BodyMeasurementsCm | null;
  usedLiveMediaPipe: boolean;
  usedDepthAnything: boolean;
  preprocessingSummary: {
    cropped: boolean;
    backgroundRemoved: boolean;
    lightingEnhanced: boolean;
  };
}

const MEDIAPIPE_WASM_ROOT =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const SEGMENTER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float16/latest/selfie_multiclass_256x256.tflite";

type PoseLandmarkerInstance = Awaited<
  ReturnType<typeof import("@mediapipe/tasks-vision").PoseLandmarker.createFromOptions>
>;
type ImageSegmenterInstance = Awaited<
  ReturnType<typeof import("@mediapipe/tasks-vision").ImageSegmenter.createFromOptions>
>;

let poseLandmarkerPromise: Promise<PoseLandmarkerInstance> | null = null;
let imageSegmenterPromise: Promise<ImageSegmenterInstance> | null = null;
type DepthEstimatorCallable = (image: string) => Promise<{
  depth?: { data: Uint8Array | Uint8ClampedArray; width: number; height: number; channels?: number };
}>;
let depthEstimatorPromise: Promise<DepthEstimatorCallable> | null = null;

async function getSingletonPoseLandmarker(): Promise<PoseLandmarkerInstance> {
  if (!poseLandmarkerPromise) {
    poseLandmarkerPromise = (async () => {
      const vision = await import("@mediapipe/tasks-vision");
      const resolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      return vision.PoseLandmarker.createFromOptions(resolver, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "CPU" },
        runningMode: "IMAGE",
        numPoses: 2,
      });
    })();
  }
  return poseLandmarkerPromise;
}

async function getSingletonImageSegmenter(): Promise<ImageSegmenterInstance> {
  if (!imageSegmenterPromise) {
    imageSegmenterPromise = (async () => {
      const vision = await import("@mediapipe/tasks-vision");
      const resolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      return vision.ImageSegmenter.createFromOptions(resolver, {
        baseOptions: { modelAssetPath: SEGMENTER_MODEL_URL },
        runningMode: "IMAGE",
        outputCategoryMask: true,
      });
    })();
  }
  return imageSegmenterPromise;
}

async function getSingletonDepthEstimator(): Promise<DepthEstimatorCallable> {
  if (!depthEstimatorPromise) {
    depthEstimatorPromise = (async () => {
      const transformers = await import("@huggingface/transformers");
      transformers.env.allowLocalModels = false;
      const pipe = await transformers.pipeline(
        "depth-estimation",
        "onnx-community/depth-anything-v2-small",
        { dtype: "q8" }
      );
      return pipe as unknown as DepthEstimatorCallable;
    })();
  }
  return depthEstimatorPromise;
}

/**
 * Estimates torso front-to-back ellipsoid depth ratios using Depth-Anything-V2-Small
 * in the browser, bounded by a 4.5s timeout so uploads never hang.
 * Samples relative to torsoCenterX & shoulderSpanX so wide landscape photos stay 100% invariant.
 */
export async function estimateTorsoDepthRatios(
  imageDataUrl: string,
  shoulderYNorm: number,
  hipYNorm: number,
  torsoCenterXNorm = 0.5,
  shoulderSpanXNorm = 0.24
): Promise<{ chestDepthRatio: number; waistDepthRatio: number } | null> {
  if (typeof window === "undefined") return null;
  try {
    const estimatorPromise = (async () => {
      const estimator = await getSingletonDepthEstimator();
      const out = await estimator(imageDataUrl);
      const depthMap = out?.depth;
      if (!depthMap || !depthMap.data || depthMap.width < 16 || depthMap.height < 16) {
        return null;
      }

      const w = depthMap.width;
      const h = depthMap.height;
      const ch = depthMap.channels ?? 1;
      const clampY = (norm: number) => Math.max(0, Math.min(h - 1, Math.round(norm * h)));
      const clampX = (norm: number) => Math.max(0, Math.min(1, norm));

      const sampleDepth = (yNorm: number, xStartNorm: number, xEndNorm: number): number => {
        const y = clampY(yNorm);
        const xs = Math.max(0, Math.floor(clampX(xStartNorm) * w));
        const xe = Math.min(w - 1, Math.ceil(clampX(xEndNorm) * w));
        let sum = 0;
        let count = 0;
        for (let x = xs; x <= xe; x += 1) {
          sum += depthMap.data[(y * w + x) * ch] ?? 0;
          count += 1;
        }
        return count > 0 ? sum / count : 0;
      };

      const cx = clampX(torsoCenterXNorm);
      const span = Math.max(0.06, Math.min(0.6, shoulderSpanXNorm));
      const chestY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.3;
      const waistY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.72;

      const chestCenter = sampleDepth(chestY, cx - span * 0.22, cx + span * 0.22);
      const chestSides =
        (sampleDepth(chestY, cx - span * 0.52, cx - span * 0.3) +
          sampleDepth(chestY, cx + span * 0.3, cx + span * 0.52)) /
        2;
      const chestBg =
        (sampleDepth(chestY, cx - span * 1.65, cx - span * 1.15) +
          sampleDepth(chestY, cx + span * 1.15, cx + span * 1.65)) /
        2;

      const waistCenter = sampleDepth(waistY, cx - span * 0.2, cx + span * 0.2);
      const waistSides =
        (sampleDepth(waistY, cx - span * 0.48, cx - span * 0.26) +
          sampleDepth(waistY, cx + span * 0.26, cx + span * 0.48)) /
        2;
      const waistBg =
        (sampleDepth(waistY, cx - span * 1.65, cx - span * 1.15) +
          sampleDepth(waistY, cx + span * 1.15, cx + span * 1.65)) /
        2;

      const clampRatio = (val: number, min: number, max: number) =>
        Math.max(min, Math.min(max, Number(val.toFixed(3))));

      const chestProminence = Math.max(0, chestCenter - chestSides) / Math.max(chestCenter - chestBg, 18);
      const waistProminence = Math.max(0, waistCenter - waistSides) / Math.max(waistCenter - waistBg, 18);

      return {
        chestDepthRatio: clampRatio(0.67 + chestProminence * 0.14, 0.64, 0.81),
        waistDepthRatio: clampRatio(0.64 + waistProminence * 0.14, 0.61, 0.77),
      };
    })();

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 4_500)
    );
    return await Promise.race([estimatorPromise, timeoutPromise]);
  } catch {
    depthEstimatorPromise = null;
    return null;
  }
}

/** Pre-warms MediaPipe WASM pose detector silently when user hovers over "Try It On". */
export function prewarmVisionModels(): void {
  if (typeof window === "undefined") return;
  void getSingletonPoseLandmarker().catch(() => {
    poseLandmarkerPromise = null;
  });
}

function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = url;
  });
}

function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(blob);
  });
}

function sampleLightingStats(img: HTMLImageElement): {
  meanLuma: number;
  meanRgb: { r: number; g: number; b: number };
} {
  const canvas = document.createElement("canvas");
  const w = 96;
  const h = Math.max(64, Math.round((img.height / Math.max(img.width, 1)) * 96));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { meanLuma: 135, meanRgb: { r: 135, g: 135, b: 135 } };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const pxCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    rSum += data[i];
    gSum += data[i + 1];
    bSum += data[i + 2];
  }
  const r = rSum / pxCount;
  const g = gSum / pxCount;
  const b = bSum / pxCount;
  const meanLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return {
    meanLuma: Math.round(meanLuma),
    meanRgb: { r: Math.round(r), g: Math.round(g), b: Math.round(b) },
  };
}

function buildFallbackLandmarks(width: number, height: number): PoseLandmark[] {
  const aspect = height / Math.max(width, 1);
  // Keep wide landscape standing photos allowed in offline fallback; scale X span by width/height so
  // physical shoulder width stays invariant regardless of photo width.
  const isCloseSelfie = height < 520;
  const invAspect = Math.min(1, height / Math.max(width, 1));
  const halfShoulder = 0.11 * invAspect;
  const halfHip = 0.07 * invAspect;
  const arr: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));
  arr[0] = { x: 0.5, y: 0.13, z: -0.04, visibility: 0.99 };
  arr[11] = { x: 0.5 - halfShoulder, y: 0.26, z: 0, visibility: 0.98 };
  arr[12] = { x: 0.5 + halfShoulder, y: 0.26, z: 0, visibility: 0.98 };
  arr[13] = { x: 0.5 - halfShoulder * 1.25, y: 0.42, z: 0, visibility: 0.94 };
  arr[14] = { x: 0.5 + halfShoulder * 1.25, y: 0.42, z: 0, visibility: 0.94 };
  arr[15] = { x: 0.5 - halfShoulder * 1.35, y: 0.55, z: 0, visibility: 0.92 };
  arr[16] = { x: 0.5 + halfShoulder * 1.35, y: 0.55, z: 0, visibility: 0.92 };
  if (isCloseSelfie || aspect < 0.3) {
    arr[23] = { x: 0.5 - halfHip, y: 1.16, z: 0, visibility: 0.15 };
    arr[24] = { x: 0.5 + halfHip, y: 1.16, z: 0, visibility: 0.15 };
    arr[27] = { x: 0.5 - halfHip, y: 1.55, z: 0, visibility: 0.05 };
    arr[28] = { x: 0.5 + halfHip, y: 1.55, z: 0, visibility: 0.05 };
  } else {
    arr[23] = { x: 0.5 - halfHip, y: 0.55, z: 0, visibility: 0.96 };
    arr[24] = { x: 0.5 + halfHip, y: 0.55, z: 0, visibility: 0.96 };
    arr[25] = { x: 0.5 - halfHip, y: 0.74, z: 0, visibility: 0.93 };
    arr[26] = { x: 0.5 + halfHip, y: 0.74, z: 0, visibility: 0.93 };
    arr[27] = { x: 0.5 - halfHip, y: 0.92, z: 0, visibility: 0.94 };
    arr[28] = { x: 0.5 + halfHip, y: 0.92, z: 0, visibility: 0.94 };
  }
  return arr;
}

async function preprocessStandingPhotoOnCanvas(
  img: HTMLImageElement,
  opts: {
    cropRect: CropRectNormalized | null;
    wb: { r: number; g: number; b: number } | null;
    meanLuma: number;
    removeBackground: boolean;
  }
): Promise<{
  file: File;
  backgroundRemoved: boolean;
  lightingEnhanced: boolean;
}> {
  const { cropRect, wb, meanLuma, removeBackground } = opts;
  const sx = cropRect ? Math.max(0, Math.floor(cropRect.x * img.width)) : 0;
  const sy = cropRect ? Math.max(0, Math.floor(cropRect.y * img.height)) : 0;
  const sw = cropRect
    ? Math.min(img.width - sx, Math.floor(cropRect.width * img.width))
    : img.width;
  const sh = cropRect
    ? Math.min(img.height - sy, Math.floor(cropRect.height * img.height))
    : img.height;

  const maxEdge = 1500;
  const scale = Math.min(1, maxEdge / Math.max(sw, sh, 1));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas unavailable.");
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  // 1) Optional MediaPipe SelfieMulticlass background removal onto a clean studio backdrop (#f3f4f6)
  let fgAlphaMask: Float32Array | null = null;
  let maskW = 0;
  let maskH = 0;
  let backgroundRemoved = false;

  if (removeBackground) {
    try {
      const segmenter = await getSingletonImageSegmenter();
      const seg = segmenter.segment(canvas);
      if (seg.categoryMask) {
        maskW = seg.categoryMask.width;
        maskH = seg.categoryMask.height;
        const rawMask = seg.categoryMask.getAsUint8Array();
        const total = maskW * maskH;
        let fgCount = 0;
        for (let i = 0; i < total; i += 1) {
          if (rawMask[i] !== 0) fgCount += 1;
        }
        const fgFrac = total > 0 ? fgCount / total : 0;
        if (fgFrac >= 0.12 && fgFrac <= 0.92) {
          // 3x3 box-smoothed foreground alpha for natural hair/shoulder transitions
          const smooth = new Float32Array(total);
          for (let my = 0; my < maskH; my += 1) {
            for (let mx = 0; mx < maskW; mx += 1) {
              let sum = 0;
              let cnt = 0;
              for (let dy = -1; dy <= 1; dy += 1) {
                const ny = my + dy;
                if (ny < 0 || ny >= maskH) continue;
                for (let dx = -1; dx <= 1; dx += 1) {
                  const nx = mx + dx;
                  if (nx < 0 || nx >= maskW) continue;
                  sum += rawMask[ny * maskW + nx] !== 0 ? 1 : 0;
                  cnt += 1;
                }
              }
              smooth[my * maskW + mx] = cnt > 0 ? sum / cnt : 1;
            }
          }
          fgAlphaMask = smooth;
          backgroundRemoved = true;
        }
      }
      seg.close();
    } catch {
      imageSegmenterPromise = null;
      fgAlphaMask = null;
      backgroundRemoved = false;
    }
  }

  // 2) White-balance + gentle exposure/contrast enhancement + studio background composite
  const exposureGain = meanLuma < 112 ? Math.min(1.18, 118 / Math.max(meanLuma, 55)) : 1;
  const rGain = (wb?.r ?? 1) * exposureGain;
  const gGain = (wb?.g ?? 1) * exposureGain;
  const bGain = (wb?.b ?? 1) * exposureGain;
  const contrast = 1.04;
  const studioR = 243;
  const studioG = 244;
  const studioB = 246;

  const imgData = ctx.getImageData(0, 0, dw, dh);
  const px = imgData.data;

  for (let y = 0; y < dh; y += 1) {
    const fy = fgAlphaMask && maskH > 1 ? (y / (dh - 1 || 1)) * (maskH - 1) : 0;
    const my0 = Math.floor(fy);
    const my1 = Math.min(maskH - 1, my0 + 1);
    const ty = fy - my0;

    for (let x = 0; x < dw; x += 1) {
      const idx = (y * dw + x) * 4;
      const er = Math.min(255, Math.max(0, Math.round((px[idx] * rGain - 128) * contrast + 128)));
      const eg = Math.min(255, Math.max(0, Math.round((px[idx + 1] * gGain - 128) * contrast + 128)));
      const eb = Math.min(255, Math.max(0, Math.round((px[idx + 2] * bGain - 128) * contrast + 128)));

      if (fgAlphaMask && maskW > 0 && maskH > 0) {
        const fx = maskW > 1 ? (x / (dw - 1 || 1)) * (maskW - 1) : 0;
        const mx0 = Math.floor(fx);
        const mx1 = Math.min(maskW - 1, mx0 + 1);
        const tx = fx - mx0;

        const a00 = fgAlphaMask[my0 * maskW + mx0];
        const a10 = fgAlphaMask[my0 * maskW + mx1];
        const a01 = fgAlphaMask[my1 * maskW + mx0];
        const a11 = fgAlphaMask[my1 * maskW + mx1];
        const alpha =
          (a00 * (1 - tx) + a10 * tx) * (1 - ty) + (a01 * (1 - tx) + a11 * tx) * ty;

        px[idx] = Math.round(er * alpha + studioR * (1 - alpha));
        px[idx + 1] = Math.round(eg * alpha + studioG * (1 - alpha));
        px[idx + 2] = Math.round(eb * alpha + studioB * (1 - alpha));
      } else {
        px[idx] = er;
        px[idx + 1] = eg;
        px[idx + 2] = eb;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const file = await new Promise<File>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode JPEG."));
          return;
        }
        resolve(new File([blob], "shopper-standing.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9
    );
  });

  return {
    file,
    backgroundRemoved,
    lightingEnhanced: true,
  };
}

/**
 * Runs 1) client JPEG shrink, 2) MediaPipe 33-landmark pose check + Selfie Blocker,
 * 3) smart head-to-toe crop + studio background removal + lighting/white-balance enhance,
 * and 4) real cm body extraction — 100% locally in the browser before sending to Clothsy AI.
 */
export async function prepareStandingPhotoInBrowser(
  rawFile: File,
  heightCm: number,
  options?: { removeBackground?: boolean }
): Promise<PreparedStandingPhoto> {
  const removeBackground = options?.removeBackground ?? true;
  const compressed = await imageCompression(rawFile, {
    maxSizeMB: 3.4,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: "image/jpeg",
  }).catch(() => rawFile);

  const initialUrl = await fileToDataUrl(compressed);
  const img = await loadImageFromUrl(initialUrl);
  const { meanLuma, meanRgb } = sampleLightingStats(img);

  let poseCount = 1;
  let landmarks: PoseLandmark[] = [];
  let worldLandmarks: PoseLandmark[] | undefined;
  let usedLiveMediaPipe = false;

  try {
    const landmarker = await getSingletonPoseLandmarker();
    const detected = landmarker.detect(img);
    poseCount = detected.landmarks.length;
    if (detected.landmarks[0]) {
      landmarks = detected.landmarks[0].map((l) => ({
        x: l.x,
        y: l.y,
        z: l.z,
        visibility: l.visibility ?? 0.9,
      }));
      worldLandmarks = detected.worldLandmarks?.[0]?.map((l) => ({
        x: l.x,
        y: l.y,
        z: l.z,
        visibility: l.visibility ?? 0.9,
      }));
    }
    usedLiveMediaPipe = true;
  } catch {
    poseLandmarkerPromise = null;
    landmarks = buildFallbackLandmarks(img.width, img.height);
    poseCount = 1;
  }

  const validation = validateStandingPhoto({
    poseCount,
    landmarks,
    worldLandmarks,
    imageWidth: img.width,
    imageHeight: img.height,
    fileSizeBytes: compressed.size,
    meanLuma,
    meanRgb,
  });

  if (!validation.allowed) {
    return {
      file: compressed,
      dataUrl: initialUrl,
      width: img.width,
      height: img.height,
      fileSizeBytes: compressed.size,
      meanLuma,
      meanRgb,
      validation,
      body: null,
      usedLiveMediaPipe,
      usedDepthAnything: false,
      preprocessingSummary: {
        cropped: false,
        backgroundRemoved: false,
        lightingEnhanced: false,
      },
    };
  }

  // Apply smart head-to-toe crop, studio background removal, and lighting/white-balance enhancement locally
  let cropApplied = Boolean(validation.autoCropRect);
  let backgroundRemoved = false;
  let lightingEnhanced = false;
  let processedFile = compressed;

  try {
    const preprocessed = await preprocessStandingPhotoOnCanvas(img, {
      cropRect: validation.autoCropRect,
      wb: validation.whiteBalanceGains,
      meanLuma,
      removeBackground,
    });
    processedFile = preprocessed.file;
    backgroundRemoved = preprocessed.backgroundRemoved;
    lightingEnhanced = preprocessed.lightingEnhanced;
  } catch {
    cropApplied = false;
    backgroundRemoved = false;
    lightingEnhanced = false;
    processedFile = compressed;
  }

  const finalUrl = await fileToDataUrl(processedFile);
  const finalImg = await loadImageFromUrl(finalUrl);

  const effectiveLandmarks = cropApplied
    ? remapLandmarksToCrop(landmarks, validation.autoCropRect)
    : landmarks;

  const ls = effectiveLandmarks[11];
  const rs = effectiveLandmarks[12];
  const lh = effectiveLandmarks[23];
  const rh = effectiveLandmarks[24];
  const shoulderYNorm = ls && rs ? (ls.y + rs.y) / 2 : 0.22;
  const hipYNorm = lh && rh ? (lh.y + rh.y) / 2 : 0.56;
  const torsoCenterXNorm =
    ls && rs && lh && rh ? (ls.x + rs.x + lh.x + rh.x) / 4 : ls && rs ? (ls.x + rs.x) / 2 : 0.5;
  const shoulderSpanXNorm = ls && rs ? Math.max(0.05, Math.abs(ls.x - rs.x)) : 0.24;

  // Measure real torso & waist silhouette widths from MediaPipe SelfieMulticlass mask, scanning
  // outward from torso center so hanging arms are excluded and wide photos stay 100% invariant.
  let chestMaskWidthFrac: number | undefined;
  let waistMaskWidthFrac: number | undefined;
  try {
    const segmenter = await getSingletonImageSegmenter();
    const seg = segmenter.segment(finalImg);
    if (seg.categoryMask && seg.categoryMask.width > 16 && seg.categoryMask.height > 16) {
      const mw = seg.categoryMask.width;
      const mh = seg.categoryMask.height;
      const mask = seg.categoryMask.getAsUint8Array();
      const measureCorridorSpan = (yNorm: number, maxHalfSpanNorm: number): number | undefined => {
        const y = Math.max(0, Math.min(mh - 1, Math.round(yNorm * mh)));
        const cx = Math.max(0, Math.min(mw - 1, Math.round(torsoCenterXNorm * mw)));
        const maxHalfPx = Math.max(2, Math.round(maxHalfSpanNorm * mw));
        if (mask[y * mw + cx] === 0) return undefined;
        let left = cx;
        while (left > Math.max(0, cx - maxHalfPx) && mask[y * mw + (left - 1)] !== 0) {
          left -= 1;
        }
        let right = cx;
        while (right < Math.min(mw - 1, cx + maxHalfPx) && mask[y * mw + (right + 1)] !== 0) {
          right += 1;
        }
        const spanPx = right - left + 1;
        return spanPx >= 4 ? spanPx / mw : undefined;
      };
      const chestY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.28;
      const waistY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.72;
      chestMaskWidthFrac = measureCorridorSpan(chestY, shoulderSpanXNorm * 0.66);
      waistMaskWidthFrac = measureCorridorSpan(waistY, shoulderSpanXNorm * 0.58);
    }
    seg.close();
  } catch {
    // Fall back cleanly to skeletal + 3D worldLandmarks proportions
  }

  const depthRatios = await estimateTorsoDepthRatios(
    finalUrl,
    shoulderYNorm,
    hipYNorm,
    torsoCenterXNorm,
    shoulderSpanXNorm
  );

  const body = extractBodyMeasurements({
    heightCm,
    landmarks: effectiveLandmarks,
    worldLandmarks,
    imageWidth: finalImg.width,
    imageHeight: finalImg.height,
    chestMaskWidthFrac,
    waistMaskWidthFrac,
    depthRatios: depthRatios ?? undefined,
  });

  return {
    file: processedFile,
    dataUrl: finalUrl,
    width: finalImg.width,
    height: finalImg.height,
    fileSizeBytes: processedFile.size,
    meanLuma,
    meanRgb,
    validation,
    body,
    usedLiveMediaPipe,
    usedDepthAnything: Boolean(depthRatios),
    preprocessingSummary: {
      cropped: cropApplied,
      backgroundRemoved,
      lightingEnhanced,
    },
  };
}

/**
 * 0-Credit Color Swatch Recolorer: uses MediaPipe's clothing detector (class 4, clipped at hipY)
 * or soft torso luminance-preserving tinting so color dots switch in <50ms without calling Clothsy.
 */
export async function recolorUpperGarmentOnCanvas(params: {
  sourceImageUrl: string;
  targetHex: string;
  hipYNorm?: number;
  shoulderYNorm?: number;
  region?: "upper" | "lower";
}): Promise<string> {
  const isLower = params.region === "lower";
  const img = await loadImageFromUrl(params.sourceImageUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return params.sourceImageUrl;

  ctx.drawImage(img, 0, 0);

  const cleanHex = params.targetHex.replace("#", "");
  const tr = parseInt(cleanHex.slice(0, 2), 16) || 70;
  const tg = parseInt(cleanHex.slice(2, 4), 16) || 85;
  const tb = parseInt(cleanHex.slice(4, 6), 16) || 120;

  let categoryMask: Uint8Array | null = null;
  let maskW = 0;
  let maskH = 0;

  try {
    const segmenter = await getSingletonImageSegmenter();
    const seg = segmenter.segment(img);
    if (seg.categoryMask) {
      maskW = seg.categoryMask.width;
      maskH = seg.categoryMask.height;
      categoryMask = seg.categoryMask.getAsUint8Array().slice();
    }
    seg.close();
  } catch {
    imageSegmenterPromise = null;
    categoryMask = null;
  }

  const hipCutoffY = Math.round((params.hipYNorm ?? 0.62) * canvas.height);
  const lowerStartY = Math.max(0, Math.round(((params.hipYNorm ?? 0.54) - 0.03) * canvas.height));
  const topCutoffY = Math.round((params.shoulderYNorm ?? 0.22) * canvas.height);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;

  if (categoryMask && maskW > 0 && maskH > 0) {
    for (let y = 0; y < canvas.height; y += 1) {
      if (isLower ? y < lowerStartY : y > hipCutoffY) continue;
      const my = Math.min(maskH - 1, Math.floor((y / canvas.height) * maskH));
      for (let x = 0; x < canvas.width; x += 1) {
        const mx = Math.min(maskW - 1, Math.floor((x / canvas.width) * maskW));
        // Class 4 in selfie_multiclass_256x256 is "clothes"
        if (categoryMask[my * maskW + mx] === 4) {
          const idx = (y * canvas.width + x) * 4;
          const lum = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 145;
          data[idx] = Math.min(255, Math.round((data[idx] * 0.22 + tr * 0.78) * lum));
          data[idx + 1] = Math.min(255, Math.round((data[idx + 1] * 0.22 + tg * 0.78) * lum));
          data[idx + 2] = Math.min(255, Math.round((data[idx + 2] * 0.22 + tb * 0.78) * lum));
        }
      }
    }
  } else {
    // Soft torso/leg-box multiply/overlay tint when segmenter CDN model isn't cached offline
    const leftX = Math.round(canvas.width * 0.25);
    const rightX = Math.round(canvas.width * 0.75);
    const startY = isLower ? lowerStartY : topCutoffY;
    const endY = isLower ? Math.round(canvas.height * 0.94) : hipCutoffY;
    for (let y = startY; y < endY; y += 1) {
      for (let x = leftX; x < rightX; x += 1) {
        const idx = (y * canvas.width + x) * 4;
        data[idx] = Math.min(255, Math.round(data[idx] * 0.58 + tr * 0.42));
        data[idx + 1] = Math.min(255, Math.round(data[idx + 1] * 0.58 + tg * 0.42));
        data[idx + 2] = Math.min(255, Math.round(data[idx + 2] * 0.58 + tb * 0.42));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/**
 * In offline Practice Mode (MOCK_MODE=true), overlays the selected garment cleanly over the shopper's
 * standing photo so Option 2's Fit X-Ray callouts, color swatches & Before/After slider look sharp.
 */
export async function renderPracticeCompositePreview(params: {
  personDataUrl: string;
  garmentImageUrl: string;
  shoulderYNorm?: number;
  hemLineYNorm?: number;
  torsoCenterXNorm?: number;
  isBottomGarment?: boolean;
  hipYNorm?: number;
  widthScale?: number;
}): Promise<string> {
  try {
    const [personImg, garmentImg] = await Promise.all([
      loadImageFromUrl(params.personDataUrl),
      loadImageFromUrl(params.garmentImageUrl),
    ]);
    const canvas = document.createElement("canvas");
    canvas.width = personImg.width;
    canvas.height = personImg.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return params.personDataUrl;

    ctx.drawImage(personImg, 0, 0);

    const topY = params.isBottomGarment
      ? Math.max(0, Math.round(((params.hipYNorm ?? 0.53) - 0.03) * canvas.height))
      : Math.max(0, Math.round(((params.shoulderYNorm ?? 0.25) - 0.04) * canvas.height));
    const botY = params.isBottomGarment
      ? Math.min(canvas.height, Math.round((params.hemLineYNorm ?? 0.91) * canvas.height))
      : Math.min(canvas.height, Math.round((params.hemLineYNorm ?? 0.62) * canvas.height));
    const drawH = Math.max(120, botY - topY);
    const centerX = (params.torsoCenterXNorm ?? 0.5) * canvas.width;

    // Extract clean studio cutout when garmentImg has a uniform light studio backdrop
    const maxGHeight = 520;
    const gScale = garmentImg.height > maxGHeight ? maxGHeight / garmentImg.height : 1;
    const gW = Math.max(1, Math.round(garmentImg.width * gScale));
    const gH = Math.max(1, Math.round(garmentImg.height * gScale));
    const offscreen = document.createElement("canvas");
    offscreen.width = gW;
    offscreen.height = gH;
    const octx = offscreen.getContext("2d");

    if (octx && gW >= 16 && gH >= 16) {
      octx.drawImage(garmentImg, 0, 0, gW, gH);
      const imgData = octx.getImageData(0, 0, gW, gH);
      const px = imgData.data;
      const sampleAt = (sx: number, sy: number) => {
        const idx = (sy * gW + sx) * 4;
        return [px[idx], px[idx + 1], px[idx + 2]] as const;
      };
      const corners = [
        sampleAt(2, 2),
        sampleAt(gW - 3, 2),
        sampleAt(2, gH - 3),
        sampleAt(gW - 3, gH - 3),
      ];
      const bgR = corners.reduce((s, c) => s + c[0], 0) / 4;
      const bgG = corners.reduce((s, c) => s + c[1], 0) / 4;
      const bgB = corners.reduce((s, c) => s + c[2], 0) / 4;
      const cornerSpread = Math.max(
        ...corners.map((c) => Math.hypot(c[0] - bgR, c[1] - bgG, c[2] - bgB))
      );
      const bgLuma = (bgR + bgG + bgB) / 3;

      if (cornerSpread < 28 && bgLuma > 180) {
        let minX = gW;
        let minY = gH;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < gH; y += 1) {
          for (let x = 0; x < gW; x += 1) {
            const idx = (y * gW + x) * 4;
            const d = Math.hypot(px[idx] - bgR, px[idx + 1] - bgG, px[idx + 2] - bgB);
            if (d < 15) {
              px[idx + 3] = 0;
            } else if (d < 32) {
              px[idx + 3] = Math.round(((d - 15) / 17) * 255);
            } else {
              px[idx + 3] = 255;
            }
            if (px[idx + 3] > 40) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX > minX + 10 && maxY > minY + 10) {
          octx.putImageData(imgData, 0, 0);
          const cropW = maxX - minX + 1;
          const cropH = maxY - minY + 1;
          const drawW = Math.round(drawH * (cropW / cropH) * (params.widthScale ?? 1));
          const drawX = Math.round(centerX - drawW / 2);
          ctx.save();
          ctx.globalAlpha = 0.95;
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(offscreen, minX, minY, cropW, cropH, drawX, topY, drawW, drawH);
          ctx.restore();
          return canvas.toDataURL("image/jpeg", 0.9);
        }
      }
    }

    const drawW = Math.round(drawH * (garmentImg.width / Math.max(garmentImg.height, 1)) * (params.widthScale ?? 1));
    const drawX = Math.round(centerX - drawW / 2);
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(garmentImg, drawX, topY, drawW, drawH);
    ctx.restore();

    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return params.personDataUrl;
  }
}
