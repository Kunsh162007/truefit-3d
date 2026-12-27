import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { ClothsyServiceError, createTryOnJob } from "@/lib/clothsyService";
import { resolveRequestOrigin } from "@/lib/config";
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
      customGarment: payload.customGarment,
    });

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
