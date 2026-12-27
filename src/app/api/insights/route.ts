import { NextResponse } from "next/server";
import { getStoreOwnerInsights } from "@/lib/insights";

export async function GET() {
  const insights = await getStoreOwnerInsights();
  return NextResponse.json({ insights });
}
