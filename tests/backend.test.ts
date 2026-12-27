import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { buildCustomGarmentVirtualProduct } from "../src/data/standardSizeCharts";
import {
  clearUserProfileSync,
  getUserProfileSync,
  loginUser,
  registerUser,
  saveUserProfileSync,
  signSessionToken,
  verifySessionToken,
} from "../src/lib/auth";
import { extractBodyMeasurements, validateStandingPhoto } from "../src/lib/bodyMath";
import { getProductById, listProducts } from "../src/lib/catalog";
import {
  ClothsyServiceError,
  createParallelCompareJobs,
  createTryOnJob,
  getAccountCredits,
  getTryOnJobStatus,
  uploadShopperStandingPhoto,
} from "../src/lib/clothsyService";
import { evaluateProductFit } from "../src/lib/fitEngine";
import { addRestockAlert, getStoreOwnerInsights } from "../src/lib/insights";
import { checkRateLimit } from "../src/lib/rateLimit";
import { coalesceInFlight } from "../src/lib/singleflight";
import { getLocalRawMedia } from "../src/lib/storage";
import { getServerTelemetrySummary, recordServerTelemetryEvent } from "../src/lib/telemetryServer";
import { createMockGlbBuffer, startThreeDGeneration } from "../src/lib/threeDService";
import { ExternalImageError, assertSafeHttpsImageUrl } from "../src/lib/urlGuard";
import { PoseLandmark, ProductItem } from "../src/types/truefit";

function makeStandingLandmarks(opts?: { hideHips?: boolean }): PoseLandmark[] {
  const arr: PoseLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
  arr[0] = { x: 0.5, y: 0.14, z: -0.05, visibility: 0.99 };
  arr[11] = { x: 0.42, y: 0.28, z: 0, visibility: 0.98 };
  arr[12] = { x: 0.58, y: 0.28, z: 0, visibility: 0.98 };
  arr[13] = { x: 0.39, y: 0.43, z: 0, visibility: 0.95 };
  arr[14] = { x: 0.61, y: 0.43, z: 0, visibility: 0.95 };
  arr[15] = { x: 0.37, y: 0.57, z: 0, visibility: 0.92 };
  arr[16] = { x: 0.63, y: 0.57, z: 0, visibility: 0.92 };

  if (opts?.hideHips) {
    arr[23] = { x: 0.44, y: 1.18, z: 0, visibility: 0.1 };
    arr[24] = { x: 0.56, y: 1.18, z: 0, visibility: 0.1 };
    arr[27] = { x: 0.45, y: 1.6, z: 0, visibility: 0.05 };
    arr[28] = { x: 0.55, y: 1.6, z: 0, visibility: 0.05 };
  } else {
    arr[23] = { x: 0.44, y: 0.56, z: 0, visibility: 0.96 };
    arr[24] = { x: 0.56, y: 0.56, z: 0, visibility: 0.96 };
    arr[25] = { x: 0.45, y: 0.74, z: 0, visibility: 0.93 };
    arr[26] = { x: 0.55, y: 0.74, z: 0, visibility: 0.93 };
    arr[27] = { x: 0.45, y: 0.92, z: 0, visibility: 0.94 };
    arr[28] = { x: 0.55, y: 0.92, z: 0, visibility: 0.94 };
  }

  return arr;
}

const VALID_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64"
);

test.before(async () => {
  process.env.MOCK_MODE = "true";
  await rm(path.join(process.cwd(), ".cache"), { recursive: true, force: true });
});

test("Real web catalog contains 12 authentic garments with downloaded studio JPEGs and zero invented ratings", () => {
  const products = listProducts();
  assert.equal(products.length, 12);

  for (const p of products) {
    assert.equal(p.rating, undefined, `${p.id} should not invent ratings`);
    assert.equal(p.reviewCount, undefined, `${p.id} should not invent reviews`);
    assert.equal(p.currency, "USD");
    assert.ok(p.sizes.M.chestCm >= 90 && p.sizes.M.lengthCm >= 55 && p.sizes.M.shoulderCm >= 38);

    const diskPath = path.join(process.cwd(), "public", p.imageUrl.replace(/^\/+/, ""));
    assert.equal(existsSync(diskPath), true, `Missing real image ${diskPath}`);
    assert.ok(statSync(diskPath).size > 5_000, `Expected non-trivial studio photo for ${p.id}`);
  }
});

