import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAuthSecret } from "@/lib/auth";
import { kvGet, kvSet } from "@/lib/cache";
import { getClientIp } from "@/lib/rateLimit";
import { GuestQuotaStatus } from "@/types/truefit";

export const FREE_GUEST_TRYON_LIMIT = 3;
export const GUEST_QUOTA_COOKIE_NAME = "truefit_guest_quota";
const GUEST_QUOTA_TTL_SEC = 7 * 24 * 3600;

function signGuestItems(items: string[]): string {
  const payload = Buffer.from(JSON.stringify({ items: items.slice(0, 10) }), "utf8").toString(
    "base64url"
  );
  const sig = createHmac("sha256", getAuthSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function parseGuestCookie(rawCookie: string | undefined): string[] {
  if (!rawCookie || !rawCookie.includes(".")) return [];
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return [];
  const [payload, sig] = parts;
  const expectedSig = createHmac("sha256", getAuthSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return [];
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      items?: unknown;
    };
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, 10);
  } catch {
    return [];
  }
}

export async function getGuestTryOnQuotaByKey(params: {
  ip: string;
  cookieHeaderValue?: string;
}): Promise<GuestQuotaStatus> {
  const cookieItems = parseGuestCookie(params.cookieHeaderValue);
  const kvItems = (await kvGet<string[]>(`quota:guest:${params.ip}`)) ?? [];
  const union = Array.from(new Set([...cookieItems, ...kvItems])).slice(0, 10);
  const used = union.length;
  return {
    used,
    limit: FREE_GUEST_TRYON_LIMIT,
    remaining: Math.max(0, FREE_GUEST_TRYON_LIMIT - used),
    triedItems: union,
  };
}

export async function consumeGuestTryOnByKey(params: {
  ip: string;
  cookieHeaderValue?: string;
  itemKey: string;
}): Promise<GuestQuotaStatus & { allowed: boolean; cookieValue: string }> {
  const cleanKey = params.itemKey.trim() || "custom";
  const current = await getGuestTryOnQuotaByKey({
    ip: params.ip,
    cookieHeaderValue: params.cookieHeaderValue,
  });

  if (current.triedItems.includes(cleanKey)) {
    return {
      ...current,
      allowed: true,
      cookieValue: signGuestItems(current.triedItems),
    };
  }

  if (current.used >= FREE_GUEST_TRYON_LIMIT) {
    return {
      ...current,
      allowed: false,
      cookieValue: signGuestItems(current.triedItems),
    };
  }

  const nextItems = [...current.triedItems, cleanKey].slice(0, 10);
  await kvSet(`quota:guest:${params.ip}`, nextItems, GUEST_QUOTA_TTL_SEC);
  const used = nextItems.length;
  return {
    used,
    limit: FREE_GUEST_TRYON_LIMIT,
    remaining: Math.max(0, FREE_GUEST_TRYON_LIMIT - used),
    triedItems: nextItems,
    allowed: true,
    cookieValue: signGuestItems(nextItems),
  };
}

export async function getGuestTryOnQuota(req: NextRequest): Promise<GuestQuotaStatus> {
  return getGuestTryOnQuotaByKey({
    ip: getClientIp(req),
    cookieHeaderValue: req.cookies.get(GUEST_QUOTA_COOKIE_NAME)?.value,
  });
}

export async function checkAndConsumeGuestTryOn(
  req: NextRequest,
  itemKey: string
): Promise<GuestQuotaStatus & { allowed: boolean; cookieValue: string }> {
  return consumeGuestTryOnByKey({
    ip: getClientIp(req),
    cookieHeaderValue: req.cookies.get(GUEST_QUOTA_COOKIE_NAME)?.value,
    itemKey,
  });
}

export function attachGuestQuotaCookie(res: NextResponse, cookieValue: string): NextResponse {
  res.cookies.set(GUEST_QUOTA_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: GUEST_QUOTA_TTL_SEC,
  });
  return res;
}
