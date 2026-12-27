import { NextRequest, NextResponse } from "next/server";
import { kvGet } from "@/lib/cache";
import { FriendPoll } from "@/types/truefit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await context.params;
  const poll = await kvGet<FriendPoll>(`poll:${pollId}`);
  if (!poll) {
    return NextResponse.json({ error: "Poll not found", code: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ poll });
}
