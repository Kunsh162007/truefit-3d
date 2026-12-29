"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Download,
  QrCode,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import BeforeAfterSlider from "@/components/BeforeAfterSlider";
import ThreeDTurntable from "@/components/ThreeDTurntable";
import { resolveProductColorVariant } from "@/lib/catalog";
import {
  ClientCachedEntry,
  getClientTryOnCache,
  listSavedTryOnHistory,
  setClientTryOnCache,
} from "@/lib/clientTryOnCache";
import {
  prepareStandingPhotoInBrowser,
  recolorUpperGarmentOnCanvas,
  renderPracticeCompositePreview,
} from "@/lib/clientVision";
import { rescaleBodyMeasurements } from "@/lib/bodyMath";
import { needsFreshPersonUpload, SavedFitPass, saveFitPass } from "@/lib/fitPassStorage";
import { safeParseJson } from "@/lib/safeFetchJson";
import { evaluateProductFit } from "@/lib/fitEngine";
import {
  loadStoredFitPreference,
  loadStoredHeightCm,
  saveStoredFitPreference,
  saveStoredHeightCm,
} from "@/lib/shopStateStorage";
import { initTelemetry, trackEvent } from "@/lib/telemetry";
import {
  BodyMeasurementsCm,
  CustomGarmentMeasurements,
  FitBadge,
  FitPreference,
  FitReport,
  GarmentCategory,
  GuestQuotaStatus,
  PhotoValidationResult,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  ThreeDJobRecord,
  ThreeDMode,
  TryOnJobRecord,
  getOutfitSlotForCategory,
  isLowerBodyCategory,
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
  catalogProducts?: ProductItem[];
  onSwitchProduct?: (product: ProductItem, colorIdx?: number) => void;
  customSandbox?: CustomSandboxSpec | null;
  initialSize: SizeCode;
  initialColorIdx?: number;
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
  onGuestQuotaUpdated?: (nextQuota: GuestQuotaStatus) => void;
  onRequireAuthForTryOnLimit?: () => void;
  onLayerInOutfitBuilder?: (product: ProductItem, colorIdx: number, size: SizeCode) => void;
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
      return { bg: "var(--rose-soft)", color: "var(--rose-ink)", dot: "#dc2626" };
    case "fitted_snug":
      return { bg: "var(--amber-soft)", color: "var(--amber-ink)", dot: "#d97706" };
    case "just_right":
      return { bg: "var(--emerald-soft)", color: "var(--emerald-ink)", dot: "#10b981" };
    case "relaxed_loose":
      return { bg: "var(--brass-soft)", color: "var(--amber-ink)", dot: "#c79547" };
  }
}

