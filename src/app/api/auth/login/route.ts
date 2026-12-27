import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie, AuthError, loginUser } from "@/lib/auth";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }
  const rl = checkRateLimit({ key: `login:${getClientIp(req)}`, limit: 25, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many login attempts.", code: "RATE_LIMITED" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const { user, profile } = await loginUser({
      email: body.email ?? "",
      password: body.password ?? "",
    });
    const res = NextResponse.json({ user, profile });
    return attachSessionCookie(res, user);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: "Sign in failed.", code: "AUTH_ERROR" }, { status: 400 });
  }
}
