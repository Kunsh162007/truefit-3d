import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getServerConfig } from "@/lib/config";

function resolveBlobDir(): string {
  const isServerless = Boolean(
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.AWS_EXECUTION_ENV ||
      process.env.VERCEL
  );
  return isServerless
    ? path.join(os.tmpdir(), "truefit3d-blobs")
    : path.join(process.cwd(), ".cache", "blobs");
}

const LOCAL_BLOB_DIR = resolveBlobDir();
// In-memory backup mirror for ultra-fast repeat reads & serverless warm instances
const MEMORY_BLOBS = new Map<string, { bytes: Buffer; contentType: string; etag: string }>();

function sanitizeKey(rawKey: string): string {
  return rawKey
    .replace(/^\/+/, "")
    .replace(/\.\./g, "")
    .replace(/[^a-zA-Z0-9._/-]/g, "_");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

async function uploadToCloudflareR2(
  cleanKey: string,
  bytes: Buffer,
  contentType: string
): Promise<string> {
  const { r2 } = getServerConfig();
  const host = `${r2.accountId}.r2.cloudflarestorage.com`;
  const endpoint = `https://${host}/${r2.bucketName}/${cleanKey}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(bytes);

  const canonicalUri = `/${r2.bucketName}/${cleanKey}`;
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${r2.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, "auto");
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${r2.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Cloudflare R2 upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return r2.publicBaseUrl ? `${r2.publicBaseUrl}/${cleanKey}` : endpoint;
}

export async function putRawMedia(
  key: string,
  bytes: Buffer,
  contentType: string
): Promise<{ key: string; url: string }> {
  const cleanKey = sanitizeKey(key);
  const etag = `"${sha256Hex(bytes).slice(0, 24)}"`;

  if (MEMORY_BLOBS.size > 150) {
    const first = MEMORY_BLOBS.keys().next().value;
    if (first) MEMORY_BLOBS.delete(first);
  }
  MEMORY_BLOBS.set(cleanKey, { bytes, contentType, etag });

  const { r2, appUrl } = getServerConfig();
  if (r2.enabled) {
    try {
      const publicUrl = await uploadToCloudflareR2(cleanKey, bytes, contentType);
      return { key: cleanKey, url: publicUrl };
    } catch {
      // Fallback to /tmp or local .cache/blobs
    }
  }

  try {
    const filePath = path.join(LOCAL_BLOB_DIR, cleanKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, bytes);
    await writeFile(`${filePath}.meta.json`, JSON.stringify({ contentType, etag }), "utf8");
  } catch {
    // Kept in MEMORY_BLOBS if disk write fails
  }

  return {
    key: cleanKey,
    url: `${appUrl}/api/media/${cleanKey}`,
  };
}

export async function getLocalRawMedia(
  key: string
): Promise<{ bytes: Buffer; contentType: string; etag: string } | null> {
  const cleanKey = sanitizeKey(key);
  const memHit = MEMORY_BLOBS.get(cleanKey);
  if (memHit) {
    return memHit;
  }

  const filePath = path.join(LOCAL_BLOB_DIR, cleanKey);
  const resolvedBase = path.resolve(LOCAL_BLOB_DIR);
  const resolvedTarget = path.resolve(filePath);
  if (!resolvedTarget.startsWith(resolvedBase)) {
    return null;
  }

  try {
    const bytes = await readFile(resolvedTarget);
    let contentType = "application/octet-stream";
    let etag = `"${sha256Hex(bytes).slice(0, 24)}"`;
    try {
      const metaRaw = await readFile(`${resolvedTarget}.meta.json`, "utf8");
      const meta = JSON.parse(metaRaw) as { contentType?: string; etag?: string };
      if (meta.contentType) contentType = meta.contentType;
      if (meta.etag) etag = meta.etag;
    } catch {
      if (cleanKey.endsWith(".glb")) contentType = "model/gltf-binary";
      else if (cleanKey.endsWith(".png")) contentType = "image/png";
      else if (cleanKey.endsWith(".jpg") || cleanKey.endsWith(".jpeg")) contentType = "image/jpeg";
    }
    const entry = { bytes, contentType, etag };
    MEMORY_BLOBS.set(cleanKey, entry);
    return entry;
  } catch {
    return null;
  }
}
