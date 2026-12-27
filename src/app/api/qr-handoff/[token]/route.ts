import { NextRequest, NextResponse } from "next/server";
import { kvGet, kvSet } from "@/lib/cache";
import { BodyMeasurementsCm, FitPreference, QrHandoffSession } from "@/types/truefit";

const QR_TTL_SECONDS = 5 * 60;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const session = await kvGet<QrHandoffSession>(`qr:${token}`);
  if (!session) {
    return NextResponse.json({ error: "QR handoff link expired or invalid.", code: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ session });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const existing = await kvGet<QrHandoffSession>(`qr:${token}`);
  if (!existing) {
    return NextResponse.json({ error: "QR handoff link expired or invalid.", code: "NOT_FOUND" }, { status: 404 });
  }

  const body = (await req.json()) as {
    personImageId?: string;
    imageDataUrl?: string;
    heightCm?: number;
    fitPreference?: FitPreference;
    body?: BodyMeasurementsCm;
  };

  if (!body.personImageId && !body.imageDataUrl) {
    return NextResponse.json(
      { error: "Provide personImageId or imageDataUrl from phone upload.", code: "MISSING_PHOTO" },
      { status: 400 }
    );
  }

  const updated: QrHandoffSession = {
    ...existing,
    status: "ready",
    personImageId: body.personImageId,
    imageDataUrl: body.imageDataUrl,
    heightCm: body.heightCm,
    fitPreference: body.fitPreference,
    body: body.body,
  };

  await kvSet(`qr:${token}`, updated, QR_TTL_SECONDS);
  return NextResponse.json({ session: updated });
}
