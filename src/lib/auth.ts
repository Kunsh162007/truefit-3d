import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { kvDel, kvGet, kvSet } from "@/lib/cache";
import {
  AuthProfileSync,
  AuthRole,
  AuthUser,
  BodyMeasurementsCm,
  FitPreference,
  TryOnHistoryItem,
} from "@/types/truefit";

export const SESSION_COOKIE_NAME = "truefit_session";
const SESSION_MAX_AGE_SEC = 7 * 24 * 3600;
const USER_TTL_SEC = 30 * 24 * 3600;

interface StoredUserRecord extends AuthUser {
  passwordHash: string; // `${salt}:${hexHash}`
}

export interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  role: AuthRole;
  avatarUrl?: string;
  authProvider?: "email" | "google";
  exp: number;
}

export function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.AUTH_SESSION_SECRET?.trim() ||
    "truefit3d-dev-local-hmac-secret-change-in-production"
  );
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

function base64UrlDecode(b64: string): string {
  return Buffer.from(b64, "base64url").toString("utf8");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hexHash] = stored.split(":");
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, "hex");
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function signSessionToken(user: AuthUser): string {
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl,
    authProvider: user.authProvider,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  const expectedSig = createHmac("sha256", getAuthSecret())
    .update(encodedPayload)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as SessionPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function attachSessionCookie(res: NextResponse, user: AuthUser): NextResponse {
  const token = signSessionToken(user);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE_SEC,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
  return res;
}

export function getSessionFromRequest(req: NextRequest): SessionPayload | null {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export class AuthError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
  role?: AuthRole;
}): Promise<AuthUser> {
  const email = normalizeEmail(params.email);
  const name = params.name.trim();
  if (!name || name.length < 2) {
    throw new AuthError(400, "INVALID_NAME", "Please enter your name (at least 2 characters).");
  }
  if (!email.includes("@") || email.length < 5) {
    throw new AuthError(400, "INVALID_EMAIL", "Please enter a valid email address.");
  }
  if (!params.password || params.password.length < 6) {
    throw new AuthError(400, "WEAK_PASSWORD", "Password must be at least 6 characters.");
  }

  const existing = await kvGet<StoredUserRecord>(`auth:user:email:${email}`);
  if (existing) {
    throw new AuthError(409, "EMAIL_EXISTS", "An account with this email already exists.");
  }

  const user: AuthUser = {
    id: `usr_${randomUUID()}`,
    name,
    email,
    role: params.role ?? "shopper",
    createdAt: new Date().toISOString(),
  };

  const record: StoredUserRecord = {
    ...user,
    passwordHash: hashPassword(params.password),
  };

  await kvSet(`auth:user:email:${email}`, record, USER_TTL_SEC);
  await kvSet(`auth:user:id:${user.id}`, record, USER_TTL_SEC);
  return user;
}

export async function loginUser(params: {
  email: string;
  password: string;
}): Promise<{ user: AuthUser; profile: AuthProfileSync | null }> {
  const email = normalizeEmail(params.email);
  const record = await kvGet<StoredUserRecord>(`auth:user:email:${email}`);
  if (!record || !verifyPassword(params.password, record.passwordHash)) {
    throw new AuthError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
  }

  const user: AuthUser = {
    id: record.id,
    name: record.name,
    email: record.email,
    role: record.role,
    createdAt: record.createdAt,
  };
  const profile = await getUserProfileSync(user.id);
  return { user, profile };
}

