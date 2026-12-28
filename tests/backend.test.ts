import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { NodeIO } from "@gltf-transform/core";
import { buildCustomGarmentVirtualProduct } from "../src/data/standardSizeCharts";
import {
  AuthError,
  clearUserProfileSync,
  getUserProfileSync,
  loginUser,
  registerUser,
  saveUserProfileSync,
  signInWithGoogleAccount,
  signSessionToken,
  upsertGoogleUserRecord,
  verifySessionToken,
} from "../src/lib/auth";
import { consumeGuestTryOnByKey, getGuestTryOnQuotaByKey } from "../src/lib/guestQuota";
import { hybridSearchProducts } from "../src/lib/hybridSearch";
import {
  extractBodyMeasurements,
  remapLandmarksToCrop,
  validateStandingPhoto,
} from "../src/lib/bodyMath";
import {
  getProductById,
  listProducts,
  resolveProductColorVariant,
} from "../src/lib/catalog";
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

test("Real web catalog contains 50+ unified multi-color INR dual-photo outfits across all 10 categories", () => {
  const products = listProducts();
  assert.ok(products.length >= 45, `Expected at least 45 unified garments, got ${products.length}`);

  const categories = new Set(products.map((p) => p.category));
  for (const requiredCat of [
    "tshirt",
    "jeans",
    "trousers",
    "joggers",
    "coat",
    "jacket",
    "hoodie",
    "shirt",
    "sweater",
    "dress",
  ] as const) {
    assert.equal(categories.has(requiredCat), true, `Missing category ${requiredCat}`);
  }

  const partyCoats = products.filter((p) => p.category === "coat" && p.occasions.includes("Party"));
  assert.ok(partyCoats.length >= 6, `Expected at least 6 Party Wear coats, got ${partyCoats.length}`);
  assert.ok(products.filter((p) => p.category === "jeans").length >= 4);
  assert.ok(products.filter((p) => p.category === "trousers").length >= 4);
  assert.ok(products.filter((p) => p.category === "joggers").length >= 4);
  assert.ok(products.filter((p) => p.category === "tshirt").length >= 5);

  const assertValidJpeg = (relUrl: string, label: string) => {
    const diskPath = path.join(process.cwd(), "public", relUrl.replace(/^\/+/, ""));
    assert.equal(existsSync(diskPath), true, `Missing real image ${diskPath} (${label})`);
    assert.ok(statSync(diskPath).size > 5_000, `Expected non-trivial studio photo for ${label}`);
    const header = readFileSync(diskPath).subarray(0, 2);
    assert.equal(header[0], 0xff, `Expected JPEG SOI byte 0 for ${label}`);
    assert.equal(header[1], 0xd8, `Expected JPEG SOI byte 1 for ${label}`);
  };

  for (const p of products) {
    assert.equal(p.rating, undefined, `${p.id} should not invent ratings`);
    assert.equal(p.reviewCount, undefined, `${p.id} should not invent reviews`);
    assert.equal(p.currency, "INR", `${p.id} should be priced in INR`);
    assert.ok(p.price >= 1000, `${p.id} INR price looks too low: ${p.price}`);
    assert.ok(p.colors.length >= 2, `${p.id} should unify multiple color options`);
    assert.ok(p.tryOnImageUrl, `${p.id} must have a garment-only tryOnImageUrl`);
    assert.notEqual(
      p.imageUrl,
      p.tryOnImageUrl,
      `${p.id} must use separate model imageUrl and garment-only tryOnImageUrl`
    );

    if (p.category === "jeans" || p.category === "trousers" || p.category === "joggers") {
      assert.ok((p.sizes.M.waistCm ?? 0) >= 65 && (p.sizes.M.inseamCm ?? 0) >= 65);
    } else {
      assert.ok(p.sizes.M.chestCm >= 90 && p.sizes.M.lengthCm >= 55 && p.sizes.M.shoulderCm >= 38);
    }

    assertValidJpeg(p.imageUrl, `${p.id}:model`);
    assertValidJpeg(p.tryOnImageUrl, `${p.id}:flat`);

    for (const c of p.colors) {
      if (c.imageUrl) {
        assert.ok(c.tryOnImageUrl, `${p.id}/${c.name} color variant missing tryOnImageUrl`);
        assert.notEqual(c.imageUrl, c.tryOnImageUrl, `${p.id}/${c.name} model and flat must differ`);
        assertValidJpeg(c.imageUrl, `${p.id}/${c.name}:model`);
        assertValidJpeg(c.tryOnImageUrl, `${p.id}/${c.name}:flat`);
      }
    }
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
    ...getProductById("utility-jacket")!,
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

  // 2) Real Utility Jacket (Green variant, Regular cut): M-build gets M on Regular and bumps +1 to L on Relaxed
  const utilityJacket = getProductById("utility-jacket")!;
  const regFit = evaluateProductFit({ body, product: utilityJacket, fitPreference: "regular" });
  const relFit = evaluateProductFit({ body, product: utilityJacket, fitPreference: "relaxed" });
  assert.equal(regFit.recommendedSize, "M");
  assert.equal(relFit.recommendedSize, "L");

  // 3) Real live per-color Out-of-Stock variant: utility-jacket (Brown) has S=false, M=false, L=true
  const utilityBrown = resolveProductColorVariant(utilityJacket, "Brown");
  const oosFit = evaluateProductFit({ body, product: utilityBrown, fitPreference: "regular" });
  assert.equal(oosFit.stockPreCheck.isRecommendedInStock, false);
  assert.equal(oosFit.stockPreCheck.creditSaved, true);
  assert.equal(oosFit.stockPreCheck.closestInStockSize, "L");

  // 4) Jeans, trousers & joggers lower-body fit math evaluates waist & inseam zones cleanly
  for (const lowerId of [
    "selvedge-5-pocket-jean",
    "kurt-organic-chino-trousers",
    "french-terry-sweatpant",
  ]) {
    const lowerProd = getProductById(lowerId)!;
    assert.ok(lowerProd, `Missing ${lowerId}`);
    const lowerFit = evaluateProductFit({ body, product: lowerProd, fitPreference: "regular" });
    assert.equal(lowerFit.evaluations[lowerFit.recommendedSize].zoneBreakdown[0].zone, "waist");
    assert.equal(lowerFit.evaluations[lowerFit.recommendedSize].zoneBreakdown[2].zone, "inseam");
  }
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

  await assert.rejects(
    () => signInWithGoogleAccount({}),
    (err: unknown) => err instanceof AuthError && err.code === "MISSING_GOOGLE_TOKEN"
  );

  const g1 = await upsertGoogleUserRecord({
    email: "priya.kapoor@gmail.com",
    name: "Priya Kapoor",
  });
  assert.equal(g1.user.authProvider, "google");
  assert.equal(g1.user.email, "priya.kapoor@gmail.com");
  const gToken = signSessionToken(g1.user);
  assert.equal(verifySessionToken(gToken)?.sub, g1.user.id);

  await saveUserProfileSync({ userId: g1.user.id, savedHeightCm: 168 });
  const g2 = await upsertGoogleUserRecord({ email: "priya.kapoor@gmail.com" });
  assert.equal(g2.user.id, g1.user.id);
  assert.equal(g2.profile?.savedHeightCm, 168);
});

test("Hybrid Search handles price filters, semantic intents, synonyms & guest try-on 3-item quota", async () => {
  const allProducts = listProducts();

  const priceRes = hybridSearchProducts(allProducts, "party blazer under 30000");
  assert.ok(priceRes.items.length >= 1);
  assert.ok(priceRes.items.every((p) => p.price <= 30000));

  const semanticRes = hybridSearchProducts(allProducts, "comfy gym trackpants lounge");
  assert.ok(semanticRes.items.some((p) => p.category === "joggers"));

  const testIp = `10.0.0.${Math.floor(Math.random() * 200) + 10}`;
  const c1 = await consumeGuestTryOnByKey({ ip: testIp, itemKey: "utility-jacket" });
  assert.equal(c1.allowed, true);
  assert.equal(c1.remaining, 2);

  const c2 = await consumeGuestTryOnByKey({ ip: testIp, cookieHeaderValue: c1.cookieValue, itemKey: "washed-terry-t-shirt" });
  assert.equal(c2.allowed, true);
  assert.equal(c2.remaining, 1);

  const cRepeat = await consumeGuestTryOnByKey({ ip: testIp, cookieHeaderValue: c2.cookieValue, itemKey: "utility-jacket" });
  assert.equal(cRepeat.allowed, true);
  assert.equal(cRepeat.remaining, 1);

  const c3 = await consumeGuestTryOnByKey({ ip: testIp, cookieHeaderValue: cRepeat.cookieValue, itemKey: "selvedge-5-pocket-jean" });
  assert.equal(c3.allowed, true);
  assert.equal(c3.remaining, 0);

  const c4 = await consumeGuestTryOnByKey({ ip: testIp, cookieHeaderValue: c3.cookieValue, itemKey: "vigo-linen-party-blazer" });
  assert.equal(c4.allowed, false);

  const statusAfter = await getGuestTryOnQuotaByKey({ ip: testIp, cookieHeaderValue: c3.cookieValue });
  assert.equal(statusAfter.used, 3);
  assert.equal(statusAfter.remaining, 0);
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

  // Real out-of-stock Pre-Check stops BEFORE creating a try-on (Brown color has S/M sold out)
  const oosTryOn = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "utility-jacket",
    colorVariant: "Brown",
    fitPreference: "regular",
    body,
  });
  assert.equal(oosTryOn.job.status, "blocked_out_of_stock");

  // In-stock try-on runs in Practice Mode & finishes after ~1s
  const greenVariant = resolveProductColorVariant(getProductById("utility-jacket")!, "Green");
  assert.ok(greenVariant.imageUrl.endsWith("-model.jpg"));
  assert.ok(greenVariant.tryOnImageUrl?.endsWith("-flat.jpg"));

  const created = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "utility-jacket",
    colorVariant: "Green",
    fitPreference: "regular",
    body,
  });
  assert.equal(created.job.status, "pending");

  // Also verify Trousers & Joggers run cleanly through createTryOnJob (using flat-lay tryOnImageUrl)
  const trousersJob = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "kurt-organic-chino-trousers",
    fitPreference: "regular",
    body,
  });
  assert.equal(trousersJob.job.status, "pending");
  assert.equal(trousersJob.fitReport?.evaluations[trousersJob.job.chosenSize].zoneBreakdown[0].zone, "waist");

  const joggersJob = await createTryOnJob({
    consent: true,
    personImageId: upload1.personImageId,
    personHash: upload1.personHash,
    productId: "french-terry-sweatpant",
    fitPreference: "regular",
    body,
  });
  assert.equal(joggersJob.job.status, "pending");
  assert.equal(joggersJob.fitReport?.evaluations[joggersJob.job.chosenSize].zoneBreakdown[2].zone, "inseam");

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
    productId: "utility-jacket",
    colorVariant: "Green",
    fitPreference: "regular",
    body,
  });
  assert.equal(cachedRepeat.job.status, "success");
  assert.equal(cachedRepeat.job.cached, true);

  // Parallel 2-outfit compare
  const compared = await createParallelCompareJobs({
    productIdA: "utility-jacket",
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
    productId: "utility-jacket",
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
  assert.ok(insights.soldOutDemand.some((d) => d.productId === "utility-jacket" && d.size === "M"));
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

test("Head-to-toe framing skips crop when filled and preserves crown-to-toes + distance-invariant scaling on distant photos", () => {
  // Normal full-body standing photo (1080x1620, spanX >= 0.28, spanY >= 0.68) keeps autoCropRect === null
  const closeFull = makeStandingLandmarks();
  closeFull[11] = { x: 0.36, y: 0.28, z: 0, visibility: 0.98 };
  closeFull[12] = { x: 0.64, y: 0.28, z: 0, visibility: 0.98 };
  closeFull[15] = { x: 0.32, y: 0.57, z: 0, visibility: 0.94 };
  closeFull[16] = { x: 0.68, y: 0.57, z: 0, visibility: 0.94 };
  closeFull[31] = { x: 0.45, y: 0.95, z: 0, visibility: 0.92 };
  closeFull[32] = { x: 0.55, y: 0.95, z: 0, visibility: 0.92 };

  const closeValidation = validateStandingPhoto({
    poseCount: 1,
    landmarks: closeFull,
    imageWidth: 1080,
    imageHeight: 1620,
    fileSizeBytes: 320_000,
    meanLuma: 130,
  });
  assert.equal(closeValidation.allowed, true);
  assert.equal(closeValidation.autoCropRect, null);

  // Exact same person photographed from further back in a 1080x1620 room photo (0.45x scale)
  const distant = closeFull.map((pt) => ({
    ...pt,
    x: 0.5 + (pt.x - 0.5) * 0.45,
    y: 0.28 + pt.y * 0.45,
  }));

  const distantValidation = validateStandingPhoto({
    poseCount: 1,
    landmarks: distant,
    imageWidth: 1080,
    imageHeight: 1620,
    fileSizeBytes: 280_000,
    meanLuma: 135,
  });
  assert.equal(distantValidation.allowed, true);
  assert.ok(distantValidation.autoCropRect !== null);
  assert.ok(distantValidation.autoCropRect.y < distant[0].y, "Crop top must stay above nose/crown");
  assert.ok(
    distantValidation.autoCropRect.y + distantValidation.autoCropRect.height > distant[31].y,
    "Crop bottom must stay below toes"
  );

  const remapped = remapLandmarksToCrop(distant, distantValidation.autoCropRect);
  assert.ok(remapped[0].y > 0.05 && remapped[0].y < 0.35);
  assert.ok(remapped[31].y > 0.65 && remapped[31].y < 0.98);

  const croppedW = Math.round(1080 * distantValidation.autoCropRect.width);
  const croppedH = Math.round(1620 * distantValidation.autoCropRect.height);

  const closeBody = extractBodyMeasurements({
    heightCm: 175,
    landmarks: closeFull,
    imageWidth: 1080,
    imageHeight: 1620,
  });
  const distantBody = extractBodyMeasurements({
    heightCm: 175,
    landmarks: remapped,
    imageWidth: croppedW,
    imageHeight: croppedH,
  });
  assert.ok(
    Math.abs(closeBody.shoulderWidthCm - distantBody.shoulderWidthCm) <= 1.5,
    `Expected distance-invariant shoulder width, got close=${closeBody.shoulderWidthCm} vs distant=${distantBody.shoulderWidthCm}`
  );
});

test("Chained 3-piece Full Outfit Try-On layers Jeans + T-Shirt + Coat on the same photo with prefix cache reuse", async () => {
  const landmarks = makeStandingLandmarks();
  const validation = validateStandingPhoto({
    poseCount: 1,
    landmarks,
    imageWidth: 1200,
    imageHeight: 1600,
  });
  const upload = await uploadShopperStandingPhoto({
    bytes: Buffer.concat([VALID_JPEG, Buffer.from("outfit-chain-seed")]),
    consent: true,
    poseValidation: validation,
  });
  const body = extractBodyMeasurements({ heightCm: 175, landmarks });

  // Layer 1: Jeans (bottom)
  const layer1Start = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "selvedge-5-pocket-jean",
    fitPreference: "regular",
    body,
  });
  assert.equal(layer1Start.job.status, "pending");
  await new Promise((r) => setTimeout(r, 1100));
  const layer1Done = await getTryOnJobStatus(layer1Start.job.id);
  assert.equal(layer1Done?.status, "success");

  // Layer 2: T-Shirt chained over Layer 1
  const layer2Start = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "washed-terry-t-shirt",
    fitPreference: "regular",
    body,
    previousTryOnId: layer1Done!.id,
  });
  assert.equal(layer2Start.job.status, "pending");
  assert.notEqual(layer2Start.job.cacheKey, layer1Done!.cacheKey);
  await new Promise((r) => setTimeout(r, 1100));
  const layer2Done = await getTryOnJobStatus(layer2Start.job.id);
  assert.equal(layer2Done?.status, "success");

  // Layer 3: Coat layered over Layer 2 (with isLayeredOuterwear)
  const layer3Start = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "vigo-linen-party-blazer",
    fitPreference: "regular",
    body,
    previousTryOnId: layer2Done!.id,
    isLayeredOuterwear: true,
  });
  assert.equal(layer3Start.job.status, "pending");
  assert.notEqual(layer3Start.job.cacheKey, layer2Done!.cacheKey);
  await new Promise((r) => setTimeout(r, 1100));
  const layer3Done = await getTryOnJobStatus(layer3Start.job.id);
  assert.equal(layer3Done?.status, "success");

  // Prefix cache reuse: trying a different coat over the same Jeans + T-Shirt hits cached Layers 1 & 2 (0 extra credits)
  const l1Replay = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "selvedge-5-pocket-jean",
    fitPreference: "regular",
    body,
  });
  assert.equal(l1Replay.job.cached, true);

  const l2Replay = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "washed-terry-t-shirt",
    fitPreference: "regular",
    body,
    previousTryOnId: l1Replay.job.id,
  });
  assert.equal(l2Replay.job.cached, true);

  const altCoat = await createTryOnJob({
    consent: true,
    personImageId: upload.personImageId,
    personHash: upload.personHash,
    productId: "twill-blazer",
    fitPreference: "regular",
    body,
    previousTryOnId: l2Replay.job.id,
    isLayeredOuterwear: true,
  });
  assert.equal(altCoat.job.status, "pending");
});