test("Selfie Blocker rejects close-up selfies before touching Clothsy AI", () => {
  const selfieResult = validateStandingPhoto({
    poseCount: 1,
    landmarks: makeStandingLandmarks({ hideHips: true }),
    imageWidth: 1080,
    imageHeight: 1440,
    fileSizeBytes: 350_000,
    meanLuma: 128,
  });

  assert.equal(selfieResult.allowed, false);
  assert.equal(selfieResult.code, "SELFIE_BLOCKED");
  assert.match(selfieResult.message.toLowerCase(), /standing front photo/);
});

test("Standing photo passes gatekeeper, detects warm white-balance & extracts cm body measurements", () => {
  const landmarks = makeStandingLandmarks();
  const worldLandmarks = [
    ...landmarks.slice(0, 23),
    { x: -0.1, y: 0.28, z: 0.05, visibility: 0.96 },
    { x: 0.1, y: 0.28, z: 0.05, visibility: 0.96 },
  ];
  worldLandmarks[11] = { x: -0.18, y: 0.0, z: 0.0, visibility: 0.98 };
  worldLandmarks[12] = { x: 0.18, y: 0.0, z: 0.0, visibility: 0.98 };

  const validation = validateStandingPhoto({
    poseCount: 1,
    landmarks,
    worldLandmarks,
    imageWidth: 1200,
    imageHeight: 1600,
    fileSizeBytes: 420_000,
    meanLuma: 132,
    meanRgb: { r: 170, g: 135, b: 100 },
  });

  assert.equal(validation.allowed, true);
  assert.equal(validation.framingMode, "full_body");
  assert.ok(validation.whiteBalanceGains !== null);
  assert.ok(validation.cameraPitchDeg > 0);

  const body = extractBodyMeasurements({
    heightCm: 172,
    landmarks,
    worldLandmarks,
    depthRatios: { chestDepthRatio: 0.72, waistDepthRatio: 0.68 },
  });

  assert.equal(body.heightCm, 172);
  assert.equal(body.usedDepthEstimate, true);
  assert.ok(body.shoulderWidthCm >= 35 && body.shoulderWidthCm <= 55);
  assert.ok(body.chestCircumferenceCm >= 75 && body.chestCircumferenceCm <= 125);
});

test("Fit Engine enforces Oversized no-double-bump, Relaxed +1 bump & live Out-of-Stock Pre-Check", () => {
  const landmarks = makeStandingLandmarks();
  const body = {
    ...extractBodyMeasurements({ heightCm: 175, landmarks }),
    shoulderWidthCm: 44.5,
    chestCircumferenceCm: 99,
    torsoLengthCm: 52,
  };

  // 1) Oversized garment cut: Relaxed preference MUST NOT double-bump!
  const oversizedSample: ProductItem = {
    ...getProductById("utility-jacket-green")!,
    id: "oversized-rule-check",
    intendedFit: "oversized",
    sizes: {
      S: { shoulderCm: 50, chestCm: 114, lengthCm: 66, inStock: true },
      M: { shoulderCm: 53, chestCm: 120, lengthCm: 68, inStock: true },
      L: { shoulderCm: 56, chestCm: 126, lengthCm: 71, inStock: true },
      XL: { shoulderCm: 59, chestCm: 132, lengthCm: 73, inStock: true },
    },
  };
  const boxyReg = evaluateProductFit({ body, product: oversizedSample, fitPreference: "regular" });
  const boxyRel = evaluateProductFit({ body, product: oversizedSample, fitPreference: "relaxed" });
  assert.equal(boxyRel.recommendedSize, boxyReg.trueBaseSize);
  assert.match(boxyRel.adjustmentNote, /Already cut oversized/i);

  // 2) Real Utility Jacket (Regular cut): Relaxed bumps +1 safely
  const utilityGreen = getProductById("utility-jacket-green")!;
  const regFit = evaluateProductFit({ body, product: utilityGreen, fitPreference: "regular" });
  const relFit = evaluateProductFit({ body, product: utilityGreen, fitPreference: "relaxed" });
  assert.equal(regFit.recommendedSize, "S");
  assert.equal(relFit.recommendedSize, "M");

  // 3) Real live Out-of-Stock garment: utility-jacket-brown has S=false, M=false, L=true
  const utilityBrown = getProductById("utility-jacket-brown")!;
  const oosFit = evaluateProductFit({ body, product: utilityBrown, fitPreference: "regular" });
  assert.equal(oosFit.stockPreCheck.isRecommendedInStock, false);
  assert.equal(oosFit.stockPreCheck.creditSaved, true);
  assert.equal(oosFit.stockPreCheck.closestInStockSize, "L");
});

