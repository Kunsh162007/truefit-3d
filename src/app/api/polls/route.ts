import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { kvSet } from "@/lib/cache";
import { resolveRequestOrigin } from "@/lib/config";
import { FriendPoll, SizeCode } from "@/types/truefit";

const POLL_TTL_SECONDS = 7 * 24 * 3600;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      lookA?: { label: string; productId: string; size: SizeCode; imageUrl: string };
      lookB?: { label: string; productId: string; size: SizeCode; imageUrl: string };
    };

    if (!body.lookA?.imageUrl || !body.lookB?.imageUrl) {
      return NextResponse.json(
        { error: "Two completed outfit previews (lookA & lookB) are required.", code: "MISSING_LOOKS" },
        { status: 400 }
      );
    }

    const pollId = randomUUID().replace(/-/g, "").slice(0, 12);
    const poll: FriendPoll = {
      pollId,
      createdAt: new Date().toISOString(),
      lookA: body.lookA,
      lookB: body.lookB,
      votesA: 0,
      votesB: 0,
      reactions: [],
    };

    await kvSet(`poll:${pollId}`, poll, POLL_TTL_SECONDS);
    const appUrl = resolveRequestOrigin(req);

    return NextResponse.json(
      {
        poll,
        shareUrl: `${appUrl}/poll/${pollId}`,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create poll", code: "POLL_ERROR" },
      { status: 400 }
    );
  }
}
