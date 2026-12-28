import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { kvGet, kvSet } from "@/lib/cache";
import { getServerConfig } from "@/lib/config";
import { getLocalRawMedia, putRawMedia } from "@/lib/storage";
import { ThreeDJobRecord, ThreeDMode } from "@/types/truefit";

const THREE_D_TTL_SEC = 7 * 24 * 3600;
const THREE_D_DISCLOSURE =
  "360° interactive 3D sculpted preview textured with your generated try-on photo (back view is smoothly contoured from your outfit).";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Pure-JS JPEG/PNG dimension reader (zero native dependencies; AWS Lambda safe). */
function readImageDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  // PNG: signature 89 50 4E 47, IHDR width/height at offsets 16 and 20
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (width > 0 && height > 0) return { width, height };
  }
  // JPEG: SOI FF D8, scan for SOF0/SOF1/SOF2 (C0/C1/C2)
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) continue;
      if (offset + 2 > bytes.length) break;
      const segLen = bytes.readUInt16BE(offset);
      if (
        (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
        offset + 7 < bytes.length
      ) {
        const height = bytes.readUInt16BE(offset + 3);
        const width = bytes.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) return { width, height };
      }
      if (segLen < 2) break;
      offset += segLen;
    }
  }
  return null;
}

function sniffMime(bytes: Buffer): "image/jpeg" | "image/png" | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  return null;
}

/** Resolves the try-on image bytes from local storage, data URL, public disk, or HTTPS URL. */
async function resolveSourceImageBytes(params: {
  sourceImageUrl: string;
  rawMediaKey?: string;
}): Promise<{ bytes: Buffer; mimeType: "image/jpeg" | "image/png" } | null> {
  // 1. Direct local raw media key
  if (params.rawMediaKey) {
    const local = await getLocalRawMedia(params.rawMediaKey);
    if (local && local.bytes.length > 0) {
      const mime = sniffMime(local.bytes);
      if (mime) return { bytes: local.bytes, mimeType: mime };
    }
  }

  const url = params.sourceImageUrl.trim();
  if (!url) return null;

  // 2. Inline base64 data URL
  if (url.startsWith("data:image/")) {
    const comma = url.indexOf(",");
    if (comma > 0) {
      const bytes = Buffer.from(url.slice(comma + 1), "base64");
      const mime = sniffMime(bytes);
      if (mime) return { bytes, mimeType: mime };
    }
  }

  // 3. Same-origin or deployed /api/media/<key>
  const mediaPrefix = "/api/media/";
  const mediaIdx = url.indexOf(mediaPrefix);
  if (mediaIdx >= 0) {
    const mediaKey = decodeURIComponent(url.slice(mediaIdx + mediaPrefix.length).split("?")[0]);
    const local = await getLocalRawMedia(mediaKey);
    if (local && local.bytes.length > 0) {
      const mime = sniffMime(local.bytes);
      if (mime) return { bytes: local.bytes, mimeType: mime };
    }
  }

  // 4. Local public asset path (/products/...)
  if (url.startsWith("/") && !url.startsWith("/api/")) {
    try {
      const cleanRel = url.replace(/^\/+/, "").split("?")[0];
      const diskPath = path.join(process.cwd(), "public", cleanRel);
      const bytes = await readFile(diskPath);
      const mime = sniffMime(bytes);
      if (mime) return { bytes, mimeType: mime };
    } catch {
      // ignore missing file
    }
  }

  // 5. Public HTTPS URL (Clothsy 24h resultUrl, R2 CDN, or deployed Amplify URL) or localhost HTTP
  if (
    url.startsWith("https://") ||
    url.startsWith("http://localhost:") ||
    url.startsWith("http://127.0.0.1:")
  ) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (res.ok) {
        const bytes = Buffer.from(await res.arrayBuffer());
        const mime = sniffMime(bytes);
        if (mime) return { bytes, mimeType: mime };
      }
    } catch {
      // ignore fetch failure
    }
  }

  return null;
}

/** Compresses/deduplicates a glTF/GLB buffer using MIT @gltf-transform/core. */
export async function optimizeGlbBuffer(rawGlb: Buffer): Promise<Buffer> {
  const [{ NodeIO }, { dedup, prune }] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
  ]);
  const io = new NodeIO();
  const doc = await io.readBinary(new Uint8Array(rawGlb));
  await doc.transform(dedup(), prune());
  const compact = await io.writeBinary(doc);
  return Buffer.from(compact);
}

