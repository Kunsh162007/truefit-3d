import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { kvSet } from "@/lib/cache";
import { getServerConfig } from "@/lib/config";
import { QrHandoffSession } from "@/types/truefit";

const QR_TTL_SECONDS = 5 * 60;

export async function POST() {
  const token = randomUUID().replace(/-/g, "").slice(0, 16);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + QR_TTL_SECONDS * 1000).toISOString();

  const session: QrHandoffSession = {
    token,
    status: "waiting",
    createdAt: now.toISOString(),
    expiresAt,
  };

  await kvSet(`qr:${token}`, session, QR_TTL_SECONDS);

  const { appUrl } = getServerConfig();
  return NextResponse.json(
    {
      token,
      expiresAt,
      mobileCaptureUrl: `${appUrl}/mobile-snap/${token}`,
    },
    { status: 201 }
  );
}
