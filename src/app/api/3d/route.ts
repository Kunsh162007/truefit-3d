import { NextRequest, NextResponse } from "next/server";
import { getTryOnJobStatus } from "@/lib/clothsyService";
import { startThreeDGeneration } from "@/lib/threeDService";
import { ThreeDMode } from "@/types/truefit";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      tryOnId?: string;
      imageUrl?: string;
      mode?: ThreeDMode;
    };

    let sourceImageUrl = body.imageUrl;
    let rawMediaKey: string | undefined;

    if (body.tryOnId) {
      const tryon = await getTryOnJobStatus(body.tryOnId);
      if (tryon && tryon.status === "success" && tryon.resultUrl) {
        sourceImageUrl = tryon.resultUrl;
        rawMediaKey = tryon.rawMediaKey;
      } else if (!sourceImageUrl) {
        return NextResponse.json(
          { error: "Try-on image is not ready for 3D conversion yet.", code: "TRYON_NOT_READY" },
          { status: 400 }
        );
      }
    }

    if (!sourceImageUrl) {
      return NextResponse.json(
        { error: "Provide tryOnId or source imageUrl.", code: "MISSING_SOURCE_IMAGE" },
        { status: 400 }
      );
    }

    const job = await startThreeDGeneration({
      sourceImageUrl,
      rawMediaKey,
      mode: body.mode === "fast" ? "fast" : "hd",
    });

    return NextResponse.json({ job }, { status: job.status === "failed" ? 502 : 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate 3D view", code: "THREED_ERROR" },
      { status: 500 }
    );
  }
}