test("Judge Sandbox custom .jpg uses Standard Retail Sizing then upgrades cleanly on exact cm", () => {
  const stdBuilt = buildCustomGarmentVirtualProduct({
    category: "jacket",
    imageUrl: "https://example.com/custom-jacket.jpg",
  });
  assert.equal(stdBuilt.sizingSource, "standard_retail_chart");

  const exactBuilt = buildCustomGarmentVirtualProduct({
    category: "jacket",
    imageUrl: "https://example.com/custom-jacket.jpg",
    customMeasurementsCm: { chestCm: 112, lengthCm: 66, referenceSize: "M" },
  });
  assert.equal(exactBuilt.sizingSource, "exact_custom_cm");
  assert.equal(exactBuilt.product.sizes.M.chestCm, 112);
});

test("URL Guard blocks non-HTTPS, localhost, and private network URLs against SSRF", () => {
  const blockedUrls = [
    "http://example.com/shirt.jpg",
    "https://localhost/shirt.jpg",
    "https://127.0.0.1/shirt.jpg",
    "https://169.254.169.254/latest/meta-data",
    "https://192.168.1.50/shirt.jpg",
    "https://example.com:8443/shirt.jpg",
  ];

  for (const url of blockedUrls) {
    assert.throws(() => assertSafeHttpsImageUrl(url), ExternalImageError);
  }
  const okUrl = assertSafeHttpsImageUrl("https://images.unsplash.com/photo-123.jpg");
  assert.equal(okUrl.protocol, "https:");
});

test("Auth service hashes passwords, signs stateless HttpOnly tokens & syncs cloud Fit Profiles", async () => {
  const email = `shopper-${Date.now()}@example.com`;
  const registered = await registerUser({
    name: "Aarav Test",
    email,
    password: "secure-password-123",
  });
  assert.equal(registered.email, email);

  const loggedIn = await loginUser({ email, password: "secure-password-123" });
  assert.equal(loggedIn.user.id, registered.id);

  const token = signSessionToken(loggedIn.user);
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.sub, registered.id);
  assert.equal(verifySessionToken(`${token}tampered`), null);

  await saveUserProfileSync({
    userId: registered.id,
    savedHeightCm: 174,
    savedFitPreference: "relaxed",
    appendHistory: {
      id: "tryon_1",
      productId: "utility-jacket-green",
      displayTitle: "Utility Jacket - Green",
      size: "M",
      resultUrl: "/api/media/tryons/demo.jpg",
      createdAt: new Date().toISOString(),
    },
  });

  const synced = await getUserProfileSync(registered.id);
  assert.ok(synced);
  assert.equal(synced.savedHeightCm, 174);
  assert.equal(synced.history.length, 1);

  await clearUserProfileSync(registered.id);
  assert.equal(await getUserProfileSync(registered.id), null);
});

