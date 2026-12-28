import { NextRequest, NextResponse } from "next/server";
import {
  clearUserProfileSync,
  getSessionFromRequest,
  getUserProfileSync,
  saveUserProfileSync,
} from "@/lib/auth";
import { getGuestTryOnQuota } from "@/lib/guestQuota";
import { BodyMeasurementsCm, FitPreference, TryOnHistoryItem } from "@/types/truefit";

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  const googleClientIdConfigured = Boolean(
    (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || "").trim()
  );
  const guestQuota = await getGuestTryOnQuota(req);

  if (!session) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      profile: null,
      guestQuota,
      googleClientIdConfigured,
    });
  }
  const profile = await getUserProfileSync(session.sub);
  return NextResponse.json({
    authenticated: true,
    user: {
      id: session.sub,
      name: session.name,
      email: session.email,
      role: session.role,
      avatarUrl: session.avatarUrl,
      authProvider: session.authProvider,
    },
    profile,
    guestQuota,
    googleClientIdConfigured,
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
    appendSearch?: string;
    clearSearches?: boolean;
  };

  const profile = await saveUserProfileSync({
    userId: session.sub,
    savedHeightCm: body.savedHeightCm,
    savedFitPreference: body.savedFitPreference,
    savedPersonImageId: body.savedPersonImageId,
    savedBody: body.savedBody,
    appendHistory: body.appendHistory,
    appendSearch: body.appendSearch,
    clearSearches: body.clearSearches,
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
