import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  Clothsy,
  ClothsyError,
  RateLimitError,
  friendlyMessage,
} from "clothsy-ai";
import { buildCustomGarmentVirtualProduct } from "@/data/standardSizeCharts";
import { kvDel, kvGet, kvSet } from "@/lib/cache";
import { getProductById, resolveProductColorVariant } from "@/lib/catalog";
import { coalesceInFlight } from "@/lib/singleflight";
import { getServerConfig, isServerlessRuntime } from "@/lib/config";
import { buildClothsyPromptTitle, evaluateProductFit } from "@/lib/fitEngine";
import {
  recordCreditSaved,
  recordOutOfStockDemand,
  recordSizeRecommendationShift,
  recordTryOnMetric,
} from "@/lib/insights";
import { getLocalRawMedia, putRawMedia } from "@/lib/storage";
import { warmUp3DWorker } from "@/lib/threeDService";
import {
  assertSafeHttpsImageUrl,
  detectImageMimeType,
  validateAndFetchExternalGarmentImage,
} from "@/lib/urlGuard";
import {
  BodyMeasurementsCm,
  CustomGarmentMeasurements,
  FitPreference,
  FitReport,
  GarmentCategory,
  PhotoValidationResult,
  ProductItem,
  SizeCode,
  TryOnJobRecord,
} from "@/types/truefit";

const IMAGE_ID_TTL_SEC = 23.5 * 3600;
const JOB_TTL_SEC = 24 * 3600;
const RESULT_CACHE_TTL_SEC = 7 * 24 * 3600;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MOCK_READY_MS = 1_000;

