import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie, getOrCreateDemoJudgeUser } from "@/lib/auth";
import { verifySameOrigin } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid request origin.", code: "FORBIDDEN" }, { status: 403 });
  }
  const { user, profile } = await getOrCreateDemoJudgeUser();
  const res = NextResponse.json({ user, profile });
  return attachSessionCookie(res, user);
}
