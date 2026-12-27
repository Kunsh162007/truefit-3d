import { NextResponse } from "next/server";
import { warmUp3DWorker } from "@/lib/threeDService";

export async function POST() {
  const result = await warmUp3DWorker();
  return NextResponse.json({ ok: true, ...result });
}