export class ClothsyServiceError extends Error {
  status: number;
  code: string;
  retryAfter?: number;

  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function getLiveClothsyClient(): Clothsy {
  const { clothsyApiKey } = getServerConfig();
  if (!clothsyApiKey) {
    throw new ClothsyServiceError(
      500,
      "MISSING_API_KEY",
      "CLOTHSY_API_KEY is missing on the server. Enable MOCK_MODE=true or add your Clothsy API key."
    );
  }
  return new Clothsy({
    apiKey: clothsyApiKey,
    timeoutMs: 18_000,
    maxRetries: 2,
    retryDelayMs: 800,
  } as ConstructorParameters<typeof Clothsy>[0] & { retryDelayMs?: number });
}

function mapClothsyError(err: unknown, stage?: string): ClothsyServiceError {
  if (err instanceof ClothsyServiceError) return err;
  if (err instanceof RateLimitError) {
    console.warn("[Clothsy API] rate limited", {
      stage,
      status: err.status,
      code: err.code,
      retryAfter: err.retryAfter,
    });
    return new ClothsyServiceError(429, err.code, friendlyMessage(err), err.retryAfter);
  }
  if (err instanceof ClothsyError) {
    console.warn("[Clothsy API] upstream error", {
      stage,
      status: err.status,
      code: err.code,
      message: err.message,
    });
    if (
      err.status === 502 ||
      err.status === 503 ||
      err.status === 504 ||
      err.code === "UNAVAILABLE" ||
      err.code === "START_FAILED"
    ) {
      const safeDetail = err.message
        ? err.message.replace(/clsy_[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 140)
        : "Try-on start failed upstream.";
      return new ClothsyServiceError(
        err.status || 503,
        err.code,
        `Clothsy AI returned HTTP ${err.status || 503} (${err.code}${stage ? ` at ${stage}` : ""}) — 0 credits were charged: ${safeDetail}`
      );
    }
    const baseFriendly = friendlyMessage(err);
    const diagnosticSuffix =
      err.code === "INVALID_IMAGE_ID" || err.code === "IMAGE_DOWNLOAD_FAILED"
        ? ` (${err.code}${stage ? ` at ${stage}` : ""})`
        : err.code
        ? ` (${err.code}${stage ? ` at ${stage}` : ""})`
        : "";
    return new ClothsyServiceError(err.status || 500, err.code, `${baseFriendly}${diagnosticSuffix}`);
  }
  const msg = err instanceof Error ? err.message : "Unexpected try-on error.";
  return new ClothsyServiceError(500, "INTERNAL_ERROR", msg);
}

function buildMinimalValidJpegBuffer(): Buffer {
  // Valid 1x1 JPEG bytes used ONLY in offline Practice Mode (MOCK_MODE=true)
  return Buffer.from(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
    "base64"
  );
}

/**
 * Step A: Upload a validated standing shopper photo once and reuse its imageId for 24 hours (free).
 * Blocks close-up selfies and missing 18+ consent before calling Clothsy AI.
 */
export async function uploadShopperStandingPhoto(params: {
  bytes: Buffer;
  filename?: string;
  consent: boolean;
  poseValidation?: PhotoValidationResult;
  forceFresh?: boolean;
}): Promise<{
  personImageId: string;
  personHash: string;
  expiresAt: string;
  reusedFromCache: boolean;
  mockMode: boolean;
}> {
  if (params.consent !== true) {
    throw new ClothsyServiceError(
      403,
      "CONSENT_REQUIRED",
      "Please tick the 18+ adult consent box before uploading a photo."
    );
  }

  if (params.bytes.length === 0 || params.bytes.length > MAX_UPLOAD_BYTES) {
    throw new ClothsyServiceError(
      413,
      "IMAGE_TOO_LARGE",
      "Photo must be under 4 MB. Shrink it in the browser before uploading."
    );
  }

  const mime = detectImageMimeType(params.bytes);
  if (!mime) {
    throw new ClothsyServiceError(
      400,
      "UNSUPPORTED_IMAGE",
      "Only JPEG or PNG standing photos are supported."
    );
  }

  if (params.poseValidation && !params.poseValidation.allowed) {
    await recordCreditSaved("selfie_blocked");
    throw new ClothsyServiceError(422, params.poseValidation.code, params.poseValidation.message);
  }

  const personHash = createHash("sha256").update(params.bytes).digest("hex");
  const cacheKey = `clothsy:person-id:${personHash}`;
  const { mockMode } = getServerConfig();

  return coalesceInFlight(`upload:${personHash}:${params.forceFresh ? "fresh" : "cached"}`, async () => {
    const existing = params.forceFresh
      ? null
      : await kvGet<{
          personImageId: string;
          expiresAt: string;
          mockMode: boolean;
        }>(cacheKey);

    if (
      existing &&
      existing.mockMode === mockMode &&
      existing.expiresAt &&
      new Date(existing.expiresAt).getTime() > Date.now() + 5 * 60_000
    ) {
      return {
        personImageId: existing.personImageId,
        personHash,
        expiresAt: existing.expiresAt,
        reusedFromCache: true,
        mockMode,
      };
    }

    if (mockMode) {
      const mockId = `img_mock_${personHash.slice(0, 16)}`;
      const expiresAt = new Date(Date.now() + IMAGE_ID_TTL_SEC * 1000).toISOString();
      await kvSet(cacheKey, { personImageId: mockId, expiresAt, mockMode: true }, IMAGE_ID_TTL_SEC);
      return {
        personImageId: mockId,
        personHash,
        expiresAt,
        reusedFromCache: false,
        mockMode: true,
      };
    }

    try {
      const client = getLiveClothsyClient();
      const uploaded = await client.images.upload(
        new Uint8Array(params.bytes.buffer, params.bytes.byteOffset, params.bytes.byteLength),
        {
          filename: params.filename ?? (mime === "image/png" ? "shopper.png" : "shopper.jpg"),
          contentType: mime,
        }
      );
      await kvSet(
        cacheKey,
        { personImageId: uploaded.id, expiresAt: uploaded.expiresAt, mockMode: false },
        IMAGE_ID_TTL_SEC
      );
      return {
        personImageId: uploaded.id,
        personHash,
        expiresAt: uploaded.expiresAt,
        reusedFromCache: false,
        mockMode: false,
      };
    } catch (err) {
      throw mapClothsyError(err, "person_upload");
    }
  });
}

async function resolveGarmentForClothsy(
  product: ProductItem,
  customBytes?: Buffer,
  requestOrigin?: string,
  forceFresh = false
): Promise<{
  garmentRef: { url: string } | { imageId: string };
  garmentHash: string;
}> {
  const { mockMode, appUrl } = getServerConfig();
  const effectiveAppUrl = (requestOrigin || appUrl).replace(/\/+$/, "");

  // Case 1: Custom uploaded .jpg/.png bytes from Judge Sandbox
  if (customBytes) {
    const mime = detectImageMimeType(customBytes);
    if (!mime) {
      throw new ClothsyServiceError(400, "UNSUPPORTED_IMAGE", "Custom garment must be JPEG or PNG.");
    }
    const garmentHash = createHash("sha256").update(customBytes).digest("hex");
    if (mockMode) {
      return { garmentRef: { imageId: `img_mock_g_${garmentHash.slice(0, 12)}` }, garmentHash };
    }
    const uploadCacheKey = `clothsy:garment-id:${garmentHash}`;
    const cachedId = forceFresh ? null : await kvGet<string>(uploadCacheKey);
    if (cachedId) return { garmentRef: { imageId: cachedId }, garmentHash };

  try {
    const client = getLiveClothsyClient();
    const uploaded = await client.images.upload(
      new Uint8Array(customBytes.buffer, customBytes.byteOffset, customBytes.byteLength),
      {
        filename: mime === "image/png" ? "garment.png" : "garment.jpg",
        contentType: mime,
      }
    );
    await kvSet(uploadCacheKey, uploaded.id, IMAGE_ID_TTL_SEC);
    return { garmentRef: { imageId: uploaded.id }, garmentHash };
  } catch (err) {
    throw mapClothsyError(err, "custom_garment_upload");
  }
  }

  // Case 2: External HTTPS URL pasted into Judge Sandbox
  if (product.id === "custom-judge-sandbox") {
    const fetched = await validateAndFetchExternalGarmentImage(product.imageUrl);
    const garmentHash = createHash("sha256").update(fetched.bytes).digest("hex");
    if (mockMode) {
      return { garmentRef: { imageId: `img_mock_g_${garmentHash.slice(0, 12)}` }, garmentHash };
    }
    const uploadCacheKey = `clothsy:garment-id:${garmentHash}`;
    const cachedId = forceFresh ? null : await kvGet<string>(uploadCacheKey);
    if (cachedId) return { garmentRef: { imageId: cachedId }, garmentHash };

    const client = getLiveClothsyClient();
    const uploaded = await client.images.upload(fetched.bytes, {
      filename: fetched.contentType === "image/png" ? "custom.png" : "custom.jpg",
      contentType: fetched.contentType,
    });
    await kvSet(uploadCacheKey, uploaded.id, IMAGE_ID_TTL_SEC);
    return { garmentRef: { imageId: uploaded.id }, garmentHash };
  }

  // Case 3: Local store catalog SKU (uses dedicated garment-only flat-lay tryOnImageUrl when set)
  const tryOnAssetUrl = product.tryOnImageUrl || product.imageUrl;
  const garmentHash = createHash("sha256").update(`${product.id}:${tryOnAssetUrl}`).digest("hex");

  if (tryOnAssetUrl.startsWith("/")) {
    const cleanRelPath = tryOnAssetUrl.replace(/^\/+/, "");
    const diskPath = path.join(process.cwd(), "public", cleanRelPath);

    if (mockMode) {
      return { garmentRef: { url: `${effectiveAppUrl}${tryOnAssetUrl}` }, garmentHash };
    }

    // Always upload catalog SKU bytes directly to Clothsy (0 credits, 24h cached imageId)
    // so Clothsy never hits IMAGE_DOWNLOAD_FAILED fetching from localhost or AWS Amplify/CloudFront.
    const uploadCacheKey = `clothsy:garment-id:${garmentHash}`;
    const cachedId = forceFresh ? null : await kvGet<string>(uploadCacheKey);
    if (cachedId) return { garmentRef: { imageId: cachedId }, garmentHash };

    let garmentBytes: Buffer | null = null;
    const cdnBase = effectiveAppUrl.startsWith("https://")
      ? effectiveAppUrl
      : appUrl.replace(/\/+$/, "");
    try {
      garmentBytes = await readFile(diskPath);
    } catch {
      // On AWS Amplify WEB_COMPUTE Lambda, public/ static assets may live on CDN rather than Lambda disk
      if (cdnBase.startsWith("https://")) {
        try {
          const cdnRes = await fetch(`${cdnBase}${tryOnAssetUrl}`, {
            signal: AbortSignal.timeout(8_000),
          });
          if (cdnRes.ok) {
            garmentBytes = Buffer.from(await cdnRes.arrayBuffer());
          }
        } catch {
          garmentBytes = null;
        }
      }
    }

    if (garmentBytes && garmentBytes.length > 0) {
      const mime = detectImageMimeType(garmentBytes) ?? "image/jpeg";
      try {
        const client = getLiveClothsyClient();
        const uploaded = await client.images.upload(
          new Uint8Array(garmentBytes.buffer, garmentBytes.byteOffset, garmentBytes.byteLength),
          {
            filename: path.basename(cleanRelPath),
            contentType: mime,
          }
        );
        await kvSet(uploadCacheKey, uploaded.id, IMAGE_ID_TTL_SEC);
        return { garmentRef: { imageId: uploaded.id }, garmentHash };
      } catch (err) {
        throw mapClothsyError(err, "garment_upload");
      }
    }

    if (effectiveAppUrl.startsWith("https://")) {
      return { garmentRef: { url: `${effectiveAppUrl}${tryOnAssetUrl}` }, garmentHash };
    }

    throw new ClothsyServiceError(
      400,
      "GARMENT_ASSET_MISSING",
      `Missing product image at public/${cleanRelPath}. Add the .jpg/.png file before running live try-on.`
    );
  }

  return { garmentRef: { url: tryOnAssetUrl }, garmentHash };
}

export interface CreateTryOnInput {
  consent: boolean;
  personImageId: string;
  personHash?: string;
  productId?: string;
  fitPreference?: FitPreference;
  requestedSize?: SizeCode;
  colorVariant?: string;
  body?: BodyMeasurementsCm;
  poseValidation?: PhotoValidationResult;
  forceOutOfStockOverride?: boolean;
  idempotencyKey?: string;
  requestOrigin?: string;
  previousTryOnId?: string;
  previousClothsyResultUrl?: string;
  isLayeredOuterwear?: boolean;
  customGarment?: {
    imageUrl?: string;
    imageBytes?: Buffer;
    title?: string;
    category: GarmentCategory;
    measurementsCm?: CustomGarmentMeasurements;
  };
}

async function resolveChainedPersonSource(input: CreateTryOnInput): Promise<{
  personRef: { imageId: string } | { url: string };
  personKeyPart: string;
}> {
  if (!input.previousTryOnId) {
    if (!getServerConfig().mockMode && input.personImageId.startsWith("img_mock_")) {
      throw new ClothsyServiceError(
        400,
        "STALE_PERSON_ID",
        "Your previous preview photo was saved before Live Mode was enabled. Please click Try-On again to upload it cleanly."
      );
    }
    return {
      personRef: { imageId: input.personImageId },
      personKeyPart: input.personHash ?? input.personImageId,
    };
  }

  const prevJob = await kvGet<TryOnJobRecord>(`tryon:job:${input.previousTryOnId}`);
  const personKeyPart = prevJob?.cacheKey ?? `chain:${input.previousTryOnId}`;
  const { mockMode } = getServerConfig();

  if (mockMode) {
    return {
      personRef: { imageId: input.personImageId },
      personKeyPart,
    };
  }

  if (prevJob?.rawMediaKey) {
    const stored = await getLocalRawMedia(prevJob.rawMediaKey);
    if (stored && stored.bytes.length > 0 && stored.bytes.length <= MAX_UPLOAD_BYTES) {
      const stepHash = createHash("sha256").update(stored.bytes).digest("hex");
      const cacheKey = `clothsy:person-id:${stepHash}`;
      const cachedUpload = await kvGet<{ personImageId: string; expiresAt?: string; mockMode?: boolean }>(cacheKey);
      if (
        cachedUpload?.personImageId &&
        cachedUpload.mockMode === false &&
        (!cachedUpload.expiresAt || new Date(cachedUpload.expiresAt).getTime() > Date.now() + 5 * 60_000)
      ) {
        return { personRef: { imageId: cachedUpload.personImageId }, personKeyPart };
      }
      try {
        const client = getLiveClothsyClient();
        const uploaded = await client.images.upload(
          new Uint8Array(stored.bytes.buffer, stored.bytes.byteOffset, stored.bytes.byteLength),
          {
            filename: stored.contentType === "image/png" ? "layered-step.png" : "layered-step.jpg",
            contentType: stored.contentType === "image/png" ? "image/png" : "image/jpeg",
          }
        );
        await kvSet(
          cacheKey,
          { personImageId: uploaded.id, expiresAt: uploaded.expiresAt, mockMode: false },
          IMAGE_ID_TTL_SEC
        );
        return { personRef: { imageId: uploaded.id }, personKeyPart };
      } catch (err) {
        throw mapClothsyError(err, "chain_upload");
      }
    }
  }

  const candidateUrl = prevJob?.clothsyResultUrl || input.previousClothsyResultUrl;
  if (candidateUrl) {
    try {
      const parsed = assertSafeHttpsImageUrl(candidateUrl);
      const isSameOrigin = Boolean(
        input.requestOrigin && parsed.origin === new URL(input.requestOrigin).origin
      );
      const allowedHost =
        parsed.hostname.endsWith(".fabricvton.com") ||
        parsed.hostname.endsWith(".clothsyai.com") ||
        parsed.hostname.endsWith(".r2.dev") ||
        isSameOrigin;
      if (allowedHost) {
        // Download & re-upload directly to Clothsy (0 credits) so Clothsy never hits IMAGE_DOWNLOAD_FAILED
        try {
          const stepRes = await fetch(candidateUrl, { signal: AbortSignal.timeout(8_000) });
          if (stepRes.ok) {
            const stepBytes = Buffer.from(await stepRes.arrayBuffer());
            const stepMime = detectImageMimeType(stepBytes);
            if (stepMime && stepBytes.length > 0 && stepBytes.length <= MAX_UPLOAD_BYTES) {
              const stepHash = createHash("sha256").update(stepBytes).digest("hex");
              const cacheKey = `clothsy:person-id:${stepHash}`;
              const cachedUpload = await kvGet<{ personImageId: string; expiresAt?: string; mockMode?: boolean }>(cacheKey);
              if (
                cachedUpload?.personImageId &&
                cachedUpload.mockMode === false &&
                (!cachedUpload.expiresAt || new Date(cachedUpload.expiresAt).getTime() > Date.now() + 5 * 60_000)
              ) {
                return { personRef: { imageId: cachedUpload.personImageId }, personKeyPart };
              }
              const client = getLiveClothsyClient();
              const uploaded = await client.images.upload(
                new Uint8Array(stepBytes.buffer, stepBytes.byteOffset, stepBytes.byteLength),
                {
                  filename: stepMime === "image/png" ? "layered-step.png" : "layered-step.jpg",
                  contentType: stepMime,
                }
              );
              await kvSet(
                cacheKey,
                { personImageId: uploaded.id, expiresAt: uploaded.expiresAt, mockMode: false },
                IMAGE_ID_TTL_SEC
              );
              return { personRef: { imageId: uploaded.id }, personKeyPart };
            }
          }
        } catch {
          // Fall back to direct URL if server-side fetch fails
        }
        return { personRef: { url: candidateUrl }, personKeyPart };
      }
    } catch {
      // fall through to controlled error below
    }
  }

  throw new ClothsyServiceError(
    400,
    "INVALID_CHAIN_SOURCE",
    "Previous outfit layer image expired or could not be loaded."
  );
}

export interface CreateTryOnResponse {
  job: TryOnJobRecord;
  fitReport: FitReport | null;
}

export async function createTryOnJob(input: CreateTryOnInput): Promise<CreateTryOnResponse> {
  if (input.consent !== true) {
    throw new ClothsyServiceError(403, "CONSENT_REQUIRED", "Adult 18+ consent is required.");
  }

  if (input.poseValidation && !input.poseValidation.allowed) {
    await recordCreditSaved("selfie_blocked");
    throw new ClothsyServiceError(422, input.poseValidation.code, input.poseValidation.message);
  }

  if (!input.personImageId) {
    throw new ClothsyServiceError(400, "MISSING_PERSON_IMAGE", "Upload a standing photo first.");
  }

  let product: ProductItem;
  let sizingSource: FitReport["sizingSource"] = "store_catalog";

  if (input.productId) {
    const found = getProductById(input.productId);
    if (!found) {
      throw new ClothsyServiceError(404, "PRODUCT_NOT_FOUND", `Product "${input.productId}" not found.`);
    }
    product = resolveProductColorVariant(found, input.colorVariant);
  } else if (input.customGarment) {
    const built = buildCustomGarmentVirtualProduct({
      title: input.customGarment.title,
      category: input.customGarment.category,
      imageUrl: input.customGarment.imageUrl ?? "custom-upload",
      customMeasurementsCm: input.customGarment.measurementsCm,
    });
    product = built.product;
    sizingSource = built.sizingSource;
  } else {
    throw new ClothsyServiceError(400, "MISSING_GARMENT", "Provide either productId or customGarment.");
  }

  const fitPreference: FitPreference = input.fitPreference ?? "regular";
  let fitReport: FitReport | null = null;
  let chosenSize: SizeCode = input.requestedSize ?? "M";

  if (input.body) {
    fitReport = evaluateProductFit({
      body: input.body,
      product,
      fitPreference,
      sizingSource,
    });
    if (!input.requestedSize) {
      chosenSize = fitReport.recommendedSize;
    }
    await recordSizeRecommendationShift(product.id, fitReport.trueBaseSize, fitReport.recommendedSize);

    const targetSpec = product.sizes[chosenSize];
    if (targetSpec && !targetSpec.inStock && !input.forceOutOfStockOverride) {
      await recordCreditSaved("out_of_stock_precheck");
      await recordOutOfStockDemand(product.id, chosenSize);

      const now = new Date().toISOString();
      return {
        fitReport,
        job: {
          id: `oos_${randomUUID()}`,
          status: "blocked_out_of_stock",
          cached: false,
          mockMode: getServerConfig().mockMode,
          productId: product.id,
          chosenSize,
          fitPreference,
          resultUrl: null,
          aiLabel: {
            notice: "AI-generated virtual try-on preview (Clothsy AI)",
            iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
          },
          message: fitReport.stockPreCheck.headline,
          createdAt: now,
          updatedAt: now,
        },
      };
    }
  } else if (product.sizes[chosenSize] && !product.sizes[chosenSize].inStock && !input.forceOutOfStockOverride) {
    await recordCreditSaved("out_of_stock_precheck");
    await recordOutOfStockDemand(product.id, chosenSize);
    const now = new Date().toISOString();
    return {
      fitReport: null,
      job: {
        id: `oos_${randomUUID()}`,
        status: "blocked_out_of_stock",
        cached: false,
        mockMode: getServerConfig().mockMode,
        productId: product.id,
        chosenSize,
        fitPreference,
        resultUrl: null,
        aiLabel: {
          notice: "AI-generated virtual try-on preview (Clothsy AI)",
          iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
        },
        message: `Size ${chosenSize} is currently out of stock — 0 Clothsy credits spent.`,
        createdAt: now,
        updatedAt: now,
      },
    };
  }

  const { mockMode } = getServerConfig();
  const chainedPerson = await resolveChainedPersonSource(input);
  const resolvedGarment = await resolveGarmentForClothsy(
    product,
    input.customGarment?.imageBytes,
    input.requestOrigin
  );
  const personKeyPart = chainedPerson.personKeyPart;
  const cacheKey = createHash("sha256")
    .update(
      `${mockMode ? "mock" : "live"}|${personKeyPart}|${resolvedGarment.garmentHash}${
        input.isLayeredOuterwear ? "|outer" : ""
      }`
    )
    .digest("hex");

  // Sub-100ms instant repeat hit check (0 Clothsy credits!)
  const cachedResult = await kvGet<{
    resultUrl: string;
    rawMediaKey: string;
    clothsyResultUrl?: string;
  }>(`tryon:result:${cacheKey}`);
  if (cachedResult) {
    await recordTryOnMetric({ cached: true });
    const now = new Date().toISOString();
    const job: TryOnJobRecord = {
      id: `cache_${randomUUID()}`,
      status: "success",
      cached: true,
      mockMode,
      productId: product.id,
      chosenSize,
      fitPreference,
      colorVariant: input.colorVariant,
      cacheKey,
      personImageId: input.personImageId,
      resultUrl: cachedResult.resultUrl,
      clothsyResultUrl: cachedResult.clothsyResultUrl,
      rawMediaKey: cachedResult.rawMediaKey,
      aiLabel: {
        notice: "AI-generated virtual try-on preview (Clothsy AI)",
        iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      },
      latencyMs: 25,
      createdAt: now,
      updatedAt: now,
    };
    await kvSet(`tryon:job:${job.id}`, job, JOB_TTL_SEC);
    return { job, fitReport };
  }

  const titleHint = buildClothsyPromptTitle(
    product,
    fitPreference,
    chosenSize,
    input.isLayeredOuterwear,
    input.colorVariant
  );
  const idempotencyKey = (input.idempotencyKey ?? randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const now = new Date().toISOString();

  if (mockMode) {
    const jobId = `mock_tryon_${randomUUID()}`;
    const job: TryOnJobRecord = {
      id: jobId,
      status: "pending",
      cached: false,
      mockMode: true,
      productId: product.id,
      chosenSize,
      fitPreference,
      colorVariant: input.colorVariant,
      cacheKey,
      personImageId: input.personImageId,
      resultUrl: null,
      aiLabel: {
        notice: "AI-generated virtual try-on preview (Clothsy AI)",
        iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      },
      createdAt: now,
      updatedAt: now,
    };
    await kvSet(`tryon:job:${jobId}`, job, JOB_TTL_SEC);
    return { job, fitReport };
  }

  try {
    const client = getLiveClothsyClient();
    let activeGarmentRef = resolvedGarment.garmentRef;
    let created: Awaited<ReturnType<typeof client.tryons.create>>;
    try {
      created = await client.tryons.create({
        person: chainedPerson.personRef,
        garment: activeGarmentRef,
        title: titleHint,
        consent: true,
        idempotencyKey,
      });
    } catch (firstErr) {
      if (firstErr instanceof ClothsyError && firstErr.code === "INVALID_IMAGE_ID") {
        await kvDel(`clothsy:garment-id:${resolvedGarment.garmentHash}`);
        const freshGarment = await resolveGarmentForClothsy(
          product,
          input.customGarment?.imageBytes,
          input.requestOrigin,
          true
        );
        activeGarmentRef = freshGarment.garmentRef;
        created = await client.tryons.create({
          person: chainedPerson.personRef,
          garment: activeGarmentRef,
          title: titleHint,
          consent: true,
          idempotencyKey: `${idempotencyKey}-r1`.slice(0, 128),
        });
      } else {
        throw firstErr;
      }
    }

    const job: TryOnJobRecord = {
      id: created.id,
      clothsyId: created.id,
      status: "pending",
      cached: false,
      mockMode: false,
      productId: product.id,
      chosenSize,
      fitPreference,
      colorVariant: input.colorVariant,
      cacheKey,
      personImageId: input.personImageId,
      resultUrl: null,
      aiLabel: {
        notice: "AI-generated virtual try-on preview (Clothsy AI)",
        iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
      },
      createdAt: now,
      updatedAt: now,
    };
    await kvSet(`tryon:job:${created.id}`, job, JOB_TTL_SEC);
    return { job, fitReport };
  } catch (err) {
    if (err instanceof ClothsyError && err.code === "INVALID_IMAGE_ID") {
      await kvDel(`clothsy:garment-id:${resolvedGarment.garmentHash}`);
      if (input.personHash) {
        await kvDel(`clothsy:person-id:${input.personHash}`);
      }
    }
    throw mapClothsyError(err, "tryon_create");
  }
}

/** Speed Feature: Fires 2 outfit try-ons in parallel (~20s total instead of ~40s sequential). */
export async function createParallelCompareJobs(params: {
  baseInput: Omit<CreateTryOnInput, "productId" | "customGarment" | "idempotencyKey">;
  productIdA: string;
  productIdB: string;
}): Promise<{ lookA: CreateTryOnResponse; lookB: CreateTryOnResponse }> {
  const [lookA, lookB] = await Promise.all([
    createTryOnJob({ ...params.baseInput, productId: params.productIdA }),
    createTryOnJob({ ...params.baseInput, productId: params.productIdB }),
  ]);
  return { lookA, lookB };
}

export async function getTryOnJobStatus(jobId: string): Promise<TryOnJobRecord | null> {
  return coalesceInFlight(`poll:${jobId}`, async () => {
    const job = await kvGet<TryOnJobRecord>(`tryon:job:${jobId}`);
    if (!job) {
      if (jobId.startsWith("mock_tryon_")) {
        const now = new Date().toISOString();
        return {
          id: jobId,
          status: "success",
          cached: false,
          mockMode: true,
          productId: "utility-jacket-green",
          chosenSize: "M",
          fitPreference: "regular",
          personImageId: "img_mock_stateless",
          resultUrl: "/products/utility-jacket-green.jpg",
          aiLabel: {
            notice: "AI-generated virtual try-on preview (Clothsy AI)",
            iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
          },
          latencyMs: 900,
          createdAt: now,
          updatedAt: now,
        };
      }

      // Stateless serverless fallback (AWS Amplify Lambda instance B polling a live Clothsy job started on instance A)
      const { mockMode } = getServerConfig();
      if (!mockMode && !jobId.startsWith("cache_") && !jobId.startsWith("oos_")) {
        try {
          const client = getLiveClothsyClient();
          const remote = await client.tryons.retrieve(jobId);
          const now = new Date().toISOString();
          return {
            id: jobId,
            clothsyId: jobId,
            status: remote.status === "success" ? "success" : remote.status === "failed" ? "failed" : "pending",
            cached: false,
            mockMode: false,
            productId: "live-stateless",
            chosenSize: "M",
            fitPreference: "regular",
            resultUrl: remote.status === "success" ? remote.resultUrl ?? null : null,
            clothsyResultUrl: remote.status === "success" ? remote.resultUrl ?? undefined : undefined,
            message: remote.status === "failed" ? remote.message ?? "Try-on failed." : undefined,
            aiLabel: {
              notice: "AI-generated virtual try-on preview (Clothsy AI)",
              iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia",
            },
            createdAt: now,
            updatedAt: now,
          };
        } catch (err) {
          throw mapClothsyError(err, "tryon_poll");
        }
      }
      return null;
    }

    if (job.status === "success" || job.status === "failed" || job.status === "blocked_out_of_stock") {
      return job;
    }

  const elapsedMs = Date.now() - new Date(job.createdAt).getTime();

  if (job.mockMode) {
    if (elapsedMs < MOCK_READY_MS) {
      return job;
    }
    const rawBytes = buildMinimalValidJpegBuffer();
    const stored = await putRawMedia(`tryons/${job.cacheKey ?? job.id}.jpg`, rawBytes, "image/jpeg");
    const completed: TryOnJobRecord = {
      ...job,
      status: "success",
      resultUrl: stored.url,
      rawMediaKey: stored.key,
      latencyMs: elapsedMs,
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`tryon:job:${job.id}`, completed, JOB_TTL_SEC);
    if (job.cacheKey) {
      await kvSet(
        `tryon:result:${job.cacheKey}`,
        { resultUrl: stored.url, rawMediaKey: stored.key },
        RESULT_CACHE_TTL_SEC
      );
    }
    await recordTryOnMetric({ latencyMs: elapsedMs, cached: false });
    void warmUp3DWorker();
    return completed;
  }

  try {
    const client = getLiveClothsyClient();
    const remote = await client.tryons.retrieve(job.clothsyId ?? job.id);

    if (remote.status === "pending") {
      return job;
    }

    if (remote.status === "failed") {
      const failedJob: TryOnJobRecord = {
        ...job,
        status: "failed",
        resultUrl: null,
        message: remote.message ?? "Try-on did not finish. Your Clothsy credit was automatically refunded.",
        updatedAt: new Date().toISOString(),
      };
      await kvSet(`tryon:job:${job.id}`, failedJob, JOB_TTL_SEC);
      return failedJob;
    }

    // Download exact raw bytes so IPTC XMP AI provenance metadata survives intact
    let finalUrl = remote.resultUrl ?? "";
    let rawMediaKey: string | undefined;

    if (remote.resultUrl) {
      try {
        const imgRes = await fetch(remote.resultUrl, { signal: AbortSignal.timeout(15_000) });
        if (imgRes.ok) {
          const buf = Buffer.from(await imgRes.arrayBuffer());
          const contentType = imgRes.headers.get("content-type") ?? "image/jpeg";
          const ext = contentType.includes("png") ? "png" : "jpg";
          const stored = await putRawMedia(
            `tryons/${job.cacheKey ?? job.id}.${ext}`,
            buf,
            contentType
          );
          if (getServerConfig().r2.enabled || !isServerlessRuntime()) {
            finalUrl = stored.url;
          }
          rawMediaKey = stored.key;
        }
      } catch {
        // Keep Clothsy's direct 24h resultUrl if mirror download transiently fails
      }
    }

    const completed: TryOnJobRecord = {
      ...job,
      status: "success",
      resultUrl: finalUrl,
      clothsyResultUrl: remote.resultUrl ?? undefined,
      rawMediaKey,
      latencyMs: elapsedMs,
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`tryon:job:${job.id}`, completed, JOB_TTL_SEC);
    if (job.cacheKey && finalUrl) {
      await kvSet(
        `tryon:result:${job.cacheKey}`,
        {
          resultUrl: finalUrl,
          rawMediaKey: rawMediaKey ?? "",
          clothsyResultUrl: remote.resultUrl ?? undefined,
        },
        RESULT_CACHE_TTL_SEC
      );
    }
    await recordTryOnMetric({ latencyMs: elapsedMs, cached: false });
    // Silent speed booster: wake sleeping Modal 3D GPU right when 2D finishes!
    void warmUp3DWorker();
    return completed;
  } catch (err) {
    throw mapClothsyError(err, "tryon_poll");
  }
  });
}

export async function verifyLiveClothsyKeyZeroCost(): Promise<{
  keyConfigured: boolean;
  valid: boolean;
  credits: number | null;
  checkedAt: string;
  error?: string;
}> {
  const { clothsyKeyConfigured } = getServerConfig();
  if (!clothsyKeyConfigured) {
    return {
      keyConfigured: false,
      valid: false,
      credits: null,
      checkedAt: new Date().toISOString(),
      error: "CLOTHSY_API_KEY is not set in environment.",
    };
  }

  const cacheKey = "clothsy:key:verify:v1";
  const cached = await kvGet<{
    keyConfigured: boolean;
    valid: boolean;
    credits: number | null;
    checkedAt: string;
    error?: string;
  }>(cacheKey);
  if (cached) return cached;

  try {
    const client = getLiveClothsyClient();
    const credits = await client.account.credits();
    const result = {
      keyConfigured: true,
      valid: true,
      credits,
      checkedAt: new Date().toISOString(),
    };
    await kvSet(cacheKey, result, 60);
    return result;
  } catch (err) {
    const mapped = mapClothsyError(err);
    const result = {
      keyConfigured: true,
      valid: false,
      credits: null,
      checkedAt: new Date().toISOString(),
      error: mapped.message,
    };
    await kvSet(cacheKey, result, 20);
    return result;
  }
}

export async function getAccountCredits(): Promise<{
  credits: number | null;
  mockMode: boolean;
  liveKeyValid?: boolean;
  liveCreditsRemaining?: number | null;
}> {
  const { mockMode, clothsyKeyConfigured } = getServerConfig();
  if (mockMode || !clothsyKeyConfigured) {
    let liveKeyValid = false;
    let liveCreditsRemaining: number | null = null;
    if (clothsyKeyConfigured) {
      const check = await verifyLiveClothsyKeyZeroCost();
      liveKeyValid = check.valid;
      liveCreditsRemaining = check.credits;
    }
    return {
      credits: 100,
      mockMode: true,
      liveKeyValid,
      liveCreditsRemaining,
    };
  }
  try {
    const client = getLiveClothsyClient();
    const credits = await client.account.credits();
    return {
      credits,
      mockMode: false,
      liveKeyValid: true,
      liveCreditsRemaining: credits,
    };
  } catch (err) {
    throw mapClothsyError(err, "account_credits");
  }
}
