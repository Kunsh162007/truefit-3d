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
  exp: number;
}

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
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

export async function getOrCreateDemoJudgeUser(): Promise<{
  user: AuthUser;
  profile: AuthProfileSync | null;
}> {
  const email = "judge@truefit3d.demo";
  const existing = await kvGet<StoredUserRecord>(`auth:user:email:${email}`);
  if (existing) {
    const user: AuthUser = {
      id: existing.id,
      name: existing.name,
      email: existing.email,
      role: existing.role,
      createdAt: existing.createdAt,
    };
    return { user, profile: await getUserProfileSync(user.id) };
  }

  const user = await registerUser({
    name: "Hackathon Judge",
    email,
    password: "judge-pass-verified",
    role: "owner",
  });
  return { user, profile: null };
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
}): Promise<AuthProfileSync> {
  const existing = (await getUserProfileSync(params.userId)) ?? {
    userId: params.userId,
    history: [],
    updatedAt: new Date().toISOString(),
  };

  let history = existing.history;
  if (params.appendHistory) {
    history = [
      params.appendHistory,
      ...history.filter((h) => h.id !== params.appendHistory!.id),
    ].slice(0, 20);
  }

  const next: AuthProfileSync = {
    userId: params.userId,
    savedHeightCm: params.savedHeightCm ?? existing.savedHeightCm,
    savedFitPreference: params.savedFitPreference ?? existing.savedFitPreference,
    savedPersonImageId: params.savedPersonImageId ?? existing.savedPersonImageId,
    savedBody: params.savedBody ?? existing.savedBody,
    history,
    updatedAt: new Date().toISOString(),
  };

  await kvSet(`auth:profile:${params.userId}`, next, USER_TTL_SEC);
  return next;
}

export async function clearUserProfileSync(userId: string): Promise<void> {
  await kvDel(`auth:profile:${userId}`);
}
