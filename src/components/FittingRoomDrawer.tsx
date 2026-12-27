"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import BeforeAfterSlider from "@/components/BeforeAfterSlider";
import ThreeDTurntable from "@/components/ThreeDTurntable";
import { getClientTryOnCache, setClientTryOnCache } from "@/lib/clientTryOnCache";
import {
  prepareStandingPhotoInBrowser,
  recolorUpperGarmentOnCanvas,
  renderPracticeCompositePreview,
} from "@/lib/clientVision";
import { extractBodyMeasurements } from "@/lib/bodyMath";
import { SavedFitPass, saveFitPass } from "@/lib/fitPassStorage";
import { initTelemetry, trackEvent } from "@/lib/telemetry";
import {
  BodyMeasurementsCm,
  CustomGarmentMeasurements,
  FitBadge,
  FitPreference,
  FitReport,
  GarmentCategory,
  PhotoValidationResult,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  ThreeDJobRecord,
  ThreeDMode,
  TryOnJobRecord,
} from "@/types/truefit";

export interface CustomSandboxSpec {
  title: string;
  category: GarmentCategory;
  imageUrl?: string;
  imageFile?: File;
  previewDataUrl: string;
  measurementsCm?: CustomGarmentMeasurements;
}

export interface FittingRoomDrawerProps {
  open: boolean;
  product: ProductItem;
  customSandbox?: CustomSandboxSpec | null;
  initialSize: SizeCode;
  fitPass: SavedFitPass | null;
  mockMode: boolean;
  onFitPassUpdated: (nextPass: SavedFitPass) => void;
  onSyncTryOnToCloud?: (entry: {
    id: string;
    productId: string;
    displayTitle: string;
    size: SizeCode;
    resultUrl: string;
    createdAt: string;
  }) => void;
  onSelectProductFromOos?: (productId: string) => void;
  onAddToCart: (item: {
    productId: string;
    title: string;
    price: number;
    currency: "INR" | "USD";
    size: SizeCode;
    fitLabel: string;
    colorName: string;
    imageUrl: string;
  }) => void;
  onClose: () => void;
}

function cmToFeetInches(cm: number): string {
  const totalIn = Math.round(cm / 2.54);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  return `${ft}'${inch}"`;
}

function badgeColors(badge: FitBadge): { bg: string; color: string; dot: string } {
  switch (badge) {
    case "too_tight":
      return { bg: "#fee2e2", color: "#b91c1c", dot: "#ef4444" };
    case "fitted_snug":
      return { bg: "#fef3c7", color: "#92400e", dot: "#f59e0b" };
    case "just_right":
      return { bg: "#dcfce7", color: "#15803d", dot: "#10b981" };
    case "relaxed_loose":
      return { bg: "#e0e7ff", color: "#3730a3", dot: "#4f46e5" };
  }
}

