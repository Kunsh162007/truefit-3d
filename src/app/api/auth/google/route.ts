import { NextRequest, NextResponse } from "next/server";
import { AuthError, attachSessionCookie, signInWithGoogleAccount } from "@/lib/auth";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }

  const rl = checkRateLimit({
    key: `auth-google:${getClientIp(req)}`,
    limit: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a minute.", code: "RATE_LIMITED" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  try {
    const body = (await req.json()) as {
      idToken?: string;
      accessToken?: string;
    };

    const { user, profile } = await signInWithGoogleAccount({
      idToken: body.idToken,
      accessToken: body.accessToken,
    });

    const res = NextResponse.json({ user, profile });
    return attachSessionCookie(res, user);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Google Sign-In failed.", code: "GOOGLE_AUTH_FAILED" },
      { status: 500 }
    );
  }
}