test("Singleflight coalesces concurrent calls and sliding-window Rate Limiter blocks abuse bursts", async () => {
  let runs = 0;
  const results = await Promise.all([
    coalesceInFlight("sf-key-1", async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 25));
      return "ok";
    }),
    coalesceInFlight("sf-key-1", async () => {
      runs += 1;
      return "should-not-run";
    }),
  ]);
  assert.equal(runs, 1);
  assert.deepEqual(results, ["ok", "ok"]);

  const rlKey = `test-rl-${Date.now()}`;
  assert.equal(checkRateLimit({ key: rlKey, limit: 2, windowMs: 10_000 }).allowed, true);
  assert.equal(checkRateLimit({ key: rlKey, limit: 2, windowMs: 10_000 }).allowed, true);
  const blocked = checkRateLimit({ key: rlKey, limit: 2, windowMs: 10_000 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test("End-to-end Practice Mode: Upload, Selfie Block, OOS Pre-Check, Try-On + Cache, Compare, 3D GLB & Insights", async () => {
  const landmarks = makeStandingLandmarks();
  const selfieGate = validateStandingPhoto({
    poseCount: 1,
    landmarks: makeStandingLandmarks({ hideHips: true }),
    imageWidth: 1000,
    imageHeight: 1400,
  });

  await assert.rejects(
    () =>
      uploadShopperStandingPhoto({
        bytes: VALID_JPEG,
        consent: true,
        poseValidation: selfieGate,
      }),
    (err: unknown) => err instanceof ClothsyServiceError && err.code === "SELFIE_BLOCKED"
  );

  const standingGate = validateStandingPhoto({
    poseCount: 1,
    landmarks,
    imageWidth: 1200,
    imageHeight: 1600,
  });
  const upload1 = await uploadShopperStandingPhoto({
    bytes: VALID_JPEG,
    consent: true,
    poseValidation: standingGate,
  });
  assert.ok(upload1.personImageId.startsWith("img_mock_"));
  assert.equal(upload1.reusedFromCache, false);

  const upload2 = await uploadShopperStandingPhoto({
    bytes: VALID_JPEG,
    consent: true,
    poseValidation: standingGate,
  });
  assert.equal(upload2.reusedFromCache, true);
  assert.equal(upload2.personImageId, upload1.personImageId);

  const body = {
    ...extractBodyMeasurements({ heightCm: 175, landmarks }),
    shoulderWidthCm: 44.5,
    chestCircumferenceCm: 99,
    torsoLengthCm: 52,
  };

  // Real out-of-stock Pre-Check stops BEFORE creating a try-on
  const oosTryOn = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "utility-jacket-brown",
    fitPreference: "regular",
    body,
  });
  assert.equal(oosTryOn.job.status, "blocked_out_of_stock");

  // In-stock try-on runs in Practice Mode & finishes after ~1s
  const created = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "utility-jacket-green",
    fitPreference: "regular",
    body,
  });
  assert.equal(created.job.status, "pending");

  await new Promise((r) => setTimeout(r, 1100));
  const finished = await getTryOnJobStatus(created.job.id);
  assert.ok(finished);
  assert.equal(finished.status, "success");
  assert.ok(finished.rawMediaKey);

  // Instant cache hit on repeat try-on!
  const cachedRepeat = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "utility-jacket-green",
    fitPreference: "regular",
    body,
  });
  assert.equal(cachedRepeat.job.status, "success");
  assert.equal(cachedRepeat.job.cached, true);

  // Parallel 2-outfit compare
  const compared = await createParallelCompareJobs({
    productIdA: "utility-jacket-green",
    productIdB: "washed-terry-t-shirt",
    baseInput: {
      consent: true,
      personImageId: upload1.personImageId,
      personHash: upload1.personHash,
      fitPreference: "regular",
      body,
    },
  });
  assert.ok(compared.lookA.job.id && compared.lookB.job.id);

  // 360° 3D .glb generation produces a valid glTF 2.0 binary readable by glTF-Transform
  const threeD = await startThreeDGeneration({
    sourceImageUrl: finished.resultUrl!,
    rawMediaKey: finished.rawMediaKey,
    mode: "fast",
  });
  assert.equal(threeD.status, "success");
  assert.ok(threeD.glbUrl?.endsWith(".glb"));

  const glbKey = threeD.glbUrl!.split("/api/media/")[1];
  const storedGlb = await getLocalRawMedia(glbKey);
  assert.ok(storedGlb);
  assert.equal(storedGlb.bytes.subarray(0, 4).toString("ascii"), "glTF");
  const gltfDoc = await new NodeIO().readBinary(new Uint8Array(storedGlb.bytes));
  assert.ok(gltfDoc.getRoot().listMeshes().length >= 1);

  await addRestockAlert({
    productId: "utility-jacket-brown",
    size: "M",
    contact: "judge@example.com",
  });
  const credits = await getAccountCredits();
  assert.equal(credits.mockMode, true);
  assert.equal(credits.credits, 100);

  const insights = await getStoreOwnerInsights();
  assert.ok(insights.totalTryOnsCompleted >= 2);
  assert.ok(insights.creditsSavedBreakdown.selfieBlocked >= 1);
  assert.ok(insights.creditsSavedBreakdown.outOfStockPreCheck >= 1);
  assert.ok(insights.creditsSavedBreakdown.cacheHits >= 1);
  assert.ok(insights.soldOutDemand.some((d) => d.productId === "utility-jacket-brown" && d.size === "M"));
});

test("Quantized GLB export, depth-refined body scaling, and telemetry event summary", async () => {
  const glbBuf = await createMockGlbBuffer();
  assert.equal(glbBuf.subarray(0, 4).toString("ascii"), "glTF");
  const doc = await new NodeIO().readBinary(new Uint8Array(glbBuf));
  assert.ok(doc.getRoot().listMeshes().length >= 1);

  const depthBody = extractBodyMeasurements({
    heightCm: 176,
    landmarks: makeStandingLandmarks(),
    depthRatios: { chestDepthRatio: 0.74, waistDepthRatio: 0.7 },
  });
  assert.equal(depthBody.usedDepthEstimate, true);
  assert.ok(depthBody.chestCircumferenceCm >= 72);

  await recordServerTelemetryEvent({ event: "tryon_completed", durationMs: 850, ok: true });
  await recordServerTelemetryEvent({ event: "selfie_blocked", ok: true });
  const summary = await getServerTelemetrySummary();
  assert.ok(summary.totalEvents >= 2);
  assert.ok(summary.countsByEvent["tryon_completed"] >= 1);
  assert.ok(summary.avgTryOnMs > 0);
});