/**
 * Generates a watertight, photo-textured 3D sculpted full-body glTF 2.0 (.glb) model
 * from the try-on image (exact image aspect ratio + smooth cylindrical/anatomical relief curvature
 * on front and contoured back so spinning 360° displays the actual person wearing the outfit).
 */
export async function createMockGlbBuffer(
  imageBytes?: Buffer,
  mimeType?: "image/jpeg" | "image/png"
): Promise<Buffer> {
  const [{ Document, NodeIO }, { dedup, prune }] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
  ]);
  const doc = new Document();
  const buffer = doc.createBuffer("truefit-3d-buffer");

  const dims = imageBytes ? readImageDimensions(imageBytes) : null;
  const aspect = dims ? clamp(dims.width / Math.max(dims.height, 1), 0.45, 1.3) : 0.66;
  const height = 1.68;
  const width = height * aspect;

  // Smooth contoured grid for front and back shells
  const cols = 24;
  const rows = 36;
  const gridVerts = (cols + 1) * (rows + 1);
  const totalVerts = gridVerts * 2;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  // Anatomical relief depth: gentle curved cylinder across X + subtle torso/head depth modulation across Y
  const reliefDepth = (u: number, v: number): number => {
    const horiz = Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.72);
    const vertEdge = Math.pow(Math.sin(Math.PI * clamp(v, 0, 1)), 0.25);
    // Slight fullness around head (v~0.18) and chest/torso (v~0.38)
    const headBump = Math.exp(-Math.pow((v - 0.17) / 0.11, 2)) * 0.032;
    const torsoBump = Math.exp(-Math.pow((v - 0.39) / 0.19, 2)) * 0.055;
    const baseDepth = 0.012 + horiz * vertEdge * (0.095 + headBump + torsoBump);
    return baseDepth;
  };

  // Fill front shell (0 .. gridVerts-1) and contoured back shell (gridVerts .. 2*gridVerts-1)
  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows;
    const y = (0.5 - v) * height;
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const x = (u - 0.5) * width;
      const z = reliefDepth(u, v);

      const fIdx = r * (cols + 1) + c;
      positions[fIdx * 3] = x;
      positions[fIdx * 3 + 1] = y;
      positions[fIdx * 3 + 2] = z;
      uvs[fIdx * 2] = u;
      uvs[fIdx * 2 + 1] = v;

      // Finite-difference smooth front normal
      const eps = 1 / cols;
      const dzdu = (reliefDepth(Math.min(1, u + eps), v) - reliefDepth(Math.max(0, u - eps), v)) / (2 * eps * width);
      const dzdv = (reliefDepth(u, Math.min(1, v + eps)) - reliefDepth(u, Math.max(0, v - eps))) / (2 * eps * height);
      const nx = -dzdu;
      const ny = dzdv;
      const nz = 1;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals[fIdx * 3] = nx / nLen;
      normals[fIdx * 3 + 1] = ny / nLen;
      normals[fIdx * 3 + 2] = nz / nLen;

      // Back shell (mirrored U so back edges match outfit silhouette seamlessly)
      const bIdx = gridVerts + fIdx;
      positions[bIdx * 3] = x;
      positions[bIdx * 3 + 1] = y;
      positions[bIdx * 3 + 2] = -z * 0.82;
      uvs[bIdx * 2] = 1 - u;
      uvs[bIdx * 2 + 1] = v;

      normals[bIdx * 3] = nx / nLen;
      normals[bIdx * 3 + 1] = ny / nLen;
      normals[bIdx * 3 + 2] = -nz / nLen;
    }
  }

  const indexList: number[] = [];

  // Front triangles (CCW facing +Z)
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indexList.push(a, d, b, b, d, e);
    }
  }

  // Back triangles (CCW facing -Z)
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = gridVerts + r * (cols + 1) + c;
      const b = a + 1;
      const d = gridVerts + (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indexList.push(a, b, d, b, e, d);
    }
  }

  // Stitch left, right, top, and bottom perimeter edges so mesh is closed from all 360° angles
  for (let r = 0; r < rows; r += 1) {
    // Left edge (c = 0)
    const f0 = r * (cols + 1);
    const f1 = (r + 1) * (cols + 1);
    const b0 = gridVerts + f0;
    const b1 = gridVerts + f1;
    indexList.push(b0, b1, f0, f0, b1, f1);

    // Right edge (c = cols)
    const rf0 = r * (cols + 1) + cols;
    const rf1 = (r + 1) * (cols + 1) + cols;
    const rb0 = gridVerts + rf0;
    const rb1 = gridVerts + rf1;
    indexList.push(rf0, rf1, rb0, rb0, rf1, rb1);
  }
  for (let c = 0; c < cols; c += 1) {
    // Top edge (r = 0)
    const tf0 = c;
    const tf1 = c + 1;
    const tb0 = gridVerts + tf0;
    const tb1 = gridVerts + tf1;
    indexList.push(tb0, tf0, tb1, tf0, tf1, tb1);

    // Bottom edge (r = rows)
    const bf0 = rows * (cols + 1) + c;
    const bf1 = bf0 + 1;
    const bb0 = gridVerts + bf0;
    const bb1 = gridVerts + bf1;
    indexList.push(bf0, bb0, bf1, bb0, bb1, bf1);
  }

  const indices = new Uint16Array(indexList);

  const posAccessor = doc
    .createAccessor("POSITION")
    .setType("VEC3")
    .setArray(positions)
    .setBuffer(buffer);
  const normAccessor = doc
    .createAccessor("NORMAL")
    .setType("VEC3")
    .setArray(normals)
    .setBuffer(buffer);
  const uvAccessor = doc
    .createAccessor("TEXCOORD_0")
    .setType("VEC2")
    .setArray(uvs)
    .setBuffer(buffer);
  const idxAccessor = doc
    .createAccessor("INDICES")
    .setType("SCALAR")
    .setArray(indices)
    .setBuffer(buffer);

  const material = doc
    .createMaterial("tryon-sculpt-mat")
    .setRoughnessFactor(0.92)
    .setMetallicFactor(0.0)
    .setDoubleSided(true);

  if (imageBytes && imageBytes.length > 0 && mimeType) {
    const tex = doc
      .createTexture("tryon-photo-texture")
      .setImage(new Uint8Array(imageBytes))
      .setMimeType(mimeType);
    material
      .setBaseColorTexture(tex)
      .setBaseColorFactor([1, 1, 1, 1])
      .setEmissiveTexture(tex)
      .setEmissiveFactor([0.24, 0.24, 0.24]);
  } else {
    material.setBaseColorFactor([0.28, 0.34, 0.44, 1.0]);
  }

  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", posAccessor)
    .setAttribute("NORMAL", normAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(idxAccessor)
    .setMaterial(material);

  const mesh = doc.createMesh("truefit-garment-preview").addPrimitive(primitive);
  const node = doc.createNode("GarmentNode").setMesh(mesh);
  doc.createScene("TrueFitScene").addChild(node);

  await doc.transform(dedup(), prune());
  const outBytes = await new NodeIO().writeBinary(doc);
  return Buffer.from(outBytes);
}