function formatGoogleDisplayName(rawName: string | undefined, email: string): string {
  if (rawName && rawName.trim().length >= 2) {
    return rawName.trim();
  }
  const localPart = email.split("@")[0] ?? "Shopper";
  const cleaned = localPart.replace(/[._-]+/g, " ").replace(/\d+$/, "").trim() || localPart;
  return cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** Persists a Google-authenticated user record after token verification. */
export async function upsertGoogleUserRecord(params: {
  email: string;
  name?: string;
  picture?: string;
}): Promise<{ user: AuthUser; profile: AuthProfileSync | null }> {
  const verifiedEmail = normalizeEmail(params.email);
  if (!verifiedEmail.includes("@") || verifiedEmail.length < 5) {
    throw new AuthError(400, "INVALID_EMAIL", "Verified Google email address is required.");
  }
  const verifiedName = formatGoogleDisplayName(params.name, verifiedEmail);
  const verifiedPicture = params.picture;

  const existing = await kvGet<StoredUserRecord>(`auth:user:email:${verifiedEmail}`);
  if (existing) {
    const updatedRecord: StoredUserRecord = {
      ...existing,
      name: params.name?.trim() ? verifiedName : existing.name,
      avatarUrl: verifiedPicture ?? existing.avatarUrl,
      authProvider: "google",
    };
    await kvSet(`auth:user:email:${verifiedEmail}`, updatedRecord, USER_TTL_SEC);
    await kvSet(`auth:user:id:${updatedRecord.id}`, updatedRecord, USER_TTL_SEC);
    const user: AuthUser = {
      id: updatedRecord.id,
      name: updatedRecord.name,
      email: updatedRecord.email,
      role: updatedRecord.role,
      avatarUrl: updatedRecord.avatarUrl,
      authProvider: "google",
      createdAt: updatedRecord.createdAt,
    };
    return { user, profile: await getUserProfileSync(user.id) };
  }

  const user: AuthUser = {
    id: `usr_${randomUUID()}`,
    name: verifiedName,
    email: verifiedEmail,
    role: "shopper",
    avatarUrl: verifiedPicture,
    authProvider: "google",
    createdAt: new Date().toISOString(),
  };
  const record: StoredUserRecord = {
    ...user,
    passwordHash: hashPassword(randomUUID()),
  };
  await kvSet(`auth:user:email:${verifiedEmail}`, record, USER_TTL_SEC);
  await kvSet(`auth:user:id:${user.id}`, record, USER_TTL_SEC);
  return { user, profile: null };
}

/**
 * Strictly verifies a real Google OAuth `idToken` or `accessToken` against Google's OAuth2 endpoints.
 * Unverified raw emails are rejected so there is zero demo/spoofed Google login bypass.
 */
export async function signInWithGoogleAccount(params: {
  idToken?: string;
  accessToken?: string;
}): Promise<{ user: AuthUser; profile: AuthProfileSync | null }> {
  const configuredClientId = (
    process.env.GOOGLE_CLIENT_ID ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
    ""
  ).trim();

  const rawIdToken = params.idToken?.trim();
  const rawAccessToken = params.accessToken?.trim();

  if (rawIdToken) {
    const tokenRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(rawIdToken)}`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!tokenRes.ok) {
      throw new AuthError(401, "INVALID_GOOGLE_TOKEN", "Could not verify Google Sign-In token.");
    }
    const info = (await tokenRes.json()) as {
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      picture?: string;
      aud?: string;
    };
    if (!info.email || String(info.email_verified) !== "true") {
      throw new AuthError(401, "GOOGLE_EMAIL_UNVERIFIED", "Google account email is not verified.");
    }
    if (configuredClientId && info.aud !== configuredClientId) {
      throw new AuthError(401, "GOOGLE_CLIENT_MISMATCH", "Google OAuth client mismatch.");
    }
    return upsertGoogleUserRecord({
      email: info.email,
      name: info.name,
      picture: info.picture,
    });
  }

  if (rawAccessToken) {
    const [tokenInfoRes, userInfoRes] = await Promise.all([
      fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(rawAccessToken)}`,
        { signal: AbortSignal.timeout(8_000) }
      ),
      fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${rawAccessToken}` },
        signal: AbortSignal.timeout(8_000),
      }),
    ]);

    if (!tokenInfoRes.ok || !userInfoRes.ok) {
      throw new AuthError(401, "INVALID_GOOGLE_TOKEN", "Could not verify Google OAuth access token.");
    }

    const tokenInfo = (await tokenInfoRes.json()) as { aud?: string; azp?: string; email?: string };
    const userInfo = (await userInfoRes.json()) as {
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      picture?: string;
    };

    const email = userInfo.email || tokenInfo.email;
    if (!email || String(userInfo.email_verified) !== "true") {
      throw new AuthError(401, "GOOGLE_EMAIL_UNVERIFIED", "Google Gmail address is not verified.");
    }
    if (
      configuredClientId &&
      tokenInfo.aud !== configuredClientId &&
      tokenInfo.azp !== configuredClientId
    ) {
      throw new AuthError(401, "GOOGLE_CLIENT_MISMATCH", "Google OAuth client mismatch.");
    }

    return upsertGoogleUserRecord({
      email,
      name: userInfo.name,
      picture: userInfo.picture,
    });
  }

  throw new AuthError(
    400,
    "MISSING_GOOGLE_TOKEN",
    "Google authentication token is required. Please sign in through Google."
  );
}

export async function getUserProfileSync(userId: string): Promise<AuthProfileSync | null> {
  return kvGet<AuthProfileSync>(`auth:profile:${userId}`);
}

export async function saveUserProfileSync(params: {
  userId: string;
  savedHeightCm?: number;
  savedFitPreference?: FitPreference;
  savedPersonImageId?: string;
  savedBody?: BodyMeasurementsCm;
  appendHistory?: TryOnHistoryItem;
  appendSearch?: string;
  clearSearches?: boolean;
}): Promise<AuthProfileSync> {
  const existing = (await getUserProfileSync(params.userId)) ?? {
    userId: params.userId,
    history: [],
    recentSearches: [],
    updatedAt: new Date().toISOString(),
  };

  let history = existing.history;
  if (params.appendHistory) {
    history = [
      params.appendHistory,
      ...history.filter((h) => h.id !== params.appendHistory!.id),
    ].slice(0, 20);
  }

  let recentSearches = Array.isArray(existing.recentSearches) ? existing.recentSearches : [];
  if (params.clearSearches) {
    recentSearches = [];
  } else if (params.appendSearch && params.appendSearch.trim()) {
    const clean = params.appendSearch.trim().slice(0, 80);
    const lower = clean.toLowerCase();
    recentSearches = [
      clean,
      ...recentSearches.filter((q) => q.toLowerCase() !== lower),
    ].slice(0, 12);
  }

  const next: AuthProfileSync = {
    userId: params.userId,
    savedHeightCm: params.savedHeightCm ?? existing.savedHeightCm,
    savedFitPreference: params.savedFitPreference ?? existing.savedFitPreference,
    savedPersonImageId: params.savedPersonImageId ?? existing.savedPersonImageId,
    savedBody: params.savedBody ?? existing.savedBody,
    history,
    recentSearches,
    updatedAt: new Date().toISOString(),
  };

  await kvSet(`auth:profile:${params.userId}`, next, USER_TTL_SEC);
  return next;
}

export async function clearUserProfileSync(userId: string): Promise<void> {
  await kvDel(`auth:profile:${userId}`);
}
