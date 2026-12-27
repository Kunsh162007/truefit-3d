import { NextRequest, NextResponse } from "next/server";
import { kvGet, kvSet } from "@/lib/cache";
import { FriendPoll } from "@/types/truefit";

const POLL_TTL_SECONDS = 7 * 24 * 3600;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await context.params;
  const poll = await kvGet<FriendPoll>(`poll:${pollId}`);
  if (!poll) {
    return NextResponse.json({ error: "Poll not found", code: "NOT_FOUND" }, { status: 404 });
  }

  const body = (await req.json()) as {
    choice?: "A" | "B";
    reactionTag?: string;
  };

  if (body.choice !== "A" && body.choice !== "B") {
    return NextResponse.json({ error: "Choice must be 'A' or 'B'.", code: "INVALID_CHOICE" }, { status: 400 });
  }

  if (body.choice === "A") poll.votesA += 1;
  else poll.votesB += 1;

  if (body.reactionTag && body.reactionTag.trim()) {
    poll.reactions.unshift({
      choice: body.choice,
      reactionTag: body.reactionTag.trim().slice(0, 40),
      createdAt: new Date().toISOString(),
    });
    poll.reactions = poll.reactions.slice(0, 20);
  }

  await kvSet(`poll:${pollId}`, poll, POLL_TTL_SECONDS);
  return NextResponse.json({ poll });
}
