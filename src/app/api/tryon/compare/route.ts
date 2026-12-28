import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { ClothsyServiceError, createParallelCompareJobs } from "@/lib/clothsyService";
import { resolveRequestOrigin } from "@/lib/config";
import {
  BodyMeasurementsCm,
  FitPreference,
  PhotoValidationResult,
  SizeCode,
} from "@/types/truefit";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in with Google to compare outfits.", code: "SIGNIN_REQUIRED_COMPARE" },
      { status: 401 }
    );
  }
  try {
    const body = (await req.json()) as {
      consent?: boolean;
      personImageId?: string;
      personHash?: string;
      productIdA?: string;
      productIdB?: string;
      fitPreference?: FitPreference;
      requestedSize?: SizeCode;
      body?: BodyMeasurementsCm;
      poseValidation?: PhotoValidationResult;
    };

    if (!body.productIdA || !body.productIdB) {
      return NextResponse.json(
        { error: "Both productIdA and productIdB are required to compare outfits.", code: "MISSING_PRODUCTS" },
        { status: 400 }
      );
    }

    const result = await createParallelCompareJobs({
      productIdA: body.productIdA,
      productIdB: body.productIdB,
      baseInput: {
        consent: body.consent === true,
        personImageId: body.personImageId ?? "",
        personHash: body.personHash,
        fitPreference: body.fitPreference,
        requestedSize: body.requestedSize,
        body: body.body,
        poseValidation: body.poseValidation,
        requestOrigin: resolveRequestOrigin(req),
      },
    });

    return NextResponse.json(result, { status: 202 });
  } catch (err) {
    if (err instanceof ClothsyServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryAfter: err.retryAfter },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Compare failed", code: "COMPARE_ERROR" },
      { status: 500 }
    );
  }
}