export default function FittingRoomDrawer({
  open,
  product,
  catalogProducts,
  onSwitchProduct,
  customSandbox,
  initialSize,
  initialColorIdx = 0,
  fitPass,
  mockMode,
  onFitPassUpdated,
  onSyncTryOnToCloud,
  onGuestQuotaUpdated,
  onRequireAuthForTryOnLimit,
  onLayerInOutfitBuilder,
  onSelectProductFromOos,
  onAddToCart,
  onClose,
}: FittingRoomDrawerProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [consent, setConsent] = useState(Boolean(fitPass));
  const [heightCm, setHeightCm] = useState(() => fitPass?.heightCm ?? loadStoredHeightCm() ?? 170);
  const [fitPreference, setFitPreference] = useState<FitPreference>(
    () => fitPass?.fitPreference ?? loadStoredFitPreference() ?? "regular"
  );

  // Shopper Photo & Local Preprocessing State (never sent to Clothsy until user clicks Send)
  const [removeBackground, setRemoveBackground] = useState(true);
  const [rawSourceFile, setRawSourceFile] = useState<File | null>(null);
  const [pendingPreparedFile, setPendingPreparedFile] = useState<File | null>(null);
  const [preprocessingSummary, setPreprocessingSummary] = useState<{
    cropped: boolean;
    backgroundRemoved: boolean;
    lightingEnhanced: boolean;
  } | null>(null);
  const [sendingToClothsy, setSendingToClothsy] = useState(false);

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
  const [activeColorIdx, setActiveColorIdx] = useState(initialColorIdx);
  const [savedLooks, setSavedLooks] = useState<Array<ClientCachedEntry & { key: string }>>([]);

  // Out-of-Stock Notify State
  const [notifyContact, setNotifyContact] = useState("");
  const [notifySentMsg, setNotifySentMsg] = useState<string | null>(null);

  // Step 3: 360° 3D State
  const [threeDMode, setThreeDMode] = useState<ThreeDMode>("fast");
  const [threeDJob, setThreeDJob] = useState<ThreeDJobRecord | null>(null);
  const [threeDLoading, setThreeDLoading] = useState(false);

  // Hydrate remembered height, fit preference, and saved preprocessed photo across reloads/tabs
  useEffect(() => {
    const storedHeight = loadStoredHeightCm();
    const storedPref = loadStoredFitPreference();

    if (fitPass) {
      const nextHeight = storedHeight ?? fitPass.heightCm;
      const nextPref = storedPref ?? fitPass.fitPreference;
      setConsent(true);
      setHeightCm(nextHeight);
      setFitPreference(nextPref);
      setPreviewDataUrl(fitPass.previewDataUrl);
      setValidation(fitPass.validation);
      setBody(
        Math.abs(fitPass.body.heightCm - nextHeight) > 0.5
          ? rescaleBodyMeasurements(fitPass.body, nextHeight)
          : fitPass.body
      );
      setPersonImageId(fitPass.personImageId);
      setPersonHash(fitPass.personHash);
    } else {
      if (storedHeight !== null) setHeightCm(storedHeight);
      if (storedPref !== null) setFitPreference(storedPref);
    }
  }, [fitPass]);

  // Reset product-specific state when opening on a SKU — always pause on Step 1 so Clothsy is NEVER called without clicking Send
  useEffect(() => {
    if (!open) return;
    void initTelemetry();
    setFitReport(null);
    setTryOnJob(null);
    setTryOnError(null);
    setThreeDJob(null);
    setActiveColorIdx(initialColorIdx < product.colors.length ? initialColorIdx : 0);
    setNotifySentMsg(null);
    setDisplayImageUrl("");
    setBaseTryOnImageUrl("");
    setSavedLooks(listSavedTryOnHistory(12));
    setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product.id, initialColorIdx, customSandbox?.previewDataUrl]);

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

  function handleHeightChange(nextHeight: number) {
    setHeightCm(nextHeight);
    saveStoredHeightCm(nextHeight);
    if (body) {
      const rescaled = rescaleBodyMeasurements(body, nextHeight);
      setBody(rescaled);
      if (previewDataUrl && validation?.allowed) {
        const updatedPass: SavedFitPass = {
          heightCm: nextHeight,
          fitPreference,
          personImageId,
          personHash,
          expiresAt: fitPass?.expiresAt ?? new Date(Date.now() + 23 * 3600 * 1000).toISOString(),
          previewDataUrl,
          body: rescaled,
          validation,
          savedAt: new Date().toISOString(),
        };
        saveFitPass(updatedPass);
        onFitPassUpdated(updatedPass);
      }
    }
  }

  function handleFitPreferenceChange(nextPref: FitPreference) {
    setFitPreference(nextPref);
    saveStoredFitPreference(nextPref);
    if (body && previewDataUrl && validation?.allowed) {
      const updatedPass: SavedFitPass = {
        heightCm,
        fitPreference: nextPref,
        personImageId,
        personHash,
        expiresAt: fitPass?.expiresAt ?? new Date(Date.now() + 23 * 3600 * 1000).toISOString(),
        previewDataUrl,
        body,
        validation,
        savedAt: new Date().toISOString(),
      };
      saveFitPass(updatedPass);
      onFitPassUpdated(updatedPass);
    }
  }

  async function handleStandingFilePicked(rawFile: File, overrideRemoveBg?: boolean) {
    if (!consent) {
      setPhotoError("Please tick the 18+ adult permission box first.");
      return;
    }
    setRawSourceFile(rawFile);
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const shouldRemoveBg = overrideRemoveBg ?? removeBackground;
      const prepared = await prepareStandingPhotoInBrowser(rawFile, heightCm, {
        removeBackground: shouldRemoveBg,
      });
      setPreviewDataUrl(prepared.dataUrl);
      setValidation(prepared.validation);
      setPreprocessingSummary(prepared.preprocessingSummary);

      if (!prepared.validation.allowed) {
        setPendingPreparedFile(null);
        setPhotoError(prepared.validation.message);
        void trackEvent("selfie_blocked", { ok: true, meta: { reason: prepared.validation.code } });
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

      // Stop locally after preprocessing — DO NOT upload or call Clothsy until the user reviews the preprocessed photo and clicks Send!
      setPendingPreparedFile(prepared.file);
      setBody(prepared.body);
      setPersonImageId("");
      setPersonHash("");

      saveStoredHeightCm(heightCm);
      saveStoredFitPreference(fitPreference);

      if (prepared.body) {
        const localPass: SavedFitPass = {
          heightCm,
          fitPreference,
          personImageId: "",
          personHash: "",
          expiresAt: new Date(Date.now() + 23 * 3600 * 1000).toISOString(),
          previewDataUrl: prepared.dataUrl,
          body: prepared.body,
          validation: prepared.validation,
          savedAt: new Date().toISOString(),
        };
        saveFitPass(localPass);
        onFitPassUpdated(localPass);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not process photo.");
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function handleSendPreprocessedToClothsy() {
    if (!consent) {
      setPhotoError("Please tick the 18+ adult permission box first.");
      return;
    }
    if (!previewDataUrl || !body || !validation?.allowed) {
      setPhotoError("Upload and preprocess a standing photo first.");
      return;
    }
    setPhotoError(null);
    setSendingToClothsy(true);
    try {
      const activeBody =
        Math.abs(body.heightCm - heightCm) > 0.5
          ? rescaleBodyMeasurements(body, heightCm)
          : body;

      let uploadId = personImageId;
      let uploadHash = personHash;
      let uploadExpires =
        fitPass?.expiresAt ?? new Date(Date.now() + 23 * 3600 * 1000).toISOString();

      if (needsFreshPersonUpload(uploadId, uploadExpires)) {
        let fileToUpload = pendingPreparedFile;
        if (!fileToUpload) {
          const blobRes = await fetch(previewDataUrl);
          const blob = await blobRes.blob();
          fileToUpload = new File([blob], "shopper-standing.jpg", {
            type: blob.type === "image/png" ? "image/png" : "image/jpeg",
          });
        }

        const form = new FormData();
        form.append("photo", fileToUpload);
        form.append("consent", "true");
        form.append("poseValidation", JSON.stringify(validation));

        const upRes = await fetch("/api/upload", { method: "POST", body: form });
        const parsedUp = await safeParseJson<{
          personImageId?: string;
          personHash?: string;
          expiresAt?: string;
          error?: string;
        }>(upRes);
        const upJson = parsedUp.data ?? {};
        if (!upRes.ok || !upJson.personImageId) {
          throw new Error(upJson.error ?? parsedUp.errorText ?? "Photo upload failed.");
        }

        uploadId = upJson.personImageId;
        uploadHash = upJson.personHash ?? "";
        uploadExpires = upJson.expiresAt ?? uploadExpires;
        setPersonImageId(uploadId);
        setPersonHash(uploadHash);
      }

      saveStoredHeightCm(heightCm);
      saveStoredFitPreference(fitPreference);
      const nextPass: SavedFitPass = {
        heightCm,
        fitPreference,
        personImageId: uploadId,
        personHash: uploadHash,
        expiresAt: uploadExpires,
        previewDataUrl,
        body: activeBody,
        validation,
        savedAt: new Date().toISOString(),
      };
      saveFitPass(nextPass);
      onFitPassUpdated(nextPass);
      setBody(activeBody);

      setStep(2);
      await runFitAndTryOn({
        overrideBody: activeBody,
        overrideValidation: validation,
        overridePersonImageId: uploadId,
        overridePersonHash: uploadHash,
        overridePreviewUrl: previewDataUrl,
        overrideFitPref: fitPreference,
      });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not send photo to Clothsy AI.");
    } finally {
      setSendingToClothsy(false);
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
    overrideColorIdx?: number;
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

    // Proportionally rescale body measurements if user adjusted height slider
    const scaledBody =
      Math.abs(activeBody.heightCm - heightCm) > 0.5
        ? rescaleBodyMeasurements(activeBody, heightCm)
        : activeBody;

    setTryOnLoading(true);
    setTryOnError(null);
    setTryOnJob(null);

    const colorIdxToUse = opts?.overrideColorIdx ?? activeColorIdx;
    const activeSwatch = product.colors[colorIdxToUse] ?? product.colors[0];

    if (!customSandbox) {
      const resolvedVariant = resolveProductColorVariant(product, colorIdxToUse);
      const instantReport = evaluateProductFit({
        body: scaledBody,
        product: resolvedVariant,
        fitPreference: activePref,
      });
      setFitReport(instantReport);
      if (!opts?.targetSize) {
        setSelectedSize(instantReport.recommendedSize);
      }
    }

    const cacheKeyInput = {
      personHash: activePersonHash || activePersonId,
      productId: customSandbox ? "custom" : `${product.id}:${activeSwatch?.name ?? "default"}`,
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
        colorVariant: customSandbox ? undefined : activeSwatch?.name,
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

      const fireStartTryOn = async (overrideId?: string, overrideHash?: string) => {
        const bodyPayload = {
          ...payloadMeta,
          personImageId: overrideId ?? payloadMeta.personImageId,
          personHash: overrideHash ?? payloadMeta.personHash,
        };
        let res: Response;
        if (customSandbox?.imageFile) {
          const form = new FormData();
          form.append("customGarmentFile", customSandbox.imageFile);
          form.append("payload", JSON.stringify(bodyPayload));
          res = await fetch("/api/tryon", { method: "POST", body: form });
        } else {
          res = await fetch("/api/tryon", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(bodyPayload),
          });
        }
        const parsedJson = await safeParseJson<{
          job?: TryOnJobRecord;
          fitReport?: FitReport | null;
          guestQuota?: GuestQuotaStatus;
          error?: string;
          code?: string;
        }>(res);
        const json = parsedJson.data ?? (parsedJson.errorText ? { error: parsedJson.errorText } : {});
        return { res, json };
      };

      let { res: startRes, json: startData } = await fireStartTryOn();

      if (
        !startRes.ok &&
        (startData.code === "INVALID_IMAGE_ID" || startData.code === "STALE_PERSON_ID") &&
        (pendingPreparedFile || activePreview)
      ) {
        let freshFile = pendingPreparedFile;
        if (!freshFile && activePreview) {
          const blobRes = await fetch(activePreview);
          const blob = await blobRes.blob();
          freshFile = new File([blob], "shopper-standing.jpg", {
            type: blob.type === "image/png" ? "image/png" : "image/jpeg",
          });
        }
        if (freshFile) {
          const reForm = new FormData();
          reForm.append("photo", freshFile);
          reForm.append("consent", "true");
          reForm.append("forceFresh", "true");
          if (activeValidation) reForm.append("poseValidation", JSON.stringify(activeValidation));
          const upRes = await fetch("/api/upload", { method: "POST", body: reForm });
          const parsedReUp = await safeParseJson<{
            personImageId?: string;
            personHash?: string;
          }>(upRes);
          const upJson = parsedReUp.data ?? {};
          if (upRes.ok && upJson.personImageId) {
            setPersonImageId(upJson.personImageId);
            if (upJson.personHash) setPersonHash(upJson.personHash);
            ({ res: startRes, json: startData } = await fireStartTryOn(
              upJson.personImageId,
              upJson.personHash
            ));
          }
        }
      }

      if (startData.guestQuota) {
        onGuestQuotaUpdated?.(startData.guestQuota);
      }

      if (startRes.status === 401 && startData.code === "SIGNIN_REQUIRED_TRYON_LIMIT") {
        onRequireAuthForTryOnLimit?.();
        setTryOnLoading(false);
        return;
      }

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

      const garmentVisual =
        customSandbox?.previewDataUrl ??
        activeSwatch?.tryOnImageUrl ??
        product.tryOnImageUrl ??
        activeSwatch?.imageUrl ??
        product.imageUrl;
      const shownUrl =
        currentJob.mockMode && activePreview
          ? await renderPracticeCompositePreview({
              personDataUrl: activePreview,
              garmentImageUrl: garmentVisual,
              shoulderYNorm: scaledBody.shoulderYNorm,
              hipYNorm: scaledBody.hipYNorm,
              isBottomGarment: !customSandbox && isLowerBodyCategory(product.category),
              hemLineYNorm:
                startData.fitReport?.evaluations[opts?.targetSize ?? startData.fitReport.recommendedSize]
                  .hemLineYNorm ?? (isLowerBodyCategory(product.category) ? 0.91 : 0.62),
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
          productId: product.id,
          displayTitle: product.displayTitle,
          colorName: activeSwatch?.name ?? "Default",
          size: opts?.targetSize ?? startData.fitReport?.recommendedSize ?? selectedSize,
        });
        setSavedLooks(listSavedTryOnHistory(12));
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
    const picked = product.colors[idx];
    if (!picked) return;

    if (mockMode && previewDataUrl && (picked.tryOnImageUrl || picked.imageUrl)) {
      const nextComposite = await renderPracticeCompositePreview({
        personDataUrl: previewDataUrl,
        garmentImageUrl: picked.tryOnImageUrl ?? picked.imageUrl ?? product.imageUrl,
        shoulderYNorm: body?.shoulderYNorm,
        hipYNorm: body?.hipYNorm,
        isBottomGarment: isLowerBodyCategory(product.category),
        hemLineYNorm:
          fitReport?.evaluations[selectedSize]?.hemLineYNorm ??
          (isLowerBodyCategory(product.category) ? 0.91 : 0.62),
      });
      setDisplayImageUrl(nextComposite);
      return;
    }

    if (!baseTryOnImageUrl) return;
    if (idx === 0) {
      setDisplayImageUrl(baseTryOnImageUrl);
      return;
    }
    const targetHex = picked.hex;
    if (!targetHex) return;
    const recolored = await recolorUpperGarmentOnCanvas({
      sourceImageUrl: baseTryOnImageUrl,
      targetHex,
      shoulderYNorm: body?.shoulderYNorm,
      hipYNorm: body?.hipYNorm,
      region: isLowerBodyCategory(product.category) ? "lower" : "upper",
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

  async function handleDownloadTryOnPhoto() {
    if (!displayImageUrl) return;
    const filename = `pehnava-${product.id}-size-${selectedSize.toLowerCase()}.jpg`;
    try {
      const res = await fetch(displayImageUrl);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 2_000);
    } catch {
      const a = document.createElement("a");
      a.href = displayImageUrl;
      a.download = filename;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  const activeEval = fitReport?.evaluations[selectedSize];
  const photoReady = Boolean(previewDataUrl && body && validation?.allowed);
  const tryOnStarted = Boolean(displayImageUrl || tryOnLoading || tryOnError || tryOnJob);
  const activeSwatchForCache = product.colors[activeColorIdx] ?? product.colors[0];
  const cachedForCurrentProduct =
    !customSandbox && (personHash || personImageId)
      ? getClientTryOnCache({
          personHash: personHash || personImageId,
          productId: `${product.id}:${activeSwatchForCache?.name ?? "default"}`,
          size: selectedSize,
          fitPreference,
        })
      : null;

  function handleOpenSavedLook(entry: ClientCachedEntry) {
    if (entry.fitReport) {
      setFitReport(entry.fitReport);
    }
    if (entry.size) {
      setSelectedSize(entry.size);
    }
    setTryOnError(null);
    setTryOnJob({ ...entry.job, cached: true });
    setBaseTryOnImageUrl(entry.displayUrl);
    setDisplayImageUrl(entry.displayUrl);
    setStageView("xray");
    setStep(2);
  }
  const previewFitReport =
    !customSandbox && body
      ? evaluateProductFit({
          body:
            Math.abs(body.heightCm - heightCm) > 0.5
              ? rescaleBodyMeasurements(body, heightCm)
              : body,
          product: resolveProductColorVariant(product, activeColorIdx),
          fitPreference,
        })
      : null;

  const activeGarmentThumb =
    customSandbox?.previewDataUrl ??
    activeSwatchForCache?.tryOnImageUrl ??
    product.tryOnImageUrl ??
    activeSwatchForCache?.imageUrl ??
    product.imageUrl;

  const quickSwitchItems =
    catalogProducts && catalogProducts.length > 1 && onSwitchProduct && !customSandbox
      ? [
          ...catalogProducts.filter((p) => p.id !== product.id && p.category === product.category),
          ...catalogProducts.filter((p) => p.id !== product.id && p.category !== product.category),
        ].slice(0, 12)
      : [];

  function renderHangerSwitchCarousel() {
    if (quickSwitchItems.length === 0 || !onSwitchProduct) return null;
    return (
      <div
        style={{
          background: "var(--surface-elevated)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          padding: "10px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: "0.76rem", color: "var(--ink)" }}>
            Switch Garment on Hanger (Keeps Your Photo Ready)
          </strong>
          <span style={{ fontSize: "0.68rem", color: "var(--muted)", fontWeight: 600 }}>
            0 credits to preview
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
          {quickSwitchItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSwitchProduct(item, 0)}
              style={{
                flexShrink: 0,
                width: 82,
                border: "1px solid var(--border)",
                background: "var(--surface)",
                borderRadius: 10,
                padding: 5,
                textAlign: "left",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: 76,
                  borderRadius: 7,
                  background: "#faf4e8",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <img
                  src={item.tryOnImageUrl ?? item.imageUrl}
                  alt={item.displayTitle}
                  loading="lazy"
                  style={{
                    width: "92%",
                    height: "92%",
                    objectFit: "contain",
                    mixBlendMode: "multiply",
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: "0.64rem",
                  fontWeight: 700,
                  color: "var(--ink)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.displayTitle}
              </div>
              <div style={{ fontSize: "0.64rem", fontWeight: 800, color: "var(--terracotta)" }}>
                ₹{item.price.toLocaleString("en-IN")}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="tf-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pehnava Virtual Fitting Room"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="tf-drawer-panel">
        {/* Pehnava Boutique Drawer Header */}
        <div className="tf-drawer-header">
          <div>
            <h2
              style={{
                fontFamily: "var(--font-pehnava-serif), Georgia, serif",
                fontSize: "1.3rem",
                fontWeight: 700,
                color: "var(--ink)",
              }}
            >
              Pehnava Fitting Room
            </h2>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
              {customSandbox ? customSandbox.title : product.displayTitle}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Virtual Fitting Room"
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface-muted)",
              width: 34,
              height: 34,
              borderRadius: 999,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--ink)",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Active Hanger Garment Summary Bar (FabricVTON Demo Context Anchor) */}
        <div className="tf-drawer-steps-wrap">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "var(--surface-elevated)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: "7px 10px",
              marginBottom: 8,
            }}
          >
            <div
              style={{
                width: 42,
                height: 48,
                borderRadius: 8,
                background: "#faf4e8",
                border: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                overflow: "hidden",
              }}
            >
              <img
                src={activeGarmentThumb}
                alt={customSandbox ? customSandbox.title : product.displayTitle}
                style={{ width: "90%", height: "90%", objectFit: "contain", mixBlendMode: "multiply" }}
              />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: "0.79rem",
                  fontWeight: 700,
                  color: "var(--ink)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {customSandbox ? customSandbox.title : product.displayTitle}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                <span style={{ fontSize: "0.74rem", fontWeight: 800, color: "var(--terracotta)" }}>
                  {customSandbox
                    ? "Custom Garment"
                    : product.currency === "USD"
                    ? `$${product.price}`
                    : `₹${product.price.toLocaleString("en-IN")}`}
                </span>
                {previewFitReport && (
                  <span
                    style={{
                      background: "var(--emerald-soft)",
                      border: "1px solid var(--emerald-border)",
                      color: "var(--emerald-ink)",
                      fontSize: "0.66rem",
                      fontWeight: 800,
                      padding: "1px 7px",
                      borderRadius: 999,
                    }}
                  >
                    ★ Best Size {previewFitReport.recommendedSize}
                  </span>
                )}
              </div>
            </div>

            {!customSandbox && product.colors.length > 1 && (
              <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                {product.colors.map((c, idx) => (
                  <button
                    key={c.name}
                    type="button"
                    title={c.name}
                    aria-label={`Select ${c.name}`}
                    onClick={() => {
                      if (step === 2 && displayImageUrl) {
                        void handleColorSwatchClick(idx);
                      } else {
                        setActiveColorIdx(idx);
                      }
                    }}
                    style={{
                      width: 17,
                      height: 17,
                      borderRadius: 999,
                      background: c.hex,
                      border:
                        activeColorIdx === idx
                          ? "2px solid var(--ink)"
                          : "1px solid var(--border-strong)",
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Guided 3-Step Segmented Pill Bar */}
        <div className="tf-drawer-steps-wrap" style={{ paddingTop: 0 }}>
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
                    background: "var(--emerald-ink)",
                    color: "var(--surface)",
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
              disabled={!tryOnStarted}
              onClick={() => {
                if (tryOnStarted) setStep(2);
              }}
            >
              2. Fit X-Ray
            </button>

            <button
              type="button"
              className={`tf-step-tab ${step === 3 ? "active" : ""}`}
              disabled={!displayImageUrl}
              onClick={() => {
                if (displayImageUrl) void handleOpen3DSpin();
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
                  background: "var(--surface-elevated)",
                  border: consent ? "1.5px solid var(--emerald-border)" : "1.5px solid var(--rose-border)",
                  borderRadius: 12,
                  padding: "10px 12px",
                  cursor: "pointer",
                  fontSize: "0.82rem",
                  color: "var(--ink)",
                }}
              >
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16, accentColor: "#b85a3a" }}
                />
                <span>
                  <strong>I confirm I am 18+</strong> and agree to virtual try-on processing.
                  <span style={{ display: "block", fontSize: "0.73rem", color: "var(--muted)" }}>
                    Never upload photos of minors. Photos auto-delete after 24 hours.
                  </span>
                </span>
              </label>

              {/* Height Slider + Fit Preference (Zero personal weight/build questions!) */}
              <div
                style={{
                  background: "var(--surface-elevated)",
                  border: "1px solid var(--border)",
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
                    <span style={{ color: "var(--terracotta)", fontWeight: 800 }}>
                      {cmToFeetInches(heightCm)} ({heightCm} cm)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={145}
                    max={205}
                    value={heightCm}
                    onChange={(e) => handleHeightChange(Number(e.target.value))}
                    style={{ width: "100%", accentColor: "#b85a3a" }}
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
                        onClick={() => handleFitPreferenceChange(pref)}
                        style={{
                          padding: "8px 6px",
                          borderRadius: 10,
                          border:
                            fitPreference === pref
                              ? "1.5px solid var(--terracotta)"
                              : "1.5px solid var(--border-strong)",
                          background: fitPreference === pref ? "var(--terracotta-soft)" : "var(--surface)",
                          color: fitPreference === pref ? "var(--terracotta)" : "var(--ink-soft)",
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
                  border: "2px dashed var(--border-strong)",
                  borderRadius: 14,
                  padding: 16,
                  background: "var(--surface-elevated)",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--ink)" }}>
                  Upload 1 Standing Front Photo (Head-to-Hips or Full Body)
                </div>
                <p style={{ fontSize: "0.76rem", color: "var(--muted)", lineHeight: 1.4 }}>
                  We crop, clean the background, and enhance lighting right in your browser first — nothing is sent to Clothsy AI until you preview the processed photo and click Send.
                </p>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    fontSize: "0.76rem",
                    fontWeight: 600,
                    color: "var(--ink-soft)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={removeBackground}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setRemoveBackground(next);
                      if (rawSourceFile) {
                        void handleStandingFilePicked(rawSourceFile, next);
                      }
                    }}
                    style={{ accentColor: "#b85a3a" }}
                  />
                  Remove background (clean studio backdrop) &amp; enhance lighting
                </label>

                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  <label
                    className="tf-primary-indigo-btn"
                    style={{ width: "auto", padding: "10px 14px", fontSize: "0.82rem", cursor: "pointer" }}
                  >
                    <Upload size={15} />
                    {processingPhoto ? "Preprocessing Photo…" : previewDataUrl ? "Choose Different Photo" : "Choose Photo"}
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
                          background: "rgba(24,14,9,0.42)",
                          color: "#fff7ea",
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
                      background: "var(--surface)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: 12,
                      padding: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      flexWrap: "wrap",
                      textAlign: "left",
                      marginTop: 6,
                    }}
                  >
                    <QRCodeSVG value={qrSession.mobileUrl} size={86} />
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-soft)" }}>
                      <strong>Scan with your phone camera</strong>
                      <p style={{ marginTop: 4, color: "var(--muted)" }}>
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
                    background: "var(--rose-soft)",
                    border: "1.5px solid var(--rose-border)",
                    borderRadius: 12,
                    padding: "11px 13px",
                    color: "var(--rose-ink)",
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

              {/* Preprocessed Photo Review Card + Side-by-Side Pairing Bridge */}
              {validation?.allowed && previewDataUrl && (
                <div
                  style={{
                    background: "var(--emerald-soft)",
                    border: "1.5px solid var(--emerald-border)",
                    borderRadius: 14,
                    padding: "12px 14px",
                    fontSize: "0.78rem",
                    color: "var(--emerald-ink)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.84rem" }}>
                      <CheckCircle2 size={16} />
                      Ready to Fit: Your Photo + Selected Garment
                    </strong>
                    <span style={{ fontSize: "0.74rem", fontWeight: 700 }}>
                      Height: {cmToFeetInches(heightCm)} ({heightCm} cm)
                    </span>
                  </div>

                  <div
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--emerald-border)",
                      borderRadius: 10,
                      padding: 10,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
                        gap: 8,
                        alignItems: "center",
                        width: "100%",
                      }}
                    >
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                        <img
                          src={previewDataUrl}
                          alt="Preprocessed standing photo ready to send"
                          style={{
                            maxHeight: 230,
                            maxWidth: "100%",
                            objectFit: "contain",
                            borderRadius: 8,
                            display: "block",
                          }}
                        />
                        <span style={{ fontSize: "0.66rem", fontWeight: 700, color: "var(--muted)" }}>
                          Your Photo
                        </span>
                      </div>

                      <span
                        aria-hidden="true"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: "var(--terracotta-soft)",
                          border: "1px solid var(--terracotta-border)",
                          color: "var(--terracotta)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 800,
                          fontSize: "0.85rem",
                        }}
                      >
                        +
                      </span>

                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                        <div
                          style={{
                            width: "100%",
                            height: 230,
                            maxHeight: 230,
                            borderRadius: 8,
                            background: "#faf4e8",
                            border: "1px solid var(--border)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: 6,
                          }}
                        >
                          <img
                            src={activeGarmentThumb}
                            alt={customSandbox ? customSandbox.title : product.displayTitle}
                            style={{
                              maxHeight: "100%",
                              maxWidth: "100%",
                              objectFit: "contain",
                              mixBlendMode: "multiply",
                            }}
                          />
                        </div>
                        <span style={{ fontSize: "0.66rem", fontWeight: 700, color: "var(--muted)" }}>
                          Hanger Garment
                        </span>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
                      <span
                        style={{
                          background: "var(--emerald-soft)",
                          border: "1px solid var(--emerald-border)",
                          color: "var(--emerald-ink)",
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                        }}
                      >
                        ✓ {preprocessingSummary?.cropped || validation.autoCropRect ? "Smart Framed" : "Head-to-Toe Preserved"}
                      </span>
                      {preprocessingSummary?.backgroundRemoved && (
                        <span
                          style={{
                            background: "var(--emerald-soft)",
                            border: "1px solid var(--emerald-border)",
                            color: "var(--emerald-ink)",
                            padding: "2px 8px",
                            borderRadius: 999,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                          }}
                        >
                          ✓ Background Removed
                        </span>
                      )}
                      <span
                        style={{
                          background: "var(--emerald-soft)",
                          border: "1px solid var(--emerald-border)",
                          color: "var(--emerald-ink)",
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                        }}
                      >
                        ✓ Lighting Enhanced
                      </span>
                    </div>
                  </div>

                  {previewFitReport && (
                    <div
                      style={{
                        background: "var(--surface)",
                        border: "1px solid var(--emerald-border)",
                        borderRadius: 10,
                        padding: "8px 10px",
                        fontSize: "0.76rem",
                        color: "var(--ink)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 6,
                      }}
                    >
                      <span>
                        Instant Size Check: <strong>Size {previewFitReport.recommendedSize}</strong> (
                        {previewFitReport.evaluations[previewFitReport.recommendedSize].badgeLabel} •{" "}
                        {previewFitReport.evaluations[previewFitReport.recommendedSize].fitScore}%)
                      </span>
                      <span style={{ color: "var(--emerald-ink)", fontWeight: 700, textTransform: "capitalize" }}>
                        {fitPreference} fit
                      </span>
                    </div>
                  )}

                  {cachedForCurrentProduct && (
                    <button
                      type="button"
                      className="tf-dark-cta-btn"
                      onClick={() => handleOpenSavedLook(cachedForCurrentProduct)}
                    >
                      <CheckCircle2 size={16} />
                      View Saved Try-On for This Item (0 Credits)
                    </button>
                  )}

                  <button
                    type="button"
                    className="tf-primary-indigo-btn"
                    disabled={sendingToClothsy || processingPhoto}
                    onClick={() => void handleSendPreprocessedToClothsy()}
                  >
                    <Sparkles size={16} />
                    {sendingToClothsy
                      ? "Sending to Clothsy AI…"
                      : "Send to Clothsy AI & Start Try-On"}
                  </button>
                  <div style={{ fontSize: "0.71rem", color: "var(--emerald-ink)", textAlign: "center" }}>
                    Nothing is sent to Clothsy AI until you click the button above.
                  </div>
                </div>
              )}

              {photoReady && renderHangerSwitchCarousel()}

              {/* Recent Generated Try-On Photos Strip (remembers earlier generated looks across reloads) */}
              {savedLooks.length > 0 && (
                <div
                  style={{
                    background: "var(--surface-elevated)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: "0.78rem", color: "var(--ink)" }}>
                    Previously Generated Photos ({savedLooks.length})
                  </strong>
                  <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
                    {savedLooks.map((entry) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => handleOpenSavedLook(entry)}
                        title={`View saved try-on: ${entry.displayTitle ?? "Saved Look"}`}
                        style={{
                          flexShrink: 0,
                          width: 78,
                          border:
                            displayImageUrl === entry.displayUrl
                              ? "2px solid var(--ink)"
                              : "1px solid var(--border-strong)",
                          borderRadius: 10,
                          background: "var(--surface)",
                          padding: 4,
                          textAlign: "left",
                        }}
                      >
                        <img
                          src={entry.displayUrl}
                          alt={entry.displayTitle ?? "Saved look"}
                          style={{
                            width: "100%",
                            height: 82,
                            objectFit: "cover",
                            borderRadius: 6,
                            display: "block",
                          }}
                        />
                        <div
                          style={{
                            fontSize: "0.64rem",
                            fontWeight: 700,
                            color: "var(--ink-soft)",
                            marginTop: 4,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {entry.displayTitle ?? "Saved Look"}
                        </div>
                      </button>
                    ))}
                  </div>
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
                    background: "var(--rose-soft)",
                    border: "1.5px solid var(--rose-border)",
                    borderRadius: 14,
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--rose-ink)", fontWeight: 800 }}>
                    <AlertTriangle size={18} />
                    Out-of-Stock Pre-Check — 0 Clothsy Credits Spent!
                  </div>
                  <p style={{ fontSize: "0.84rem", color: "var(--ink-soft)" }}>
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

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <input
                      type="text"
                      placeholder="Email or phone to notify when back"
                      value={notifyContact}
                      onChange={(e) => setNotifyContact(e.target.value)}
                      style={{
                        flex: 1,
                        border: "1px solid var(--rose-border)",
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
                        background: "var(--accent)",
                        color: "var(--accent-contrast)",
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
                    <div style={{ fontSize: "0.76rem", color: "var(--emerald-ink)", fontWeight: 700 }}>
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
                        border: "1px solid var(--border-strong)",
                        background: "var(--surface)",
                        borderRadius: 8,
                        padding: "7px 10px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        color: "var(--ink)",
                      }}
                    >
                      Browse Similar In-Stock Item in Size {fitReport.recommendedSize}
                    </button>
                  )}
                </div>
              )}

              {/* Clean Try-On Stage Container (Zero Overlays on Photo) */}
              {tryOnJob?.status !== "blocked_out_of_stock" && (
                <>
                  <div className="tf-stage">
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
                        <div style={{ fontWeight: 800, fontSize: "1rem", color: "var(--ink)" }}>
                          Draping outfit with Clothsy AI (~15–25s)…
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 6 }}>
                          Checking size {selectedSize} proportions on your {cmToFeetInches(heightCm)} frame…
                        </div>
                      </div>
                    )}

                    {!tryOnLoading && tryOnError && (
                      <div
                        style={{
                          padding: 24,
                          textAlign: "center",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 10,
                          maxWidth: 380,
                        }}
                      >
                        <strong style={{ color: "var(--rose-ink)", fontSize: "0.92rem", lineHeight: 1.4 }}>
                          {tryOnError}
                        </strong>
                        <span style={{ fontSize: "0.78rem", color: "var(--muted)", lineHeight: 1.4 }}>
                          Your standing photo is already saved and 0 credits were used for this failed attempt.
                        </span>
                        <button
                          type="button"
                          className="tf-primary-indigo-btn"
                          style={{ width: "auto", padding: "9px 18px", fontSize: "0.84rem" }}
                          onClick={() => void runFitAndTryOn({ targetSize: selectedSize })}
                        >
                          <RotateCw size={15} />
                          Retry Try-On
                        </button>
                      </div>
                    )}

                    {!tryOnLoading && !tryOnError && displayImageUrl && (
                      <>
                        {stageView === "slider" && previewDataUrl ? (
                          <BeforeAfterSlider beforeUrl={previewDataUrl} afterUrl={displayImageUrl} />
                        ) : (
                          <div className="tf-stage-frame">
                            <img
                              src={displayImageUrl}
                              alt="Virtual try-on preview"
                              className="tf-stage-img"
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Clean Action Bar Below Photo: Download, Before/After & Change Photo */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!tryOnLoading && displayImageUrl && (
                        <button
                          type="button"
                          className="tf-action-chip"
                          onClick={() => void handleDownloadTryOnPhoto()}
                        >
                          <Download size={13} />
                          Download Photo
                        </button>
                      )}
                      {!tryOnLoading && displayImageUrl && previewDataUrl && (
                        <button
                          type="button"
                          className={`tf-action-chip ${stageView === "slider" ? "emerald" : ""}`}
                          onClick={() => setStageView((v) => (v === "xray" ? "slider" : "xray"))}
                        >
                          <SlidersHorizontal size={13} />
                          {stageView === "xray" ? "Before / After" : "Single View"}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="tf-action-chip"
                      onClick={() => setStep(1)}
                    >
                      <Upload size={13} />
                      Change Photo
                    </button>
                  </div>
                </>
              )}

              {/* 0-Credit Color Swatch Strip */}
              {!customSandbox && product.colors.length > 1 && displayImageUrl && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: "0.78rem",
                    background: "var(--surface-elevated)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "7px 10px",
                  }}
                >
                  <span style={{ fontWeight: 700, color: "var(--ink-soft)" }}>
                    Option: {product.colors[activeColorIdx]?.name}
                  </span>
                  <div style={{ display: "flex", gap: 7 }}>
                    {product.colors.map((c, idx) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => void handleColorSwatchClick(idx)}
                        title={`Select ${c.name}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          background: c.hex,
                          border:
                            activeColorIdx === idx ? "2px solid var(--ink)" : "1px solid var(--border-strong)",
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Controls Row: S / M / L / XL Circles on Left + Spin in 360° 3D on Right */}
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

              {!customSandbox &&
                onLayerInOutfitBuilder &&
                getOutfitSlotForCategory(product.category) !== null && (
                  <button
                    type="button"
                    className="tf-action-chip"
                    style={{
                      width: "100%",
                      justifyContent: "center",
                      borderRadius: 10,
                      padding: "8px 12px",
                    }}
                    onClick={() => {
                      onLayerInOutfitBuilder(product, activeColorIdx, selectedSize);
                      onClose();
                    }}
                  >
                    <Sparkles size={14} />
                    Pair in Complete Look
                  </button>
                )}

              {/* Fit Breakdown Details Below Photo */}
              {fitReport && activeEval && (
                <div
                  style={{
                    background: "var(--surface-elevated)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    fontSize: "0.78rem",
                    color: "var(--ink-soft)",
                    lineHeight: 1.42,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    <strong style={{ color: "var(--ink)" }}>
                      ★ Best Match: Size {fitReport.recommendedSize} ({activeEval.badgeLabel} •{" "}
                      {activeEval.fitScore}% Fit)
                    </strong>
                    <span style={{ fontSize: "0.7rem", color: "var(--terracotta)", fontWeight: 700 }}>
                      {cmToFeetInches(heightCm)} ({heightCm} cm) •{" "}
                      {fitReport.sizingSource === "store_catalog"
                        ? "Brand Size Guide"
                        : fitReport.sizingSource === "exact_custom_cm"
                        ? "Custom Measurements"
                        : "Standard Size Guide"}
                    </span>
                  </div>

                  {/* Zone Fit Details (Shoulders/Chest/Length or Waist/Hips/Inseam) — shown cleanly below image */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {activeEval.zoneBreakdown.map((z) => {
                      const c = badgeColors(z.status);
                      const label = z.zone.charAt(0).toUpperCase() + z.zone.slice(1);
                      return (
                        <span
                          key={z.zone}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            background: c.bg,
                            color: c.color,
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: "0.72rem",
                            fontWeight: 700,
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 99,
                              background: c.dot,
                            }}
                          />
                          {label}: {z.summary}
                        </span>
                      );
                    })}
                  </div>

                  <div>{fitReport.modelVsYouText}</div>
                  <div style={{ color: "var(--emerald-ink)", fontWeight: 600 }}>{fitReport.adjustmentNote}</div>
                </div>
              )}

              {renderHangerSwitchCarousel()}

              {/* Recent Generated Photos Strip in Step 2 so user can switch back to earlier looks & download */}
              {savedLooks.length > 1 && (
                <div
                  style={{
                    background: "var(--surface-elevated)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: "0.76rem", color: "var(--ink)" }}>
                    Recent Generated Photos ({savedLooks.length})
                  </strong>
                  <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
                    {savedLooks.map((entry) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => handleOpenSavedLook(entry)}
                        title={`View ${entry.displayTitle ?? "Saved Look"}`}
                        style={{
                          flexShrink: 0,
                          width: 70,
                          border:
                            displayImageUrl === entry.displayUrl
                              ? "2px solid var(--ink)"
                              : "1px solid var(--border-strong)",
                          borderRadius: 8,
                          background: "var(--surface)",
                          padding: 3,
                          textAlign: "left",
                        }}
                      >
                        <img
                          src={entry.displayUrl}
                          alt={entry.displayTitle ?? "Saved look"}
                          style={{
                            width: "100%",
                            height: 72,
                            objectFit: "cover",
                            borderRadius: 5,
                            display: "block",
                          }}
                        />
                        <div
                          style={{
                            fontSize: "0.62rem",
                            fontWeight: 700,
                            color: "var(--ink-soft)",
                            marginTop: 3,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {entry.displayTitle ?? "Look"}
                        </div>
                      </button>
                    ))}
                  </div>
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
              posterUrl={displayImageUrl}
              onModeChange={(nextMode) => {
                setThreeDMode(nextMode);
                void handleOpen3DSpin(nextMode);
              }}
              onGenerate={(m) => void handleOpen3DSpin(m)}
            />
          )}
        </div>

        {/* Sticky Option 2 Footer CTA & Privacy Line */}
        <div className="tf-drawer-footer">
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
                imageUrl:
                  customSandbox?.previewDataUrl ??
                  product.colors[activeColorIdx]?.imageUrl ??
                  product.imageUrl,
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
              color: "var(--muted)",
              marginTop: 8,
            }}
          >
            AI-generated preview (Clothsy AI) • Photo deleted after 24h
          </div>
        </div>
      </aside>
    </div>
  );
}
