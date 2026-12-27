import imageCompression from "browser-image-compression";
import { extractBodyMeasurements, validateStandingPhoto } from "@/lib/bodyMath";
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
 */
export async function estimateTorsoDepthRatios(
  imageDataUrl: string,
  shoulderYNorm: number,
  hipYNorm: number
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

      const sampleDepth = (yNorm: number, xStartNorm: number, xEndNorm: number): number => {
        const y = clampY(yNorm);
        const xs = Math.max(0, Math.floor(xStartNorm * w));
        const xe = Math.min(w - 1, Math.ceil(xEndNorm * w));
        let sum = 0;
        let count = 0;
        for (let x = xs; x <= xe; x += 1) {
          sum += depthMap.data[(y * w + x) * ch] ?? 0;
          count += 1;
        }
        return count > 0 ? sum / count : 0;
      };

      const chestY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.3;
      const waistY = shoulderYNorm + (hipYNorm - shoulderYNorm) * 0.72;

      const chestCenter = sampleDepth(chestY, 0.42, 0.58);
      const chestSides = (sampleDepth(chestY, 0.28, 0.36) + sampleDepth(chestY, 0.64, 0.72)) / 2;
      const chestBg = (sampleDepth(chestY, 0.05, 0.14) + sampleDepth(chestY, 0.86, 0.95)) / 2;

      const waistCenter = sampleDepth(waistY, 0.43, 0.57);
      const waistSides = (sampleDepth(waistY, 0.3, 0.37) + sampleDepth(waistY, 0.63, 0.7)) / 2;
      const waistBg = (sampleDepth(waistY, 0.05, 0.14) + sampleDepth(waistY, 0.86, 0.95)) / 2;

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
  // Square/landscape close-up (< 1.15 ratio) triggers Selfie Blocker when CDN WASM is unreachable offline
  const isCloseSelfie = aspect < 1.15;
  const arr: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));
  arr[0] = { x: 0.5, y: 0.13, z: -0.04, visibility: 0.99 };
  arr[11] = { x: 0.39, y: 0.26, z: 0, visibility: 0.98 };
  arr[12] = { x: 0.61, y: 0.26, z: 0, visibility: 0.98 };
  arr[13] = { x: 0.35, y: 0.42, z: 0, visibility: 0.94 };
  arr[14] = { x: 0.65, y: 0.42, z: 0, visibility: 0.94 };
  arr[15] = { x: 0.33, y: 0.55, z: 0, visibility: 0.92 };
  arr[16] = { x: 0.67, y: 0.55, z: 0, visibility: 0.92 };
  if (isCloseSelfie) {
    arr[23] = { x: 0.43, y: 1.16, z: 0, visibility: 0.15 };
    arr[24] = { x: 0.57, y: 1.16, z: 0, visibility: 0.15 };
    arr[27] = { x: 0.45, y: 1.55, z: 0, visibility: 0.05 };
    arr[28] = { x: 0.55, y: 1.55, z: 0, visibility: 0.05 };
  } else {
    arr[23] = { x: 0.43, y: 0.55, z: 0, visibility: 0.96 };
    arr[24] = { x: 0.57, y: 0.55, z: 0, visibility: 0.96 };
    arr[25] = { x: 0.44, y: 0.74, z: 0, visibility: 0.93 };
    arr[26] = { x: 0.56, y: 0.74, z: 0, visibility: 0.93 };
    arr[27] = { x: 0.45, y: 0.92, z: 0, visibility: 0.94 };
    arr[28] = { x: 0.55, y: 0.92, z: 0, visibility: 0.94 };
  }
  return arr;
}

function applyCanvasCropAndWhiteBalance(
  img: HTMLImageElement,
  cropRect: CropRectNormalized | null,
  wb: { r: number; g: number; b: number } | null
): Promise<File> {
  return new Promise((resolve, reject) => {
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
    const dw = Math.max(360, Math.round(sw * scale));
    const dh = Math.max(520, Math.round(sh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas unavailable."));
      return;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

    if (wb) {
      const imgData = ctx.getImageData(0, 0, dw, dh);
      const px = imgData.data;
      for (let i = 0; i < px.length; i += 4) {
        px[i] = Math.min(255, Math.round(px[i] * wb.r));
        px[i + 1] = Math.min(255, Math.round(px[i + 1] * wb.g));
        px[i + 2] = Math.min(255, Math.round(px[i + 2] * wb.b));
      }
      ctx.putImageData(imgData, 0, 0);
    }

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to encode JPEG."));
          return;
        }
        resolve(new File([blob], "shopper-standing.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.88
    );
  });
}

/**
 * Runs 1) client JPEG shrink, 2) MediaPipe 33-landmark pose check + Selfie Blocker,
 * 3) auto-crop + warm indoor white-balance fix, and 4) real cm body extraction.
 */
export async function prepareStandingPhotoInBrowser(
  rawFile: File,
  heightCm: number
): Promise<PreparedStandingPhoto> {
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
    };
  }

  // Apply gentle white-balance & clean crop before uploading to Clothsy
  const processedFile = await applyCanvasCropAndWhiteBalance(
    img,
    validation.autoCropRect,
    validation.whiteBalanceGains
  ).catch(() => compressed);

  const finalUrl = await fileToDataUrl(processedFile);
  const finalImg = await loadImageFromUrl(finalUrl);

  const ls = landmarks[11];
  const rs = landmarks[12];
  const lh = landmarks[23];
  const rh = landmarks[24];
  const shoulderYNorm = ls && rs ? (ls.y + rs.y) / 2 : 0.22;
  const hipYNorm = lh && rh ? (lh.y + rh.y) / 2 : 0.56;

  const depthRatios = await estimateTorsoDepthRatios(finalUrl, shoulderYNorm, hipYNorm);

  const body = extractBodyMeasurements({
    heightCm,
    landmarks,
    worldLandmarks,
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
}): Promise<string> {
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
  const topCutoffY = Math.round((params.shoulderYNorm ?? 0.22) * canvas.height);
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;

  if (categoryMask && maskW > 0 && maskH > 0) {
    for (let y = 0; y < canvas.height; y += 1) {
      if (y > hipCutoffY) continue;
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
    // Soft torso-box multiply/overlay tint when segmenter CDN model isn't cached offline
    const leftX = Math.round(canvas.width * 0.25);
    const rightX = Math.round(canvas.width * 0.75);
    for (let y = topCutoffY; y < hipCutoffY; y += 1) {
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

    const topY = Math.max(0, Math.round(((params.shoulderYNorm ?? 0.25) - 0.04) * canvas.height));
    const botY = Math.min(canvas.height, Math.round((params.hemLineYNorm ?? 0.62) * canvas.height));
    const drawH = Math.max(120, botY - topY);
    const drawW = Math.round(drawH * (garmentImg.width / Math.max(garmentImg.height, 1)));
    const drawX = Math.round((canvas.width - drawW) / 2);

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
