import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Demo login is disabled. Please sign in with Google.", code: "DEMO_DISABLED" },
    { status: 410 }
  );
}
