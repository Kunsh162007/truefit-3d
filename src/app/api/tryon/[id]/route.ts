import { NextRequest, NextResponse } from "next/server";
import { ClothsyServiceError, getTryOnJobStatus } from "@/lib/clothsyService";

export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const job = await getTryOnJobStatus(id);
    if (!job) {
      return NextResponse.json({ error: "Try-on job not found", code: "NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ job });
  } catch (err) {
    if (err instanceof ClothsyServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code, retryAfter: err.retryAfter },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Polling failed", code: "POLL_ERROR" },
      { status: 500 }
    );
  }
}
