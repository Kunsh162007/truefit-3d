import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie, AuthError, registerUser } from "@/lib/auth";
import { checkRateLimit, getClientIp, verifySameOrigin } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }
  const rl = checkRateLimit({ key: `reg:${getClientIp(req)}`, limit: 15, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many sign-up attempts.", code: "RATE_LIMITED" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as { name?: string; email?: string; password?: string };
    const user = await registerUser({
      name: body.name ?? "",
      email: body.email ?? "",
      password: body.password ?? "",
    });
    const res = NextResponse.json({ user, profile: null }, { status: 201 });
    return attachSessionCookie(res, user);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: "Registration failed.", code: "AUTH_ERROR" }, { status: 400 });
  }
}