export default function FittingRoomDrawer({
  open,
  product,
  customSandbox,
  initialSize,
  fitPass,
  mockMode,
  onFitPassUpdated,
  onSyncTryOnToCloud,
  onSelectProductFromOos,
  onAddToCart,
  onClose,
}: FittingRoomDrawerProps) {
  const [step, setStep] = useState<1 | 2 | 3>(fitPass ? 2 : 1);
  const [consent, setConsent] = useState(Boolean(fitPass));
  const [heightCm, setHeightCm] = useState(fitPass?.heightCm ?? 170);
  const [fitPreference, setFitPreference] = useState<FitPreference>(
    fitPass?.fitPreference ?? "regular"
  );

  // Shopper Photo State
  const [previewDataUrl, setPreviewDataUrl] = useState<string>(fitPass?.previewDataUrl ?? "");
  const [validation, setValidation] = useState<PhotoValidationResult | null>(
    fitPass?.validation ?? null
  );
  const [body, setBody] = useState<BodyMeasurementsCm | null>(fitPass?.body ?? null);
  const [personImageId, setPersonImageId] = useState<string>(fitPass?.personImageId ?? "");
  const [personHash, setPersonHash] = useState<string>(fitPass?.personHash ?? "");
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Camera 3-Second Auto-Snap State
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  // QR Code Phone Handoff State
  const [qrSession, setQrSession] = useState<{ token: string; mobileUrl: string } | null>(null);

  // Step 2: Fit X-Ray & Clothsy Try-On State
  const [fitReport, setFitReport] = useState<FitReport | null>(null);
  const [selectedSize, setSelectedSize] = useState<SizeCode>(initialSize);
  const [tryOnJob, setTryOnJob] = useState<TryOnJobRecord | null>(null);
  const [tryOnLoading, setTryOnLoading] = useState(false);
  const [tryOnError, setTryOnError] = useState<string | null>(null);
  const [stageView, setStageView] = useState<"xray" | "slider">("xray");
  const [displayImageUrl, setDisplayImageUrl] = useState<string>("");
  const [baseTryOnImageUrl, setBaseTryOnImageUrl] = useState<string>("");
  const [activeColorIdx, setActiveColorIdx] = useState(0);

  // Out-of-Stock Notify State
  const [notifyContact, setNotifyContact] = useState("");
  const [notifySentMsg, setNotifySentMsg] = useState<string | null>(null);

  // Step 3: 360° 3D State
  const [threeDMode, setThreeDMode] = useState<ThreeDMode>("fast");
  const [threeDJob, setThreeDJob] = useState<ThreeDJobRecord | null>(null);
  const [threeDLoading, setThreeDLoading] = useState(false);

  // Sync if SavedFitPass changes from navbar or initial mount
  useEffect(() => {
    if (fitPass && !personImageId) {
      setConsent(true);
      setHeightCm(fitPass.heightCm);
      setFitPreference(fitPass.fitPreference);
      setPreviewDataUrl(fitPass.previewDataUrl);
      setValidation(fitPass.validation);
      setBody(fitPass.body);
      setPersonImageId(fitPass.personImageId);
      setPersonHash(fitPass.personHash);
      setStep(2);
    }
  }, [fitPass, personImageId]);

  // Reset product-specific state when user clicks a different SKU or Judge Sandbox item
  useEffect(() => {
    if (!open) return;
    void initTelemetry();
    setFitReport(null);
    setTryOnJob(null);
    setTryOnError(null);
    setThreeDJob(null);
    setActiveColorIdx(0);
    setNotifySentMsg(null);
    setDisplayImageUrl("");
    setBaseTryOnImageUrl("");
    if (personImageId && body) {
      setStep(2);
      void runFitAndTryOn({
        targetSize: undefined,
        forceOos: false,
      });
    } else {
      setStep(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product.id, customSandbox?.previewDataUrl]);

  // Stop webcam cleanly on close
  useEffect(() => {
    if (!open && streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraOpen(false);
    }
  }, [open]);

  // QR Handoff 2-second poll
  useEffect(() => {
    if (!qrSession) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/qr-handoff/${qrSession.token}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          session?: {
            status: string;
            personImageId?: string;
            imageDataUrl?: string;
            heightCm?: number;
            fitPreference?: FitPreference;
            body?: BodyMeasurementsCm;
          };
        };
        if (data.session?.status === "ready" && data.session.imageDataUrl) {
          setQrSession(null);
          setPreviewDataUrl(data.session.imageDataUrl);
          if (data.session.personImageId) setPersonImageId(data.session.personImageId);
          if (data.session.heightCm) setHeightCm(data.session.heightCm);
          if (data.session.fitPreference) setFitPreference(data.session.fitPreference);
          if (data.session.body) setBody(data.session.body);
          setConsent(true);
          setStep(2);
        }
      } catch {
        // Keep polling gently
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [qrSession]);

  if (!open) return null;

  async function handleStandingFilePicked(rawFile: File) {
    if (!consent) {
      setPhotoError("Please tick the 18+ adult permission box first.");
      return;
    }
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const prepared = await prepareStandingPhotoInBrowser(rawFile, heightCm);
      setPreviewDataUrl(prepared.dataUrl);
      setValidation(prepared.validation);

      if (!prepared.validation.allowed) {
        setPhotoError(prepared.validation.message);
        void trackEvent("selfie_blocked", { ok: true, meta: { reason: prepared.validation.code } });
        // Log blocked selfie on backend so Store Owner View records saved credit
        void fetch("/api/photo/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            poseCount: prepared.validation.code === "NO_PERSON_DETECTED" ? 0 : 1,
            landmarks: [],
            imageWidth: prepared.width,
            imageHeight: prepared.height,
          }),
        });
        return;
      }

      void trackEvent("photo_validated", {
        ok: true,
        meta: {
          mediapipe: prepared.usedLiveMediaPipe,
          depthAnything: prepared.usedDepthAnything,
        },
      });
      if (prepared.usedDepthAnything) {
        void trackEvent("depth_estimated", { ok: true });
      }
      setBody(prepared.body);

      // Silent upload to Clothsy (/api/upload) for 24h reuse
      const form = new FormData();
      form.append("photo", prepared.file);
      form.append("consent", "true");
      form.append("poseValidation", JSON.stringify(prepared.validation));

      const upRes = await fetch("/api/upload", { method: "POST", body: form });
      const upJson = (await upRes.json()) as {
        personImageId?: string;
        personHash?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!upRes.ok || !upJson.personImageId) {
        throw new Error(upJson.error ?? "Photo upload failed.");
      }

      setPersonImageId(upJson.personImageId);
      setPersonHash(upJson.personHash ?? "");

      if (prepared.body) {
        const nextPass: SavedFitPass = {
          heightCm,
          fitPreference,
          personImageId: upJson.personImageId,
          personHash: upJson.personHash ?? "",
          expiresAt: upJson.expiresAt ?? new Date(Date.now() + 23 * 3600 * 1000).toISOString(),
          previewDataUrl: prepared.dataUrl,
          body: prepared.body,
          validation: prepared.validation,
          savedAt: new Date().toISOString(),
        };
        saveFitPass(nextPass);
        onFitPassUpdated(nextPass);
      }

      setStep(2);
      await runFitAndTryOn({
        overrideBody: prepared.body ?? undefined,
        overrideValidation: prepared.validation,
        overridePersonImageId: upJson.personImageId,
        overridePersonHash: upJson.personHash ?? "",
        overridePreviewUrl: prepared.dataUrl,
      });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not process photo.");
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function startLiveCameraAutoSnap() {
    if (!consent) {
      setPhotoError("Please tick the 18+ adult permission box first.");
      return;
    }
    setPhotoError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 1280 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      // Hands-Free 3-Second Auto-Snap Timer
      setCountdown(3);
      let secs = 3;
      const tick = setInterval(() => {
        secs -= 1;
        if (secs > 0) {
          setCountdown(secs);
        } else {
          clearInterval(tick);
          setCountdown(null);
          captureFromVideo();
        }
      }, 1000);
    } catch {
      setPhotoError("Camera permission was denied or unavailable. Upload a standing photo instead.");
    }
  }

  function captureFromVideo() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          void handleStandingFilePicked(
            new File([blob], "camera-standing.jpg", { type: "image/jpeg" })
          );
        }
      },
      "image/jpeg",
      0.9
    );
  }

  async function startQrPhoneHandoff() {
    try {
      const res = await fetch("/api/qr-handoff", { method: "POST" });
      const data = (await res.json()) as { token: string; mobileCaptureUrl: string };
      setQrSession({ token: data.token, mobileUrl: data.mobileCaptureUrl });
      void trackEvent("qr_handoff_used", { ok: true });
    } catch {
      setPhotoError("Could not start QR phone handoff.");
    }
  }

  async function runFitAndTryOn(opts?: {
    targetSize?: SizeCode;
    forceOos?: boolean;
    overrideBody?: BodyMeasurementsCm;
    overrideValidation?: PhotoValidationResult;
    overridePersonImageId?: string;
    overridePersonHash?: string;
    overridePreviewUrl?: string;
    overrideFitPref?: FitPreference;
  }) {
    const activeBody = opts?.overrideBody ?? body;
    const activePersonId = opts?.overridePersonImageId ?? personImageId;
    const activePersonHash = opts?.overridePersonHash ?? personHash;
    const activePreview = opts?.overridePreviewUrl ?? previewDataUrl;
    const activePref = opts?.overrideFitPref ?? fitPreference;
    const activeValidation = opts?.overrideValidation ?? validation;

    if (!activeBody || !activePersonId) {
      setStep(1);
      return;
    }

    // Re-scale body height cleanly if user changed height slider after upload
    const scaledBody =
      Math.abs(activeBody.heightCm - heightCm) > 0.5
        ? extractBodyMeasurements({
            heightCm,
            landmarks: [
              { x: 0.5, y: 0.14, visibility: 0.98 },
              ...Array.from({ length: 10 }, () => ({ x: 0.5, y: 0.2, visibility: 0.9 })),
              { x: 0.39, y: activeBody.shoulderYNorm, visibility: 0.98 },
              { x: 0.61, y: activeBody.shoulderYNorm, visibility: 0.98 },
              ...Array.from({ length: 10 }, () => ({ x: 0.5, y: 0.4, visibility: 0.9 })),
              { x: 0.43, y: activeBody.hipYNorm, visibility: 0.96 },
              { x: 0.57, y: activeBody.hipYNorm, visibility: 0.96 },
            ],
          })
        : activeBody;

    setTryOnLoading(true);
    setTryOnError(null);
    setTryOnJob(null);

    const cacheKeyInput = {
      personHash: activePersonHash || activePersonId,
      productId: customSandbox ? "custom" : product.id,
      size: opts?.targetSize ?? ("AUTO" as SizeCode),
      fitPreference: activePref,
    };

    // 0ms Browser RAM Cache Hit when re-opening a previously viewed try-on in this session
    if (!customSandbox && !opts?.forceOos) {
      const ramHit = getClientTryOnCache(cacheKeyInput);
      if (ramHit) {
        if (ramHit.fitReport) {
          setFitReport(ramHit.fitReport);
          setSelectedSize(opts?.targetSize ?? ramHit.fitReport.recommendedSize);
        }
        setTryOnJob({ ...ramHit.job, cached: true, latencyMs: 1 });
        setBaseTryOnImageUrl(ramHit.displayUrl);
        setDisplayImageUrl(ramHit.displayUrl);
        setTryOnLoading(false);
        return;
      }
    }

    const tryOnStartedMs = Date.now();
    void trackEvent("tryon_started", {
      meta: { size: opts?.targetSize ?? "AUTO", mockMode },
    });

    try {
      const payloadMeta = {
        consent: true,
        personImageId: activePersonId,
        personHash: activePersonHash,
        productId: customSandbox ? undefined : product.id,
        fitPreference: activePref,
        requestedSize: opts?.targetSize,
        body: scaledBody,
        poseValidation: activeValidation ?? undefined,
        forceOutOfStockOverride: opts?.forceOos ?? false,
        customGarment: customSandbox
          ? {
              imageUrl: customSandbox.imageUrl,
              title: customSandbox.title,
              category: customSandbox.category,
              measurementsCm: customSandbox.measurementsCm,
            }
          : undefined,
      };

      let startRes: Response;
      if (customSandbox?.imageFile) {
        const form = new FormData();
        form.append("customGarmentFile", customSandbox.imageFile);
        form.append("payload", JSON.stringify(payloadMeta));
        startRes = await fetch("/api/tryon", { method: "POST", body: form });
      } else {
        startRes = await fetch("/api/tryon", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payloadMeta),
        });
      }

      const startData = (await startRes.json()) as {
        job?: TryOnJobRecord;
        fitReport?: FitReport | null;
        error?: string;
      };

      if (!startRes.ok || !startData.job) {
        throw new Error(startData.error ?? "Could not run try-on.");
      }

      if (startData.fitReport) {
        setFitReport(startData.fitReport);
        setSelectedSize(opts?.targetSize ?? startData.fitReport.recommendedSize);
      }

      let currentJob = startData.job;
      setTryOnJob(currentJob);

      // Out-of-stock pre-check stopped BEFORE spending a credit
      if (currentJob.status === "blocked_out_of_stock") {
        setTryOnLoading(false);
        return;
      }

      // Real-time Server-Sent Events stream with adaptive fallback polling
      if (currentJob.status === "pending") {
        currentJob = await new Promise<TryOnJobRecord>((resolve) => {
          let settled = false;
          const finish = (j: TryOnJobRecord) => {
            if (settled) return;
            settled = true;
            resolve(j);
          };

          if (typeof EventSource !== "undefined") {
            const es = new EventSource(`/api/tryon/${currentJob.id}/stream`);
            es.onmessage = (ev) => {
              try {
                const msg = JSON.parse(ev.data) as { job?: TryOnJobRecord };
                if (msg.job) {
                  setTryOnJob(msg.job);
                  if (msg.job.status !== "pending") {
                    es.close();
                    finish(msg.job);
                  }
                }
              } catch {
                // Ignore malformed SSE packet
              }
            };
            es.onerror = () => {
              es.close();
              void (async () => {
                for (let a = 0; a < 45 && !settled; a += 1) {
                  await new Promise((r) => setTimeout(r, 950));
                  const pRes = await fetch(`/api/tryon/${currentJob.id}`);
                  if (!pRes.ok) continue;
                  const pJson = (await pRes.json()) as { job: TryOnJobRecord };
                  setTryOnJob(pJson.job);
                  if (pJson.job.status !== "pending") {
                    finish(pJson.job);
                    break;
                  }
                }
                finish(currentJob);
              })();
            };
          } else {
            void (async () => {
              for (let a = 0; a < 45 && !settled; a += 1) {
                await new Promise((r) => setTimeout(r, 950));
                const pRes = await fetch(`/api/tryon/${currentJob.id}`);
                if (!pRes.ok) continue;
                const pJson = (await pRes.json()) as { job: TryOnJobRecord };
                setTryOnJob(pJson.job);
                if (pJson.job.status !== "pending") {
                  finish(pJson.job);
                  break;
                }
              }
              finish(currentJob);
            })();
          }
        });
      }

      if (currentJob.status === "failed") {
        setTryOnError(currentJob.message ?? "Try-on could not finish.");
        return;
      }

      const garmentVisual = customSandbox?.previewDataUrl ?? product.imageUrl;
      const shownUrl =
        currentJob.mockMode && activePreview
          ? await renderPracticeCompositePreview({
              personDataUrl: activePreview,
              garmentImageUrl: garmentVisual,
              shoulderYNorm: scaledBody.shoulderYNorm,
              hemLineYNorm:
                startData.fitReport?.evaluations[opts?.targetSize ?? startData.fitReport.recommendedSize]
                  .hemLineYNorm ?? 0.62,
            })
          : currentJob.resultUrl || activePreview;

      setBaseTryOnImageUrl(shownUrl);
      setDisplayImageUrl(shownUrl);
      void trackEvent("tryon_completed", {
        durationMs: Date.now() - tryOnStartedMs,
        ok: true,
        meta: {
          cached: Boolean(currentJob.cached),
          mockMode: currentJob.mockMode,
        },
      });

      if (!customSandbox) {
        setClientTryOnCache(cacheKeyInput, {
          job: currentJob,
          fitReport: startData.fitReport ?? null,
          displayUrl: shownUrl,
          cachedAtMs: Date.now(),
        });
      }
      if (onSyncTryOnToCloud && currentJob.status === "success") {
        onSyncTryOnToCloud({
          id: currentJob.id,
          productId: product.id,
          displayTitle: customSandbox ? customSandbox.title : product.displayTitle,
          size: opts?.targetSize ?? startData.fitReport?.recommendedSize ?? selectedSize,
          resultUrl: currentJob.resultUrl ?? shownUrl,
          createdAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setTryOnError(err instanceof Error ? err.message : "Try-on failed.");
    } finally {
      setTryOnLoading(false);
    }
  }

  async function handleColorSwatchClick(idx: number) {
    setActiveColorIdx(idx);
    void trackEvent("color_swatch_changed", { ok: true, meta: { swatchIndex: idx } });
    if (!baseTryOnImageUrl) return;
    if (idx === 0) {
      setDisplayImageUrl(baseTryOnImageUrl);
      return;
    }
    const targetHex = product.colors[idx]?.hex;
    if (!targetHex) return;
    const recolored = await recolorUpperGarmentOnCanvas({
      sourceImageUrl: baseTryOnImageUrl,
      targetHex,
      shoulderYNorm: body?.shoulderYNorm,
      hipYNorm: body?.hipYNorm,
    });
    setDisplayImageUrl(recolored);
  }

  async function handleOpen3DSpin(requestedMode?: ThreeDMode) {
    const modeToUse = requestedMode ?? threeDMode;
    setStep(3);
    setThreeDLoading(true);
    try {
      const res = await fetch("/api/3d", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tryOnId: tryOnJob?.id,
          imageUrl: displayImageUrl || customSandbox?.previewDataUrl || product.imageUrl,
          mode: modeToUse,
        }),
      });
      const json = (await res.json()) as { job: ThreeDJobRecord };
      setThreeDJob(json.job);
      void trackEvent("3d_generated", { ok: json.job.status !== "failed", meta: { mode: modeToUse } });
    } catch {
      setThreeDJob({
        jobId: "err",
        mode: modeToUse,
        status: "failed",
        cached: false,
        mockMode,
        glbUrl: null,
        disclosure: "",
        estimatedSeconds: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        message: "Could not reach 3D worker.",
      });
    } finally {
      setThreeDLoading(false);
    }
  }

  async function handleRestockAlert() {
    if (!notifyContact.trim()) return;
    try {
      const res = await fetch("/api/restock-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          size: selectedSize,
          contact: notifyContact,
        }),
      });
      const json = (await res.json()) as { message?: string };
      setNotifySentMsg(json.message ?? `Saved alert for Size ${selectedSize}!`);
      setNotifyContact("");
    } catch {
      setNotifySentMsg("Saved restock request locally.");
    }
  }

  const activeEval = fitReport?.evaluations[selectedSize];
  const shoulderDetail = activeEval?.zoneBreakdown[0];
  const shoulderBadge = badgeColors(shoulderDetail?.status ?? "just_right");
  const photoReady = Boolean(personImageId && body);

  return (
    <div
      className="tf-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Virtual Fitting Room"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="tf-drawer-panel">
        {/* Option 2 Header */}
        <div className="tf-drawer-header">
          <div>
            <h2 className="font-display" style={{ fontSize: "1.18rem", fontWeight: 800 }}>
              Virtual Fitting Room
            </h2>
            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
              {customSandbox ? customSandbox.title : product.displayTitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Virtual Fitting Room"
            style={{
              border: "none",
              background: "#f1f5f9",
              width: 34,
              height: 34,
              borderRadius: 999,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#334155",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Guided 3-Step Segmented Pill Bar (Option 2) */}
        <div style={{ padding: "10px 22px 0 22px" }}>
          <div className="tf-step-tabs">
            <button
              type="button"
              className={`tf-step-tab ${step === 1 ? "active" : ""}`}
              onClick={() => setStep(1)}
            >
              <span>1. Photo &amp; Height</span>
              {photoReady && (
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 999,
                    background: "#10b981",
                    color: "#fff",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Check size={11} strokeWidth={3} />
                </span>
              )}
            </button>

            <button
              type="button"
              className={`tf-step-tab ${step === 2 ? "active" : ""}`}
              disabled={!photoReady}
              onClick={() => {
                if (photoReady) setStep(2);
              }}
            >
              2. Fit X-Ray
            </button>

            <button
              type="button"
              className={`tf-step-tab ${step === 3 ? "active" : ""}`}
              disabled={!photoReady}
              onClick={() => {
                if (photoReady) void handleOpen3DSpin();
              }}
            >
              3. 360° Spin
            </button>
          </div>
        </div>

        <div className="tf-drawer-body">
          {/* ================= STEP 1: PHOTO, HEIGHT & SELFIE BLOCKER ================= */}
          {step === 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Consent Checkbox */}
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  background: "#f8fafc",
                  border: consent ? "1.5px solid #10b981" : "1.5px solid #fda4af",
                  borderRadius: 12,
                  padding: "10px 12px",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                  color: "#0f172a",
                }}
              >
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>
                  <strong>I confirm I am 18+</strong> and agree to virtual try-on processing.
                  <span style={{ display: "block", fontSize: "0.73rem", color: "#64748b" }}>
                    Never upload photos of minors. Photos auto-delete after 24 hours.
                  </span>
                </span>
              </label>

              {/* Height Slider + Fit Preference (Zero personal weight/build questions!) */}
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 14,
                  padding: 14,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.84rem",
                      marginBottom: 6,
                    }}
                  >
                    <strong>Your Height</strong>
                    <span style={{ color: "#4338ca", fontWeight: 800 }}>
                      {cmToFeetInches(heightCm)} ({heightCm} cm)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={145}
                    max={205}
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#4338ca" }}
                  />
                </div>

                <div>
                  <div style={{ fontSize: "0.84rem", fontWeight: 700, marginBottom: 6 }}>
                    How Do You Like Clothes to Fit?
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                    {(["slim", "regular", "relaxed"] as FitPreference[]).map((pref) => (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => setFitPreference(pref)}
                        style={{
                          padding: "8px 6px",
                          borderRadius: 10,
                          border:
                            fitPreference === pref
                              ? "1.5px solid #4338ca"
                              : "1.5px solid #cbd5e1",
                          background: fitPreference === pref ? "#eef2ff" : "#ffffff",
                          color: fitPreference === pref ? "#4338ca" : "#334155",
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          textTransform: "capitalize",
                        }}
                      >
                        {pref === "slim"
                          ? "Slim / Fitted"
                          : pref === "regular"
                          ? "Regular"
                          : "Relaxed / Loose"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Upload / Camera Auto-Snap / QR Phone Bridge */}
              <div
                style={{
                  border: "2px dashed #cbd5e1",
                  borderRadius: 14,
                  padding: 16,
                  background: "#f8fafc",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>
                  Upload 1 Standing Front Photo (Head-to-Hips or Full Body)
                </div>
                <p style={{ fontSize: "0.76rem", color: "#64748b", lineHeight: 1.4 }}>
                  Close-up face selfies are automatically blocked so your credits aren’t wasted.
                  Tip: wearing your own favorite jeans lets you match your full outfit in 1 credit!
                </p>

                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  <label
                    className="tf-primary-indigo-btn"
                    style={{ width: "auto", padding: "10px 14px", fontSize: "0.82rem", cursor: "pointer" }}
                  >
                    <Upload size={15} />
                    {processingPhoto ? "Checking Photo…" : "Choose Photo"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleStandingFilePicked(f);
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    className="tf-action-chip"
                    onClick={() => void startLiveCameraAutoSnap()}
                  >
                    <Camera size={15} />
                    3s Auto-Snap Camera
                  </button>

                  <button
                    type="button"
                    className="tf-action-chip"
                    onClick={() => void startQrPhoneHandoff()}
                  >
                    <QrCode size={15} />
                    Use My Phone
                  </button>
                </div>

                {/* Live Camera Box */}
                {cameraOpen && (
                  <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", marginTop: 8 }}>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      style={{ width: "100%", maxHeight: 280, objectFit: "cover", borderRadius: 12 }}
                    />
                    {countdown !== null && (
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "rgba(15,23,42,0.35)",
                          color: "#fff",
                          fontSize: "3.2rem",
                          fontWeight: 800,
                        }}
                      >
                        {countdown}
                      </div>
                    )}
                  </div>
                )}

                {/* QR Code Phone Bridge Box */}
                {qrSession && (
                  <div
                    style={{
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: 12,
                      padding: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      textAlign: "left",
                      marginTop: 6,
                    }}
                  >
                    <QRCodeSVG value={qrSession.mobileUrl} size={86} />
                    <div style={{ fontSize: "0.78rem", color: "#334155" }}>
                      <strong>Scan with your phone camera</strong>
                      <p style={{ marginTop: 4, color: "#64748b" }}>
                        Take or upload your standing photo on your phone — it appears here automatically!
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Hard Selfie Blocker Alert */}
              {photoError && (
                <div
                  role="alert"
                  style={{
                    background: "#fff1f2",
                    border: "1.5px solid #fda4af",
                    borderRadius: 12,
                    padding: "11px 13px",
                    color: "#9f1239",
                    fontSize: "0.82rem",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                  }}
                >
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>Photo Blocked (0 Credits Used):</strong> {photoError}
                  </div>
                </div>
              )}

              {/* Photo Gatekeeper Pass Summary */}
              {validation?.allowed && (
                <div
                  style={{
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "0.78rem",
                    color: "#065f46",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={16} />
                    {validation.message} (Tilt {validation.cameraPitchDeg}°)
                  </span>
                  <button
                    type="button"
                    className="tf-primary-indigo-btn"
                    style={{ width: "auto", padding: "6px 12px", fontSize: "0.78rem" }}
                    onClick={() => {
                      setStep(2);
                      void runFitAndTryOn();
                    }}
                  >
                    See Fit &amp; Try-On →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ================= STEP 2: OPTION 2 FIT X-RAY + VISUAL TRY-ON ================= */}
          {step === 2 && (
            <>
              {/* Out-of-Stock Pre-Check Guard (Before Calling Clothsy!) */}
              {tryOnJob?.status === "blocked_out_of_stock" && fitReport && (
                <div
                  style={{
                    background: "#fff1f2",
                    border: "1.5px solid #fda4af",
                    borderRadius: 14,
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#be123c", fontWeight: 800 }}>
                    <AlertTriangle size={18} />
                    Out-of-Stock Pre-Check — 0 Clothsy Credits Spent!
                  </div>
                  <p style={{ fontSize: "0.84rem", color: "#881337" }}>
                    {fitReport.stockPreCheck.headline}
                  </p>
                  {fitReport.stockPreCheck.closestInStockSize && (
                    <button
                      type="button"
                      className="tf-primary-indigo-btn"
                      onClick={() => {
                        const alt = fitReport.stockPreCheck.closestInStockSize!;
                        setSelectedSize(alt);
                        void runFitAndTryOn({ targetSize: alt });
                      }}
                    >
                      Try Closest In-Stock Size {fitReport.stockPreCheck.closestInStockSize} →
                    </button>
                  )}

                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="text"
                      placeholder="Email or phone to notify when back"
                      value={notifyContact}
                      onChange={(e) => setNotifyContact(e.target.value)}
                      style={{
                        flex: 1,
                        border: "1px solid #fecdd3",
                        borderRadius: 8,
                        padding: "7px 10px",
                        fontSize: "0.8rem",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleRestockAlert()}
                      style={{
                        border: "none",
                        background: "#0f172a",
                        color: "#fff",
                        borderRadius: 8,
                        padding: "7px 12px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <Bell size={13} /> Notify Me
                    </button>
                  </div>
                  {notifySentMsg && (
                    <div style={{ fontSize: "0.76rem", color: "#0f766e", fontWeight: 700 }}>
                      ✓ {notifySentMsg}
                    </div>
                  )}

                  {fitReport.stockPreCheck.similarInStockProductIds.length > 0 && onSelectProductFromOos && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectProductFromOos(fitReport.stockPreCheck.similarInStockProductIds[0])
                      }
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#fff",
                        borderRadius: 8,
                        padding: "7px 10px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        color: "#0f172a",
                      }}
                    >
                      Browse Similar In-Stock Item in Size {fitReport.recommendedSize}
                    </button>
                  )}
                </div>
              )}

              {/* Option 2 Stage Container */}
              {tryOnJob?.status !== "blocked_out_of_stock" && (
                <div className="tf-stage">
                  {/* Top-Left Pill: Height • Fit Preference */}
                  <div className="tf-stage-pill">
                    {cmToFeetInches(heightCm)} •{" "}
                    {fitPreference === "slim"
                      ? "Slim Fit"
                      : fitPreference === "relaxed"
                      ? "Relaxed Fit"
                      : "Regular Fit"}
                    {tryOnJob?.cached && (
                      <span style={{ marginLeft: 6, color: "#0f766e" }}>• Instant Cache</span>
                    )}
                  </div>

                  {/* Stage Mode Toggle Pill (Fit X-Ray vs Before/After Slider) */}
                  {!tryOnLoading && displayImageUrl && previewDataUrl && (
                    <button
                      type="button"
                      onClick={() => setStageView((v) => (v === "xray" ? "slider" : "xray"))}
                      style={{
                        position: "absolute",
                        bottom: 12,
                        left: 12,
                        zIndex: 8,
                        background: "rgba(15,23,42,0.82)",
                        color: "#fff",
                        border: "none",
                        borderRadius: 999,
                        padding: "5px 11px",
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <SlidersHorizontal size={13} />
                      {stageView === "xray" ? "Before / After Slider" : "Show Fit X-Ray Callouts"}
                    </button>
                  )}

                  {/* Shimmer Loading State */}
                  {tryOnLoading && (
                    <div
                      className="tf-shimmer"
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 24,
                        textAlign: "center",
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: "1rem", color: "#0f172a" }}>
                        {tryOnJob?.mockMode
                          ? "Creating Practice Mode preview…"
                          : "Draping outfit with Clothsy AI (~15–25s)…"}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "#475569", marginTop: 6 }}>
                        Checking size {selectedSize} proportions on your {cmToFeetInches(heightCm)} frame…
                      </div>
                    </div>
                  )}

                  {!tryOnLoading && tryOnError && (
                    <div style={{ padding: 24, textAlign: "center", color: "#be123c" }}>
                      <strong>{tryOnError}</strong>
                    </div>
                  )}

                  {!tryOnLoading && !tryOnError && displayImageUrl && (
                    <>
                      {stageView === "slider" && previewDataUrl ? (
                        <BeforeAfterSlider beforeUrl={previewDataUrl} afterUrl={displayImageUrl} />
                      ) : (
                        <>
                          <img
                            src={displayImageUrl}
                            alt="Virtual try-on preview"
                            className="tf-stage-img"
                          />

                          {/* Option 2 Shoulder Callout Pill */}
                          {shoulderDetail && (
                            <div
                              className="tf-xray-shoulder-pill"
                              style={{ background: shoulderBadge.bg, color: shoulderBadge.color }}
                            >
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: 99,
                                  background: shoulderBadge.dot,
                                }}
                              />
                              Shoulders: {shoulderDetail.summary.split(" (")[0]}
                            </div>
                          )}

                          {/* Option 2 Dynamic Red Dashed Hem Line */}
                          {activeEval && (
                            <div
                              className="tf-hem-line-wrap"
                              style={{ top: `${Math.round(activeEval.hemLineYNorm * 100)}%` }}
                            >
                              <div className="tf-hem-dashed" />
                              <span className="tf-hem-pill">
                                Hem ends here (Size {selectedSize})
                              </span>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* 0-Credit Color Swatch Strip */}
              {!customSandbox && product.colors.length > 1 && displayImageUrl && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: "0.78rem",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 10,
                    padding: "7px 10px",
                  }}
                >
                  <span style={{ fontWeight: 700, color: "#334155" }}>
                    0-Credit Color Dots ({product.colors[activeColorIdx]?.name})
                  </span>
                  <div style={{ display: "flex", gap: 7 }}>
                    {product.colors.map((c, idx) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => void handleColorSwatchClick(idx)}
                        title={`Preview ${c.name} (0 extra credits)`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          background: c.hex,
                          border:
                            activeColorIdx === idx ? "2px solid #0f172a" : "1px solid #cbd5e1",
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Option 2 Controls Row: S / M / L / XL Circles on Left + Spin in 360° 3D on Right */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {SIZE_ORDER.map((sz) => {
                    const evalItem = fitReport?.evaluations[sz];
                    const inStock = evalItem?.inStock ?? product.sizes[sz].inStock;
                    const isActive = selectedSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          setSelectedSize(sz);
                          if (!inStock) {
                            void runFitAndTryOn({ targetSize: sz, forceOos: false });
                          }
                        }}
                        className={`tf-size-btn ${isActive ? "active" : ""} ${!inStock ? "oos" : ""}`}
                        title={
                          inStock
                            ? `${sz}: ${evalItem?.badgeLabel ?? "Switch size"}`
                            : `${sz}: Out of Stock`
                        }
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="tf-purple-3d-btn"
                  onClick={() => void handleOpen3DSpin()}
                  disabled={!displayImageUrl || tryOnLoading}
                >
                  <Sparkles size={15} />
                  Spin in 360° 3D
                </button>
              </div>

              {/* Compact Fit Explanation & Model vs You Reality Check */}
              {fitReport && activeEval && (
                <div
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "0.78rem",
                    color: "#334155",
                    lineHeight: 1.42,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ color: "#0f172a" }}>
                      ★ Best Match: Size {fitReport.recommendedSize} ({activeEval.badgeLabel} •{" "}
                      {activeEval.fitScore}% Fit)
                    </strong>
                    <span style={{ fontSize: "0.7rem", color: "#4338ca", fontWeight: 700 }}>
                      {fitReport.sizingSource === "store_catalog"
                        ? "Exact Brand Chart"
                        : fitReport.sizingSource === "exact_custom_cm"
                        ? "Exact Custom cm"
                        : "Standard Retail Chart"}
                    </span>
                  </div>
                  <div>{fitReport.modelVsYouText}</div>
                  <div style={{ color: "#0f766e", fontWeight: 600 }}>{fitReport.adjustmentNote}</div>
                </div>
              )}
            </>
          )}

          {/* ================= STEP 3: 360° 3D SPIN ================= */}
          {step === 3 && (
            <ThreeDTurntable
              job={threeDJob}
              loading={threeDLoading}
              mode={threeDMode}
              selectedSize={selectedSize}
              onModeChange={(nextMode) => {
                setThreeDMode(nextMode);
                void handleOpen3DSpin(nextMode);
              }}
              onGenerate={(m) => void handleOpen3DSpin(m)}
            />
          )}
        </div>

        {/* Sticky Option 2 Footer CTA & Privacy Line */}
        <div
          style={{
            padding: "12px 22px 16px 22px",
            borderTop: "1px solid #f1f5f9",
            background: "#ffffff",
          }}
        >
          <button
            type="button"
            className="tf-dark-cta-btn"
            onClick={() => {
              onAddToCart({
                productId: customSandbox ? "custom-judge-sandbox" : product.id,
                title: customSandbox ? customSandbox.title : product.displayTitle,
                price: customSandbox ? 0 : product.price,
                currency: product.currency,
                size: selectedSize,
                fitLabel: activeEval?.badgeLabel ?? "Best Fit",
                colorName: product.colors[activeColorIdx]?.name ?? "Original",
                imageUrl: customSandbox?.previewDataUrl ?? product.imageUrl,
              });
              onClose();
            }}
          >
            Add Size {selectedSize} to Cart
          </button>
          <div
            style={{
              textAlign: "center",
              fontSize: "0.73rem",
              color: "#64748b",
              marginTop: 8,
            }}
          >
            AI-generated preview{mockMode ? " (Practice Mode)" : ""} • Photo deleted after 24h
          </div>
        </div>
      </aside>
    </div>
  );
}
