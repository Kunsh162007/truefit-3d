import { NextRequest, NextResponse } from "next/server";
import {
  clearUserProfileSync,
  getSessionFromRequest,
  getUserProfileSync,
  saveUserProfileSync,
} from "@/lib/auth";
import { BodyMeasurementsCm, FitPreference, TryOnHistoryItem } from "@/types/truefit";

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null, profile: null });
  }
  const profile = await getUserProfileSync(session.sub);
  return NextResponse.json({
    authenticated: true,
    user: {
      id: session.sub,
      name: session.name,
      email: session.email,
      role: session.role,
    },
    profile,
  });
}

export async function PUT(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Sign in required to sync profile.", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = (await req.json()) as {
    savedHeightCm?: number;
    savedFitPreference?: FitPreference;
    savedPersonImageId?: string;
    savedBody?: BodyMeasurementsCm;
    appendHistory?: TryOnHistoryItem;
  };

  const profile = await saveUserProfileSync({
    userId: session.sub,
    savedHeightCm: body.savedHeightCm,
    savedFitPreference: body.savedFitPreference,
    savedPersonImageId: body.savedPersonImageId,
    savedBody: body.savedBody,
    appendHistory: body.appendHistory,
  });

  return NextResponse.json({ ok: true, profile });
}

export async function DELETE(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ ok: true });
  }
  await clearUserProfileSync(session.sub);
  return NextResponse.json({ ok: true });
}
