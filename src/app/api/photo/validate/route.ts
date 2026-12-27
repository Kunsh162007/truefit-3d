import { NextRequest, NextResponse } from "next/server";
import { extractBodyMeasurements, validateStandingPhoto } from "@/lib/bodyMath";
import { recordCreditSaved } from "@/lib/insights";
import { DepthRatios, PoseLandmark } from "@/types/truefit";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      poseCount?: number;
      landmarks?: PoseLandmark[];
      worldLandmarks?: PoseLandmark[];
      imageWidth?: number;
      imageHeight?: number;
      fileSizeBytes?: number;
      meanLuma?: number;
      meanRgb?: { r: number; g: number; b: number };
      upperClothingMaskWidthRatio?: number;
      heightCm?: number;
      chestMaskWidthFrac?: number;
      waistMaskWidthFrac?: number;
      depthRatios?: DepthRatios;
    };

    const validation = validateStandingPhoto({
      poseCount: body.poseCount ?? 0,
      landmarks: body.landmarks ?? [],
      worldLandmarks: body.worldLandmarks,
      imageWidth: body.imageWidth ?? 0,
      imageHeight: body.imageHeight ?? 0,
      fileSizeBytes: body.fileSizeBytes,
      meanLuma: body.meanLuma,
      meanRgb: body.meanRgb,
      upperClothingMaskWidthRatio: body.upperClothingMaskWidthRatio,
    });

    if (!validation.allowed) {
      if (validation.code === "SELFIE_BLOCKED") {
        await recordCreditSaved("selfie_blocked");
      }
      return NextResponse.json({ validation, body: null }, { status: 422 });
    }

    const measurements =
      body.heightCm && body.landmarks
        ? extractBodyMeasurements({
            heightCm: body.heightCm,
            landmarks: body.landmarks,
            worldLandmarks: body.worldLandmarks,
            chestMaskWidthFrac: body.chestMaskWidthFrac,
            waistMaskWidthFrac: body.waistMaskWidthFrac,
            depthRatios: body.depthRatios,
          })
        : null;

    return NextResponse.json({ validation, body: measurements });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request JSON", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }
}
