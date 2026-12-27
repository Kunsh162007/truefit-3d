import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX_EXTERNAL_IMAGE_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

export class ExternalImageError extends Error {
  status: number;
  code: string;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (!normalized) return true;

  if (net.isIPv4(normalized)) {
    const [a, b] = normalized.split(".").map((n) => Number(n));
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }
    if (normalized.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    return false;
  }

  return true;
}

export function detectImageMimeType(bytes: Buffer): "image/jpeg" | "image/png" | null {
  if (bytes.length < 8) return null;
  // JPEG magic bytes: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

/** Validates HTTPS URL structure synchronously before DNS lookup (unit-test friendly & SSRF safe). */
export function assertSafeHttpsImageUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Please paste a valid HTTPS image URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Only direct HTTPS image links are allowed.");
  }
  if (parsed.port && parsed.port !== "443") {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Custom ports are not allowed on image links.");
  }
  if (parsed.username || parsed.password) {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Image links cannot include login credentials.");
  }

  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Local or private hostnames are blocked.");
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new ExternalImageError("INVALID_IMAGE_URL", "Private IP addresses are blocked.");
  }

  return parsed;
}

/**
 * Resolves DNS, prevents SSRF redirects, enforces <= 4 MB limit, and verifies JPEG/PNG magic bytes.
 */
export async function validateAndFetchExternalGarmentImage(rawUrl: string): Promise<{
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png";
  normalizedUrl: string;
}> {
  const parsed = assertSafeHttpsImageUrl(rawUrl);

  if (!net.isIP(parsed.hostname)) {
    let records: Array<{ address: string }>;
    try {
      records = await lookup(parsed.hostname, { all: true });
    } catch {
      throw new ExternalImageError("IMAGE_DOWNLOAD_FAILED", "Could not look up that image domain.");
    }
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new ExternalImageError("INVALID_IMAGE_URL", "Target image resolves to a private network address.");
    }
  }

  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: "image/jpeg,image/png",
      },
    });
  } catch {
    throw new ExternalImageError(
      "IMAGE_DOWNLOAD_FAILED",
      "That URL could not be downloaded cleanly (redirects or slow links are blocked). Try uploading the .jpg/.png file directly."
    );
  }

  if (!response.ok) {
    throw new ExternalImageError(
      "IMAGE_DOWNLOAD_FAILED",
      `Image URL returned HTTP ${response.status}. Make sure it is a direct public .jpg or .png link.`
    );
  }

  const contentLenHeader = response.headers.get("content-length");
  if (contentLenHeader && Number(contentLenHeader) > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new ExternalImageError("IMAGE_TOO_LARGE", "Custom garment image must be 4 MB or smaller.", 413);
  }

  const arrayBuf = await response.arrayBuffer();
  const bytes = Buffer.from(arrayBuf);
  if (bytes.length > MAX_EXTERNAL_IMAGE_BYTES) {
    throw new ExternalImageError("IMAGE_TOO_LARGE", "Custom garment image must be 4 MB or smaller.", 413);
  }

  const contentType = detectImageMimeType(bytes);
  if (!contentType) {
    throw new ExternalImageError(
      "UNSUPPORTED_IMAGE",
      "That link did not return a valid JPEG or PNG file (WebP/HTML pages are rejected)."
    );
  }

  return {
    bytes,
    contentType,
    normalizedUrl: parsed.toString(),
  };
}