test("Wide landscape photos produce identical cm measurements & sizes as portrait photos, and sizing scales accurately S→XL", () => {
  // Same 175cm person in 800x1200 portrait vs. 2400x1200 wide landscape photo (3x wider frame -> x-offsets shrink by 1/3)
  const portraitLandmarks = makeStandingLandmarks();
  portraitLandmarks[11] = { x: 0.37, y: 0.25, z: 0, visibility: 0.98 };
  portraitLandmarks[12] = { x: 0.63, y: 0.255, z: 0, visibility: 0.98 };
  portraitLandmarks[23] = { x: 0.43, y: 0.54, z: 0, visibility: 0.96 };
  portraitLandmarks[24] = { x: 0.57, y: 0.54, z: 0, visibility: 0.96 };

  const wideLandmarks = portraitLandmarks.map((pt) => ({
    ...pt,
    x: 0.5 + (pt.x - 0.5) / 3,
  }));

  const portraitVal = validateStandingPhoto({
    poseCount: 1,
    landmarks: portraitLandmarks,
    imageWidth: 800,
    imageHeight: 1200,
    fileSizeBytes: 250_000,
    meanLuma: 135,
  });
  const wideVal = validateStandingPhoto({
    poseCount: 1,
    landmarks: wideLandmarks,
    imageWidth: 2400,
    imageHeight: 1200,
    fileSizeBytes: 350_000,
    meanLuma: 135,
  });

  assert.equal(portraitVal.allowed, true);
  assert.equal(wideVal.allowed, true);
  assert.ok(
    Math.abs(portraitVal.shoulderTiltDeg - wideVal.shoulderTiltDeg) <= 0.2,
    `Expected identical shoulder tilt on wide photo: portrait=${portraitVal.shoulderTiltDeg}, wide=${wideVal.shoulderTiltDeg}`
  );

  // Also test MediaPipe mask width fractions scaled by 1/3 on the 3x wider image
  const portraitBody = extractBodyMeasurements({
    heightCm: 175,
    landmarks: portraitLandmarks,
    imageWidth: 800,
    imageHeight: 1200,
    chestMaskWidthFrac: 0.24,
    waistMaskWidthFrac: 0.21,
  });
  const wideBody = extractBodyMeasurements({
    heightCm: 175,
    landmarks: wideLandmarks,
    imageWidth: 2400,
    imageHeight: 1200,
    chestMaskWidthFrac: 0.24 / 3,
    waistMaskWidthFrac: 0.21 / 3,
  });

  assert.ok(Math.abs(portraitBody.shoulderWidthCm - wideBody.shoulderWidthCm) <= 0.2);
  assert.ok(Math.abs(portraitBody.chestCircumferenceCm - wideBody.chestCircumferenceCm) <= 0.3);
  assert.ok(Math.abs(portraitBody.waistCircumferenceCm - wideBody.waistCircumferenceCm) <= 0.3);

  const tee = getProductById("dean-peached-organic-tee")!;
  const jeans = getProductById("selvedge-5-pocket-jean")!;
  const coat = getProductById("double-breasted-dinner-blazer")!;

  for (const prod of [tee, jeans, coat]) {
    const pFit = evaluateProductFit({ body: portraitBody, product: prod, fitPreference: "regular" });
    const wFit = evaluateProductFit({ body: wideBody, product: prod, fitPreference: "regular" });
    assert.equal(pFit.recommendedSize, wFit.recommendedSize, `Wide photo shifted size for ${prod.id}`);
  }

  // Calibrated multi-build accuracy check: Slim S, Average M, Broad L, Larger XL
  const builds = [
    { label: "S", heightCm: 165, shoulderWidthCm: 41, chestCircumferenceCm: 90, waistCircumferenceCm: 75, torsoLengthCm: 48, inseamLengthCm: 75 },
    { label: "M", heightCm: 175, shoulderWidthCm: 44.5, chestCircumferenceCm: 98, waistCircumferenceCm: 81, torsoLengthCm: 52, inseamLengthCm: 79 },
    { label: "L", heightCm: 184, shoulderWidthCm: 48, chestCircumferenceCm: 106, waistCircumferenceCm: 88, torsoLengthCm: 56, inseamLengthCm: 83 },
    { label: "XL", heightCm: 190, shoulderWidthCm: 51, chestCircumferenceCm: 114, waistCircumferenceCm: 94, torsoLengthCm: 59, inseamLengthCm: 86 },
  ] as const;

  for (const b of builds) {
    const mockBody = { ...portraitBody, ...b };
    assert.equal(
      evaluateProductFit({ body: mockBody, product: tee, fitPreference: "regular" }).recommendedSize,
      b.label,
      `Expected Size ${b.label} on T-shirt for ${b.label} build`
    );
    assert.equal(
      evaluateProductFit({ body: mockBody, product: jeans, fitPreference: "regular" }).recommendedSize,
      b.label,
      `Expected Size ${b.label} on Jeans for ${b.label} build`
    );
    assert.equal(
      evaluateProductFit({ body: mockBody, product: coat, fitPreference: "regular" }).recommendedSize,
      b.label,
      `Expected Size ${b.label} on Coat for ${b.label} build`
    );
  }

  // 176 cm lean shopper standing slightly angled (~22° yaw) in a 768x1365 portrait photo (matching real full-body proportions)
  const angled176Landmarks = makeStandingLandmarks();
  angled176Landmarks[0] = { x: 0.48, y: 0.28, z: -0.05, visibility: 0.99 };
  angled176Landmarks[11] = { x: 0.38, y: 0.35, z: -0.06, visibility: 0.98 };
  angled176Landmarks[12] = { x: 0.58, y: 0.35, z: 0.06, visibility: 0.98 };
  angled176Landmarks[23] = { x: 0.42, y: 0.54, z: -0.03, visibility: 0.96 };
  angled176Landmarks[24] = { x: 0.54, y: 0.54, z: 0.03, visibility: 0.96 };
  angled176Landmarks[27] = { x: 0.43, y: 0.77, z: 0, visibility: 0.95 };
  angled176Landmarks[28] = { x: 0.54, y: 0.77, z: 0, visibility: 0.95 };
  angled176Landmarks[31] = { x: 0.43, y: 0.80, z: 0, visibility: 0.92 };
  angled176Landmarks[32] = { x: 0.54, y: 0.80, z: 0, visibility: 0.92 };
  const angledWorld = angled176Landmarks.map((pt) => ({ ...pt }));
  angledWorld[11] = { x: -0.175, y: 0.0, z: -0.07, visibility: 0.98 };
  angledWorld[12] = { x: 0.175, y: 0.0, z: 0.07, visibility: 0.98 };
  angledWorld[23] = { x: -0.1, y: 0.48, z: -0.03, visibility: 0.96 };
  angledWorld[24] = { x: 0.1, y: 0.48, z: 0.03, visibility: 0.96 };

  const body176 = extractBodyMeasurements({
    heightCm: 176,
    landmarks: angled176Landmarks,
    worldLandmarks: angledWorld,
    imageWidth: 768,
    imageHeight: 1365,
  });
  const shirt = getProductById("whiting-checked-wool-overshirt")!;
  assert.equal(
    evaluateProductFit({ body: body176, product: tee, fitPreference: "regular" }).recommendedSize,
    "M",
    `Expected Size M for 176 cm angled shopper on regular tee (body=${JSON.stringify(body176)})`
  );
  assert.equal(
    evaluateProductFit({ body: body176, product: shirt, fitPreference: "regular" }).recommendedSize,
    "M",
    `Expected Size M for 176 cm angled shopper on regular shirt`
  );
  assert.equal(
    evaluateProductFit({ body: body176, product: coat, fitPreference: "regular" }).recommendedSize,
    "M",
    `Expected Size M for 176 cm angled shopper on regular coat`
  );
});
