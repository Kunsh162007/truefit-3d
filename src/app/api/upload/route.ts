import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { ClothsyServiceError, uploadShopperStandingPhoto } from "@/lib/clothsyService";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/rateLimit";
import { PhotoValidationResult } from "@/types/truefit";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }
  const session = getSessionFromRequest(req);
  const rl = checkRateLimit({
    key: `upload:${session?.sub ?? getClientIp(req)}`,
    limit: session ? 30 : 12,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many photo uploads. Wait a few seconds and retry.", code: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const form = await req.formData();
    const file = form.get("photo");
    const consentRaw = form.get("consent");
    const validationRaw = form.get("poseValidation");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a standing front photo in 'photo'.", code: "MISSING_PHOTO" },
        { status: 400 }
      );
    }

    const consent = consentRaw === "true" || consentRaw === "on" || consentRaw === "1";
    const forceFreshRaw = form.get("forceFresh");
    const forceFresh = forceFreshRaw === "true" || forceFreshRaw === "1";
    let poseValidation: PhotoValidationResult | undefined;
    if (typeof validationRaw === "string" && validationRaw.trim()) {
      try {
        poseValidation = JSON.parse(validationRaw) as PhotoValidationResult;
      } catch {
        // Ignore malformed validation JSON; clothsy upload checks still apply
      }
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await uploadShopperStandingPhoto({
      bytes,
      filename: file.name || "shopper.jpg",
      consent,
      poseValidation,
      forceFresh,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof ClothsyServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed", code: "UPLOAD_FAILED" },
      { status: 500 }
    );
  }
}
