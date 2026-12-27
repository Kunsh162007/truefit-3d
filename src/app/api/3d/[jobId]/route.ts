import { NextRequest, NextResponse } from "next/server";
import { getThreeDJobStatus } from "@/lib/threeDService";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const job = await getThreeDJobStatus(jobId);
  if (!job) {
    return NextResponse.json({ error: "3D job not found", code: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ job });
}
