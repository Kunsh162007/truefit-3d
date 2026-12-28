import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { ClothsyServiceError, createTryOnJob } from "@/lib/clothsyService";
import { resolveRequestOrigin } from "@/lib/config";
import {
  FREE_GUEST_TRYON_LIMIT,
  attachGuestQuotaCookie,
  checkAndConsumeGuestTryOn,
  getGuestTryOnQuota,
} from "@/lib/guestQuota";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/rateLimit";
import {
  BodyMeasurementsCm,
  CustomGarmentMeasurements,
  FitPreference,
  GarmentCategory,
  PhotoValidationResult,
  SizeCode,
} from "@/types/truefit";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  const rl = checkRateLimit({
    key: `tryon:${session?.sub ?? getClientIp(req)}`,
    limit: session ? 30 : 12,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many try-ons started. Please wait a moment.", code: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let payload: {
      consent?: boolean;
      personImageId?: string;
      personHash?: string;
      productId?: string;
      fitPreference?: FitPreference;
      requestedSize?: SizeCode;
      colorVariant?: string;
      body?: BodyMeasurementsCm;
      poseValidation?: PhotoValidationResult;
      forceOutOfStockOverride?: boolean;
      idempotencyKey?: string;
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
    };

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const garmentFile = form.get("customGarmentFile");
      const metaRaw = form.get("payload");
      const parsedMeta =
        typeof metaRaw === "string" && metaRaw.trim()
          ? (JSON.parse(metaRaw) as typeof payload)
          : {};
      payload = parsedMeta;
      if (garmentFile instanceof File && payload.customGarment) {
        payload.customGarment.imageBytes = Buffer.from(await garmentFile.arrayBuffer());
      }
    } else {
      payload = (await req.json()) as typeof payload;
    }

    const itemKey =
      payload.productId ||
      `custom:${(payload.customGarment?.title || "outfit").trim().toLowerCase()}`;

    if (!session) {
      const preQuota = await getGuestTryOnQuota(req);
      if (!preQuota.triedItems.includes(itemKey) && preQuota.used >= FREE_GUEST_TRYON_LIMIT) {
        return NextResponse.json(
          {
            error: `Free trial limit reached (${FREE_GUEST_TRYON_LIMIT} outfits). Sign in with Google to continue trying on more clothes.`,
            code: "SIGNIN_REQUIRED_TRYON_LIMIT",
            guestQuota: preQuota,
          },
          { status: 401 }
        );
      }
    }

    const res = await createTryOnJob({
      consent: payload.consent === true,
      personImageId: payload.personImageId ?? "",
      personHash: payload.personHash,
      productId: payload.productId,
      fitPreference: payload.fitPreference,
      requestedSize: payload.requestedSize,
      colorVariant: payload.colorVariant,
      body: payload.body,
      poseValidation: payload.poseValidation,
      forceOutOfStockOverride: payload.forceOutOfStockOverride,
      idempotencyKey: payload.idempotencyKey,
      requestOrigin: resolveRequestOrigin(req),
      previousTryOnId: payload.previousTryOnId,
      previousClothsyResultUrl: payload.previousClothsyResultUrl,
      isLayeredOuterwear: payload.isLayeredOuterwear,
      customGarment: payload.customGarment,
    });

    if (!session && res.job.status !== "blocked_out_of_stock") {
      const consumed = await checkAndConsumeGuestTryOn(req, itemKey);
      const nextRes = NextResponse.json(
        { ...res, guestQuota: { used: consumed.used, limit: consumed.limit, remaining: consumed.remaining, triedItems: consumed.triedItems } },
        { status: 202 }
      );
      return attachGuestQuotaCookie(nextRes, consumed.cookieValue);
    }

    return NextResponse.json(res, {
      status: res.job.status === "blocked_out_of_stock" ? 200 : 202,
    });
  } catch (err) {
    if (err instanceof ClothsyServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryAfter: err.retryAfter },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not start try-on", code: "TRYON_ERROR" },
      { status: 500 }
    );
  }
}
