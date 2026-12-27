import { createHash, randomUUID } from "node:crypto";
import { kvGet, kvSet } from "@/lib/cache";
import { getServerConfig } from "@/lib/config";
import { getLocalRawMedia, putRawMedia } from "@/lib/storage";
import { ThreeDJobRecord, ThreeDMode } from "@/types/truefit";

const THREE_D_TTL_SEC = 7 * 24 * 3600;
const THREE_D_DISCLOSURE =
  "360° AI-reconstructed 3D preview created from your front try-on photo (back view is AI-estimated).";

/** Compresses/deduplicates a glTF/GLB buffer using MIT @gltf-transform/core. */
export async function optimizeGlbBuffer(rawGlb: Buffer): Promise<Buffer> {
  const [{ NodeIO }, { dedup, prune, quantize, weld }] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
  ]);
  const io = new NodeIO();
  const doc = await io.readBinary(new Uint8Array(rawGlb));
  await doc.transform(dedup(), weld(), quantize(), prune());
  const compact = await io.writeBinary(doc);
  return Buffer.from(compact);
}

/**
 * Generates a valid binary glTF 2.0 (.glb) prism mesh using MIT @gltf-transform/core
 * so Practice Mode (MOCK_MODE) returns a real loadable 3D model without needing a GPU.
 */
export async function createMockGlbBuffer(): Promise<Buffer> {
  const [{ Document, NodeIO }, { dedup, prune, quantize, weld }] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
  ]);
  const doc = new Document();
  const buffer = doc.createBuffer("mock-3d-buffer");

  // Simple stylized 3D torso silhouette triangle prism (front + back faces)
  const positions = new Float32Array([
    -0.25, 0.0, 0.1,
     0.25, 0.0, 0.1,
     0.3,  0.65, 0.08,
    -0.3,  0.65, 0.08,
    -0.25, 0.0, -0.1,
     0.25, 0.0, -0.1,
     0.3,  0.65, -0.08,
    -0.3,  0.65, -0.08,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3, // front
    5, 4, 7, 5, 7, 6, // back
    3, 2, 6, 3, 6, 7, // shoulders
    4, 5, 1, 4, 1, 0, // hem
    4, 0, 3, 4, 3, 7, // left side
    1, 5, 6, 1, 6, 2, // right side
  ]);

  const posAccessor = doc
    .createAccessor("POSITION")
    .setType("VEC3")
    .setArray(positions)
    .setBuffer(buffer);
  const idxAccessor = doc
    .createAccessor("INDICES")
    .setType("SCALAR")
    .setArray(indices)
    .setBuffer(buffer);

  const material = doc
    .createMaterial("garment-mat")
    .setBaseColorFactor([0.22, 0.34, 0.55, 1.0])
    .setRoughnessFactor(0.75)
    .setMetallicFactor(0.05);

  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", posAccessor)
    .setIndices(idxAccessor)
    .setMaterial(material);

  const mesh = doc.createMesh("truefit-garment-preview").addPrimitive(primitive);
  const node = doc.createNode("GarmentNode").setMesh(mesh);
  doc.createScene("TrueFitScene").addChild(node);

  await doc.transform(dedup(), weld(), quantize(), prune());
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
  const useMock = mockMode || !modal.enabled;
  const cacheHash = createHash("sha256")
    .update(`${useMock ? "mock" : "live"}|${mode}|${params.rawMediaKey ?? params.sourceImageUrl}`)
    .digest("hex");

  const existingUrl = await kvGet<string>(`3d:result:${cacheHash}`);
  const now = new Date().toISOString();

  if (existingUrl) {
    const hit: ThreeDJobRecord = {
      jobId: `3d_cache_${randomUUID()}`,
      mode,
      status: "success",
      cached: true,
      mockMode: useMock,
      glbUrl: existingUrl,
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

  if (useMock) {
    const glbBytes = await createMockGlbBuffer();
    const stored = await putRawMedia(`models/${cacheHash}.glb`, glbBytes, "model/gltf-binary");
    await kvSet(`3d:result:${cacheHash}`, stored.url, THREE_D_TTL_SEC);
    const done: ThreeDJobRecord = {
      jobId,
      mode,
      status: "success",
      cached: false,
      mockMode: true,
      glbUrl: stored.url,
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