/** Fire-and-forget wake-up ping to Modal GPU container when 2D try-on finishes (saves 10-15s). */
export async function warmUp3DWorker(): Promise<{ pinged: boolean }> {
  const { mockMode, modal } = getServerConfig();
  if (mockMode || !modal.enabled) {
    return { pinged: false };
  }
  try {
    await fetch(`${modal.endpointUrl}/warmup`, {
      method: "POST",
      headers: modal.webhookSecret ? { Authorization: `Bearer ${modal.webhookSecret}` } : {},
      signal: AbortSignal.timeout(3_000),
    });
    return { pinged: true };
  } catch {
    return { pinged: false };
  }
}

export async function startThreeDGeneration(params: {
  sourceImageUrl: string;
  rawMediaKey?: string;
  mode?: ThreeDMode;
}): Promise<ThreeDJobRecord> {
  const mode: ThreeDMode = params.mode === "fast" ? "fast" : "hd";
  const { mockMode, modal } = getServerConfig();
  const useLocalSculpt = mockMode || !modal.enabled;
  const cacheHash = createHash("sha256")
    .update(
      `sculpt-v2|${useLocalSculpt ? "photo3d" : "live"}|${mode}|${
        params.rawMediaKey ?? params.sourceImageUrl
      }`
    )
    .digest("hex");

  const existingUrl = await kvGet<string>(`3d:result:${cacheHash}`);
  const now = new Date().toISOString();

  if (existingUrl) {
    let glbDataUrl: string | undefined;
    if (useLocalSculpt) {
      const cachedGlb = await getLocalRawMedia(`models/${cacheHash}.glb`);
      if (cachedGlb && cachedGlb.bytes.length > 0 && cachedGlb.bytes.length <= 2_500_000) {
        glbDataUrl = `data:model/gltf-binary;base64,${cachedGlb.bytes.toString("base64")}`;
      }
    }
    const hit: ThreeDJobRecord = {
      jobId: `3d_cache_${randomUUID()}`,
      mode,
      status: "success",
      cached: true,
      mockMode: useLocalSculpt,
      glbUrl: existingUrl,
      glbDataUrl,
      disclosure: THREE_D_DISCLOSURE,
      estimatedSeconds: 0,
      createdAt: now,
      updatedAt: now,
    };
    await kvSet(`3d:job:${hit.jobId}`, hit, THREE_D_TTL_SEC);
    return hit;
  }

  const jobId = `3d_${mode}_${randomUUID()}`;
  const estimatedSeconds = mode === "fast" ? 3 : 18;

  if (useLocalSculpt) {
    const resolvedImg = await resolveSourceImageBytes({
      sourceImageUrl: params.sourceImageUrl,
      rawMediaKey: params.rawMediaKey,
    });
    const glbBytes = await createMockGlbBuffer(resolvedImg?.bytes, resolvedImg?.mimeType);
    const stored = await putRawMedia(`models/${cacheHash}.glb`, glbBytes, "model/gltf-binary");
    await kvSet(`3d:result:${cacheHash}`, stored.url, THREE_D_TTL_SEC);
    const glbDataUrl =
      glbBytes.length <= 2_500_000
        ? `data:model/gltf-binary;base64,${glbBytes.toString("base64")}`
        : undefined;
    const done: ThreeDJobRecord = {
      jobId,
      mode,
      status: "success",
      cached: false,
      mockMode: true,
      glbUrl: stored.url,
      glbDataUrl,
      disclosure: THREE_D_DISCLOSURE,
      estimatedSeconds,
      createdAt: now,
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`3d:job:${jobId}`, done, THREE_D_TTL_SEC);
    return done;
  }

  // Live Modal GPU call (BiRefNet cutout + centered 85% frame + TripoSR Fast or TRELLIS HD)
  const pendingJob: ThreeDJobRecord = {
    jobId,
    mode,
    status: "pending",
    cached: false,
    mockMode: false,
    glbUrl: null,
    disclosure: THREE_D_DISCLOSURE,
    estimatedSeconds,
    createdAt: now,
    updatedAt: now,
  };
  await kvSet(`3d:job:${jobId}`, pendingJob, THREE_D_TTL_SEC);

  try {
    let imageBase64: string | undefined;
    if (params.rawMediaKey) {
      const local = await getLocalRawMedia(params.rawMediaKey);
      if (local) {
        imageBase64 = local.bytes.toString("base64");
      }
    }

    const modalRes = await fetch(`${modal.endpointUrl}/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(modal.webhookSecret ? { Authorization: `Bearer ${modal.webhookSecret}` } : {}),
      },
      body: JSON.stringify({
        mode,
        imageUrl: imageBase64 ? undefined : params.sourceImageUrl,
        imageBase64,
      }),
      signal: AbortSignal.timeout(90_000),
    });

    if (!modalRes.ok) {
      throw new Error(`Modal 3D worker returned HTTP ${modalRes.status}`);
    }

    const contentType = modalRes.headers.get("content-type") ?? "";
    let rawGlbBuffer: Buffer;
    if (contentType.includes("application/json")) {
      const json = (await modalRes.json()) as { glbBase64?: string; glbUrl?: string };
      if (json.glbBase64) {
        rawGlbBuffer = Buffer.from(json.glbBase64, "base64");
      } else if (json.glbUrl) {
        const fetched = await fetch(json.glbUrl, { signal: AbortSignal.timeout(30_000) });
        rawGlbBuffer = Buffer.from(await fetched.arrayBuffer());
      } else {
        throw new Error("Modal response missing GLB output.");
      }
    } else {
      rawGlbBuffer = Buffer.from(await modalRes.arrayBuffer());
    }

    const optimized = await optimizeGlbBuffer(rawGlbBuffer);
    const stored = await putRawMedia(`models/${cacheHash}.glb`, optimized, "model/gltf-binary");
    await kvSet(`3d:result:${cacheHash}`, stored.url, THREE_D_TTL_SEC);

    const completed: ThreeDJobRecord = {
      ...pendingJob,
      status: "success",
      glbUrl: stored.url,
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`3d:job:${jobId}`, completed, THREE_D_TTL_SEC);
    return completed;
  } catch (err) {
    const failed: ThreeDJobRecord = {
      ...pendingJob,
      status: "failed",
      message: err instanceof Error ? err.message : "3D generation failed.",
      updatedAt: new Date().toISOString(),
    };
    await kvSet(`3d:job:${jobId}`, failed, THREE_D_TTL_SEC);
    return failed;
  }
}

export async function getThreeDJobStatus(jobId: string): Promise<ThreeDJobRecord | null> {
  return kvGet<ThreeDJobRecord>(`3d:job:${jobId}`);
}
