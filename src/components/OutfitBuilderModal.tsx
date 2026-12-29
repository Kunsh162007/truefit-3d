"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Layers,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import BeforeAfterSlider from "@/components/BeforeAfterSlider";
import ThreeDTurntable from "@/components/ThreeDTurntable";
import ProgressMorphButton from "@/components/micro/ProgressMorphButton";
import SkeletonHandoffImage from "@/components/micro/SkeletonHandoffImage";
import SquashToggle from "@/components/micro/SquashToggle";
import { rescaleBodyMeasurements } from "@/lib/bodyMath";
import { resolveProductColorVariant } from "@/lib/catalog";
import {
  ClientCachedEntry,
  listSavedTryOnHistory,
  setClientTryOnCache,
} from "@/lib/clientTryOnCache";
import {
  prepareStandingPhotoInBrowser,
  renderPracticeCompositePreview,
} from "@/lib/clientVision";
import { evaluateProductFit } from "@/lib/fitEngine";
import { needsFreshPersonUpload, SavedFitPass, saveFitPass } from "@/lib/fitPassStorage";
import { safeParseJson } from "@/lib/safeFetchJson";
import {
  loadStoredFitPreference,
  loadStoredHeightCm,
  saveStoredFitPreference,
  saveStoredHeightCm,
} from "@/lib/shopStateStorage";
import { initTelemetry, trackEvent } from "@/lib/telemetry";
import {
  BodyMeasurementsCm,
  FitPreference,
  FitReport,
  GuestQuotaStatus,
  OutfitLayerSelection,
  OutfitLayerSlot,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  ThreeDJobRecord,
  ThreeDMode,
  TryOnJobRecord,
  getOutfitSlotForCategory,
} from "@/types/truefit";

interface OutfitBuilderModalProps {
  open: boolean;
  products: ProductItem[];
  slots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>;
  fitPass: SavedFitPass | null;
  mockMode: boolean;
  onUpdateSlot: (slot: OutfitLayerSlot, selection: OutfitLayerSelection | null) => void;
  onFitPassUpdated: (nextPass: SavedFitPass) => void;
  onGuestQuotaUpdated?: (nextQuota: GuestQuotaStatus) => void;
  onRequireAuthForTryOnLimit?: () => void;
  onSyncTryOnToCloud?: (entry: {
    id: string;
    productId: string;
    displayTitle: string;
    size: SizeCode;
    resultUrl: string;
    createdAt: string;
  }) => void;
  onAddOutfitToCart: (
    entries: Array<{
      productId: string;
      title: string;
      price: number;
      currency: "INR" | "USD";
      size: SizeCode;
      fitLabel: string;
      colorName: string;
      imageUrl: string;
    }>
  ) => void;
  onClose: () => void;
}

const SLOT_META: Array<{
  slot: OutfitLayerSlot;
  stepNum: number;
  title: string;
  shortLabel: string;
  emptyNote: string;
}> = [
  {
    slot: "bottom",
    stepNum: 1,
    title: "1. Lower",
    shortLabel: "Lower",
    emptyNote: "Pick jeans, trousers, or joggers",
  },
  {
    slot: "top",
    stepNum: 2,
    title: "2. Upper",
    shortLabel: "Upper",
    emptyNote: "Pick a shirt, tee, or knit",
  },
  {
    slot: "outer",
    stepNum: 3,
    title: "3. Outerwear",
    shortLabel: "Outerwear",
    emptyNote: "Optional coat, blazer, or jacket",
  },
];

interface StageSnapshot {
  key: string;
  label: string;
  imageUrl: string;
}

export default function OutfitBuilderModal({
  open,
  products,
  slots,
  fitPass,
  mockMode,
  onUpdateSlot,
  onFitPassUpdated,
  onGuestQuotaUpdated,
  onRequireAuthForTryOnLimit,
  onSyncTryOnToCloud,
  onAddOutfitToCart,
  onClose,
}: OutfitBuilderModalProps) {
  const [consent, setConsent] = useState(Boolean(fitPass));
  const [heightCm, setHeightCm] = useState(() => fitPass?.heightCm ?? loadStoredHeightCm() ?? 170);
  const [fitPreference, setFitPreference] = useState<FitPreference>(
    () => fitPass?.fitPreference ?? loadStoredFitPreference() ?? "regular"
  );
  const [pendingPreparedFile, setPendingPreparedFile] = useState<File | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [activePickerSlot, setActivePickerSlot] = useState<OutfitLayerSlot>("bottom");
  const [savedLooks, setSavedLooks] = useState<Array<ClientCachedEntry & { key: string }>>([]);

  const [stages, setStages] = useState<StageSnapshot[]>([]);
  const [activeStageIdx, setActiveStageIdx] = useState(0);
  const [stageView, setStageView] = useState<"layered" | "slider" | "3d">("layered");

  const [threeDMode, setThreeDMode] = useState<ThreeDMode>("fast");
  const [threeDJob, setThreeDJob] = useState<ThreeDJobRecord | null>(null);
  const [threeDLoading, setThreeDLoading] = useState(false);

  useEffect(() => {
    const storedHeight = loadStoredHeightCm();
    const storedPref = loadStoredFitPreference();
    if (fitPass) {
      setConsent(true);
      setHeightCm(storedHeight ?? fitPass.heightCm);
      setFitPreference(storedPref ?? fitPass.fitPreference);
    } else {
      if (storedHeight !== null) setHeightCm(storedHeight);
      if (storedPref !== null) setFitPreference(storedPref);
    }
  }, [fitPass]);

  useEffect(() => {
    if (open) {
      void initTelemetry();
      setSavedLooks(listSavedTryOnHistory(10));
    }
  }, [open]);

  if (!open) return null;

  const activeOrder: OutfitLayerSlot[] = (["bottom", "top", "outer"] as OutfitLayerSlot[]).filter(
    (slot) => Boolean(slots[slot])
  );

  // Compute 0-credit per-piece FitReport when standing measurements are ready
  const layerEvaluations: Partial<
    Record<
      OutfitLayerSlot,
      {
        product: ProductItem;
        selection: OutfitLayerSelection;
        chosenSize: SizeCode;
        fitReport: FitReport | null;
      }
    >
  > = {};

  let totalOutfitInr = 0;
  for (const slot of activeOrder) {
    const sel = slots[slot];
    if (!sel) continue;
    const base = products.find((p) => p.id === sel.productId);
    if (!base) continue;
    const resolved = resolveProductColorVariant(base, sel.colorIdx);
    const fitReport = fitPass?.body
      ? evaluateProductFit({
          body: fitPass.body,
          product: resolved,
          fitPreference,
        })
      : null;
    const chosenSize = sel.size ?? fitReport?.recommendedSize ?? "M";
    layerEvaluations[slot] = { product: resolved, selection: sel, chosenSize, fitReport };
    totalOutfitInr += resolved.price;
  }

  function handleHeightChange(nextHeight: number) {
    setHeightCm(nextHeight);
    saveStoredHeightCm(nextHeight);
    if (fitPass) {
      const rescaled = rescaleBodyMeasurements(fitPass.body, nextHeight);
      const updated: SavedFitPass = {
        ...fitPass,
        heightCm: nextHeight,
        fitPreference,
        body: rescaled,
        savedAt: new Date().toISOString(),
      };
      saveFitPass(updated);
      onFitPassUpdated(updated);
    }
  }

  function handleFitPreferenceChange(nextPref: FitPreference) {
    setFitPreference(nextPref);
    saveStoredFitPreference(nextPref);
    if (fitPass) {
      const updated: SavedFitPass = {
        ...fitPass,
        heightCm,
        fitPreference: nextPref,
        savedAt: new Date().toISOString(),
      };
      saveFitPass(updated);
      onFitPassUpdated(updated);
    }
  }

  async function handleStandingPhotoPicked(rawFile: File) {
    if (!consent) {
      setPhotoError("Please tick the 18+ adult permission box first.");
      return;
    }
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const prepared = await prepareStandingPhotoInBrowser(rawFile, heightCm, {
        removeBackground: true,
      });
      if (!prepared.validation.allowed || !prepared.body) {
        setPhotoError(prepared.validation.message);
        return;
      }

      // Preprocess & preview locally first — do NOT upload or send to Clothsy AI until the user clicks Send!
      setPendingPreparedFile(prepared.file);
      saveStoredHeightCm(heightCm);
      saveStoredFitPreference(fitPreference);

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
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Could not process photo.");
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function waitForTryOnCompletion(job: TryOnJobRecord): Promise<TryOnJobRecord> {
    let currentJob = job;
    for (let attempt = 0; attempt < 55 && currentJob.status === "pending"; attempt += 1) {
      await new Promise((r) => setTimeout(r, 1100));
      const pRes = await fetch(`/api/tryon/${currentJob.id}`);
      if (!pRes.ok) continue;
      const parsedPoll = await safeParseJson<{ job?: TryOnJobRecord }>(pRes);
      if (parsedPoll.data?.job) currentJob = parsedPoll.data.job;
    }
    return currentJob;
  }

  async function handleRunChainedOutfit() {
    if (!fitPass?.previewDataUrl || !fitPass.body) {
      setRunError("Upload and preprocess a standing photo above first.");
      return;
    }
    if (activeOrder.length < 2) {
      setRunError("Select at least 2 layers (for example Jeans + T-Shirt, or Jeans + T-Shirt + Coat).");
      return;
    }

    setRunning(true);
    setRunError(null);
    setStageView("layered");
    setThreeDJob(null);

    const initialStage: StageSnapshot = {
      key: "original",
      label: "Preprocessed Photo",
      imageUrl: fitPass.previewDataUrl,
    };
    const nextStages: StageSnapshot[] = [initialStage];
    setStages(nextStages);
    setActiveStageIdx(0);

    let prevJob: TryOnJobRecord | null = null;
    let runningCompositeUrl = fitPass.previewDataUrl;

    try {
      const activeBody =
        Math.abs(fitPass.body.heightCm - heightCm) > 0.5
          ? rescaleBodyMeasurements(fitPass.body, heightCm)
          : fitPass.body;

      let activePersonId = fitPass.personImageId;
      let activePersonHash = fitPass.personHash;
      let activeExpires = fitPass.expiresAt;

      const uploadFreshPerson = async (forceFresh = false) => {
        setProgressMsg(
          forceFresh
            ? "Refreshing standing photo with Clothsy AI…"
            : "Uploading preprocessed standing photo to Clothsy AI…"
        );
        let fileToUpload = pendingPreparedFile;
        if (!fileToUpload) {
          const blobRes = await fetch(fitPass.previewDataUrl);
          const blob = await blobRes.blob();
          fileToUpload = new File([blob], "shopper-standing.jpg", {
            type: blob.type === "image/png" ? "image/png" : "image/jpeg",
          });
        }
        const form = new FormData();
        form.append("photo", fileToUpload);
        form.append("consent", "true");
        form.append("poseValidation", JSON.stringify(fitPass.validation));
        if (forceFresh) form.append("forceFresh", "true");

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
        activePersonId = upJson.personImageId;
        activePersonHash = upJson.personHash ?? "";
        activeExpires = upJson.expiresAt ?? activeExpires;

        const uploadedPass: SavedFitPass = {
          ...fitPass,
          heightCm,
          fitPreference,
          body: activeBody,
          personImageId: activePersonId,
          personHash: activePersonHash,
          expiresAt: activeExpires,
          savedAt: new Date().toISOString(),
        };
        saveFitPass(uploadedPass);
        onFitPassUpdated(uploadedPass);
      };

      if (needsFreshPersonUpload(activePersonId, activeExpires)) {
        await uploadFreshPerson(false);
      }

      for (let i = 0; i < activeOrder.length; i += 1) {
        const slot = activeOrder[i];
        const info = layerEvaluations[slot];
        if (!info) continue;

        const swatch = info.product.colors[info.selection.colorIdx] ?? info.product.colors[0];
        const isLayeredOuterwear = slot === "outer" && Boolean(layerEvaluations.top);
        setProgressMsg(
          `Layer ${i + 1}/${activeOrder.length}: Fitting ${info.product.displayTitle} (${swatch?.name ?? "Default"}, Size ${info.chosenSize})…`
        );

        const startLayerRequest = async () => {
          const res = await fetch("/api/tryon", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              consent: true,
              personImageId: activePersonId,
              personHash: activePersonHash,
              productId: info.product.id,
              colorVariant: swatch?.name,
              fitPreference,
              requestedSize: info.chosenSize,
              body: activeBody,
              poseValidation: fitPass.validation,
              previousTryOnId: prevJob?.id,
              previousClothsyResultUrl: prevJob?.clothsyResultUrl,
              isLayeredOuterwear,
            }),
          });
          const parsedData = await safeParseJson<{
            job?: TryOnJobRecord;
            fitReport?: FitReport | null;
            guestQuota?: GuestQuotaStatus;
            error?: string;
            code?: string;
          }>(res);
          const data = parsedData.data ?? (parsedData.errorText ? { error: parsedData.errorText } : {});
          return { res, data };
        };

        let { res, data } = await startLayerRequest();
        if (
          !res.ok &&
          !prevJob &&
          (data.code === "INVALID_IMAGE_ID" || data.code === "STALE_PERSON_ID")
        ) {
          await uploadFreshPerson(true);
          ({ res, data } = await startLayerRequest());
        }

        if (data.guestQuota) {
          onGuestQuotaUpdated?.(data.guestQuota);
        }
        if (res.status === 401 && data.code === "SIGNIN_REQUIRED_TRYON_LIMIT") {
          onRequireAuthForTryOnLimit?.();
          setRunning(false);
          setProgressMsg(null);
          return;
        }
        if (!res.ok || !data.job) {
          throw new Error(data.error ?? `Failed starting ${info.product.displayTitle}.`);
        }

        let job = data.job;
        if (job.status === "blocked_out_of_stock") {
          throw new Error(
            `${info.product.displayTitle} (${swatch?.name}) Size ${info.chosenSize} is out of stock — pick another size/color above (0 credits spent).`
          );
        }

        if (job.status === "pending") {
          job = await waitForTryOnCompletion(job);
        }

        if (job.status !== "success") {
          throw new Error(job.message ?? `Layer ${i + 1} (${info.product.displayTitle}) could not complete.`);
        }

        if (job.mockMode && runningCompositeUrl) {
          const flatVisual =
            swatch?.tryOnImageUrl ?? info.product.tryOnImageUrl ?? info.product.imageUrl;
          runningCompositeUrl = await renderPracticeCompositePreview({
            personDataUrl: runningCompositeUrl,
            garmentImageUrl: flatVisual,
            shoulderYNorm: fitPass.body.shoulderYNorm,
            hipYNorm: fitPass.body.hipYNorm,
            isBottomGarment: slot === "bottom",
            hemLineYNorm:
              data.fitReport?.evaluations[info.chosenSize]?.hemLineYNorm ??
              (slot === "bottom" ? 0.91 : slot === "outer" ? 0.66 : 0.58),
            widthScale: isLayeredOuterwear ? 1.08 : 1,
          });
        } else {
          runningCompositeUrl = job.resultUrl || runningCompositeUrl;
        }

        prevJob = job;
        const shortCat =
          slot === "bottom" ? "Bottoms" : slot === "top" ? "Top" : "Coat";
        const stageUrl = job.resultUrl || runningCompositeUrl;
        nextStages.push({
          key: `${slot}-${job.id}`,
          label: `${i + 1}. + ${shortCat}`,
          imageUrl: stageUrl,
        });
        setStages([...nextStages]);
        setActiveStageIdx(nextStages.length - 1);

        // Persist every generated stage in browser history so earlier looks are always remembered
        if (runningCompositeUrl) {
          const comboTitle = activeOrder
            .slice(0, i + 1)
            .map((s) => layerEvaluations[s]?.product.displayTitle ?? s)
            .join(" + ");
          setClientTryOnCache(
            {
              personHash: activePersonHash || activePersonId,
              productId: `outfit:${activeOrder
                .slice(0, i + 1)
                .map((s) => layerEvaluations[s]?.product.id ?? s)
                .join("+")}`,
              size: info.chosenSize,
              fitPreference,
            },
            {
              job,
              fitReport: data.fitReport ?? info.fitReport ?? null,
              displayUrl: runningCompositeUrl,
              cachedAtMs: Date.now(),
              productId: info.product.id,
              displayTitle: comboTitle,
              colorName: swatch?.name ?? "Default",
              size: info.chosenSize,
            }
          );
          setSavedLooks(listSavedTryOnHistory(10));
        }

        if (onSyncTryOnToCloud) {
          onSyncTryOnToCloud({
            id: job.id,
            productId: info.product.id,
            displayTitle: info.product.displayTitle,
            size: info.chosenSize,
            resultUrl: job.resultUrl || runningCompositeUrl,
            createdAt: new Date().toISOString(),
          });
        }
      }

      void trackEvent("tryon_completed", {
        ok: true,
        meta: { layeredOutfit: true, layers: activeOrder.length, mockMode },
      });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "Could not build full outfit preview.");
    } finally {
      setRunning(false);
      setProgressMsg(null);
    }
  }

  async function handleOpen3DOutfit(requestedMode?: ThreeDMode) {
    const modeToUse = requestedMode ?? threeDMode;
    const finalStage = stages[stages.length - 1];
    if (!finalStage) return;
    setStageView("3d");
    setThreeDLoading(true);
    try {
      const res = await fetch("/api/3d", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: finalStage.imageUrl,
          mode: modeToUse,
        }),
      });
      const json = (await res.json()) as { job: ThreeDJobRecord };
      setThreeDJob(json.job);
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

  async function handleDownloadOutfitPhoto(url: string) {
    const filename = `pehnava-complete-look-${activeOrder.length}pc.jpg`;
    try {
      const res = await fetch(url);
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
      a.href = url;
      a.download = filename;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  const finalStage = stages.length > 1 ? stages[stages.length - 1] : null;
  const shownStage = stages[activeStageIdx] ?? stages[stages.length - 1] ?? null;

  return (
    <div
      className="tf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Style a Complete Look"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tf-modal-card" style={{ maxWidth: 980 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 className="font-display" style={{ fontSize: "1.24rem", fontWeight: 800, color: "var(--ink)" }}>
              Style a Complete Look
            </h2>
            <p style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 2 }}>
              Pair bottoms, a top, and outerwear together and preview the full outfit on your photo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Complete Look modal"
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface-muted)",
              color: "var(--ink)",
              borderRadius: 999,
              width: 32,
              height: 32,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Standing Photo Onboarding Banner if shopper has not uploaded a standing photo yet */}
        {!fitPass ? (
          <div
            style={{
              background: "var(--surface-elevated)",
              border: "1px solid var(--border)",
              borderRadius: 14,
              padding: 14,
              marginBottom: 16,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <div
                style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.82rem", fontWeight: 600 }}
              >
                <SquashToggle
                  size="sm"
                  checked={consent}
                  onChange={(next) => setConsent(next)}
                  ariaLabel="Confirm 18+ adult consent for virtual try-on"
                  onIcon={<Check size={10} />}
                  label={<span>I am 18+ and consent to try on outfits on my standing photo</span>}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: "0.78rem", fontWeight: 700 }}>Height: {heightCm} cm</span>
                <input
                  type="range"
                  min={145}
                  max={205}
                  value={heightCm}
                  onChange={(e) => handleHeightChange(Number(e.target.value))}
                />
                {(["slim", "regular", "relaxed"] as FitPreference[]).map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => handleFitPreferenceChange(pref)}
                    className={`tf-pill-btn ${fitPreference === pref ? "active" : ""}`}
                    style={{ padding: "4px 10px", fontSize: "0.74rem", textTransform: "capitalize" }}
                  >
                    {pref}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label className="tf-primary-indigo-btn" style={{ width: "auto", cursor: "pointer", padding: "10px 16px", fontSize: "0.84rem" }}>
                <Upload size={15} />
                {processingPhoto ? "Preprocessing Photo…" : "Choose Standing Front Photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleStandingPhotoPicked(f);
                  }}
                />
              </label>
              <span style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                Cropped, background-cleaned, and enhanced locally first — nothing is sent to Clothsy AI until you click Send below.
              </span>
            </div>

            {photoError && (
              <div style={{ fontSize: "0.78rem", color: "var(--rose-ink)", fontWeight: 600 }}>
                {photoError}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              background: "var(--emerald-soft)",
              border: "1px solid var(--emerald-border)",
              color: "var(--emerald-ink)",
              borderRadius: 12,
              padding: "8px 12px",
              marginBottom: 16,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              fontSize: "0.78rem",
              fontWeight: 700,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <CheckCircle2 size={15} /> Preprocessed Photo Ready ({heightCm} cm)
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input
                type="range"
                aria-label="Adjust height in cm"
                min={145}
                max={205}
                value={heightCm}
                onChange={(e) => handleHeightChange(Number(e.target.value))}
                style={{ width: 92 }}
              />
              <span style={{ opacity: 0.85 }}>Fit:</span>
              {(["slim", "regular", "relaxed"] as FitPreference[]).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => handleFitPreferenceChange(pref)}
                  className={`tf-pill-btn ${fitPreference === pref ? "active" : ""}`}
                  style={{ padding: "3px 9px", fontSize: "0.72rem", textTransform: "capitalize" }}
                >
                  {pref}
                </button>
              ))}
              <label
                style={{
                  border: "1px solid var(--emerald-border)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                  borderRadius: 999,
                  padding: "3px 10px",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {processingPhoto ? "Processing…" : "Change Photo"}
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleStandingPhotoPicked(f);
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {/* Main Split: Left = Visual Lower/Upper/Outerwear Photo Picker + Selected Strip, Right = Preview Stage */}
        <div className="tf-outfit-builder-grid">
          {/* Left Column: Visual Lower / Upper / Outerwear Catalog Picker */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Slot Tabs showing selected thumbnail for each slot */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              {SLOT_META.map((meta) => {
                const sel = slots[meta.slot];
                const chosenProd = sel ? products.find((p) => p.id === sel.productId) : undefined;
                const chosenSw = chosenProd
                  ? chosenProd.colors[sel?.colorIdx ?? 0] ?? chosenProd.colors[0]
                  : undefined;
                const isActiveTab = activePickerSlot === meta.slot;
                return (
                  <button
                    key={meta.slot}
                    type="button"
                    onClick={() => setActivePickerSlot(meta.slot)}
                    style={{
                      border: isActiveTab ? "2px solid var(--ink)" : "1px solid var(--border)",
                      background: isActiveTab ? "var(--surface)" : "var(--surface-elevated)",
                      borderRadius: 12,
                      padding: "8px 8px",
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      textAlign: "left",
                      minWidth: 0,
                    }}
                  >
                    {chosenProd ? (
                      <img
                        src={chosenSw?.imageUrl ?? chosenProd.imageUrl}
                        alt={chosenProd.displayTitle}
                        style={{
                          width: 32,
                          height: 38,
                          objectFit: "cover",
                          borderRadius: 6,
                          flexShrink: 0,
                          background: "var(--surface-muted)",
                        }}
                      />
                    ) : (
                      <span
                        style={{
                          width: 32,
                          height: 38,
                          borderRadius: 6,
                          background: "var(--surface-muted)",
                          color: "var(--muted)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "0.75rem",
                          fontWeight: 800,
                          flexShrink: 0,
                        }}
                      >
                        {meta.stepNum}
                      </span>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: "0.76rem", fontWeight: 800, color: "var(--ink)" }}>
                        {meta.shortLabel}
                      </div>
                      <div
                        style={{
                          fontSize: "0.66rem",
                          color: chosenProd ? "var(--emerald-ink)" : "var(--muted)",
                          fontWeight: 600,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {chosenProd ? chosenProd.displayTitle : "Tap to pick"}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Visual Photo Grid for the Active Slot (All Uppers / All Lowers / All Outerwear) */}
            {(() => {
              const activeMeta = SLOT_META.find((m) => m.slot === activePickerSlot) ?? SLOT_META[0];
              const slotProducts = products.filter(
                (p) => getOutfitSlotForCategory(p.category) === activePickerSlot
              );
              const currentSel = slots[activePickerSlot];

              return (
                <div
                  style={{
                    background: "var(--surface-elevated)",
                    border: "1px solid var(--border)",
                    borderRadius: 14,
                    padding: 10,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: "0.8rem", color: "var(--ink)" }}>
                      Choose {activeMeta.shortLabel} ({slotProducts.length} options)
                    </strong>
                    {currentSel && (
                      <button
                        type="button"
                        onClick={() => onUpdateSlot(activePickerSlot, null)}
                        style={{
                          border: "1px solid var(--border)",
                          background: "var(--surface)",
                          color: "var(--muted)",
                          borderRadius: 999,
                          padding: "2px 9px",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                        }}
                      >
                        Clear {activeMeta.shortLabel}
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
                      gap: 8,
                      maxHeight: 290,
                      overflowY: "auto",
                      paddingRight: 2,
                    }}
                  >
                    {slotProducts.map((p) => {
                      const isPicked = currentSel?.productId === p.id;
                      const pickedColorIdx = isPicked ? currentSel?.colorIdx ?? 0 : 0;
                      const sw = p.colors[pickedColorIdx] ?? p.colors[0];
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (isPicked) {
                              onUpdateSlot(activePickerSlot, null);
                            } else {
                              onUpdateSlot(activePickerSlot, {
                                slot: activePickerSlot,
                                productId: p.id,
                                colorIdx: 0,
                              });
                            }
                          }}
                          style={{
                            border: isPicked ? "2px solid var(--ink)" : "1px solid var(--border)",
                            background: "var(--surface)",
                            borderRadius: 10,
                            padding: 5,
                            textAlign: "left",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                            position: "relative",
                          }}
                        >
                          <div
                            style={{
                              width: "100%",
                              aspectRatio: "4 / 4.4",
                              borderRadius: 7,
                              overflow: "hidden",
                              background: "var(--surface-muted)",
                              position: "relative",
                            }}
                          >
                            <img
                              src={sw?.imageUrl ?? p.imageUrl}
                              alt={p.displayTitle}
                              loading="lazy"
                              decoding="async"
                              style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                            />
                            {isPicked && (
                              <span
                                style={{
                                  position: "absolute",
                                  top: 5,
                                  right: 5,
                                  background: "var(--accent)",
                                  color: "var(--accent-contrast)",
                                  borderRadius: 999,
                                  padding: "2px 6px",
                                  fontSize: "0.62rem",
                                  fontWeight: 800,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 2,
                                }}
                              >
                                <Check size={10} /> Picked
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              color: "var(--ink)",
                              lineHeight: 1.2,
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {p.displayTitle}
                          </div>
                          <div style={{ fontSize: "0.68rem", fontWeight: 800, color: "var(--muted)" }}>
                            ₹{p.price.toLocaleString("en-IN")}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Compact Selected Pieces Controls (Color Dots + Size Pills + Fit Score) */}
            {activeOrder.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activeOrder.map((slot) => {
                  const meta = SLOT_META.find((m) => m.slot === slot)!;
                  const sel = slots[slot];
                  const info = layerEvaluations[slot];
                  if (!sel || !info) return null;
                  const activeProd = info.product;
                  const activeSwatch = activeProd.colors[sel.colorIdx ?? 0] ?? activeProd.colors[0];
                  const chosenSize = info.chosenSize;
                  const sizeEval = info.fitReport?.evaluations[chosenSize];
                  const inStock = activeProd.sizes[chosenSize]?.inStock ?? true;

                  return (
                    <div
                      key={slot}
                      style={{
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                        padding: "8px 10px",
                        display: "flex",
                        gap: 10,
                        alignItems: "center",
                      }}
                    >
                      <img
                        src={activeSwatch?.imageUrl ?? activeProd.imageUrl}
                        alt={activeProd.displayTitle}
                        style={{
                          width: 42,
                          height: 52,
                          objectFit: "cover",
                          borderRadius: 7,
                          background: "var(--surface-muted)",
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 700,
                              color: "var(--ink)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {meta.shortLabel}: {activeProd.displayTitle}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${activeProd.displayTitle}`}
                            onClick={() => onUpdateSlot(slot, null)}
                            style={{
                              border: "none",
                              background: "transparent",
                              color: "var(--muted)",
                              display: "inline-flex",
                            }}
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          {activeProd.colors.map((c, cIdx) => (
                            <button
                              key={c.name}
                              type="button"
                              title={c.name}
                              onClick={() => onUpdateSlot(slot, { ...sel, colorIdx: cIdx })}
                              style={{
                                width: 15,
                                height: 15,
                                borderRadius: 999,
                                background: c.hex,
                                border:
                                  (sel.colorIdx ?? 0) === cIdx
                                    ? "2px solid var(--ink)"
                                    : "1px solid var(--border-strong)",
                              }}
                            />
                          ))}
                          <div style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
                            {SIZE_ORDER.map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => onUpdateSlot(slot, { ...sel, size: sz })}
                                style={{
                                  padding: "2px 6px",
                                  borderRadius: 999,
                                  fontSize: "0.66rem",
                                  fontWeight: 700,
                                  border:
                                    chosenSize === sz
                                      ? "1.5px solid var(--accent)"
                                      : "1px solid var(--border)",
                                  background: chosenSize === sz ? "var(--accent)" : "var(--surface)",
                                  color:
                                    chosenSize === sz
                                      ? "var(--accent-contrast)"
                                      : activeProd.sizes[sz].inStock
                                      ? "var(--ink)"
                                      : "var(--muted)",
                                }}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                          <span
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: 700,
                              color: !inStock ? "var(--rose-ink)" : "var(--emerald-ink)",
                            }}
                          >
                            {!inStock
                              ? `Size ${chosenSize} OOS`
                              : sizeEval
                              ? `${sizeEval.badgeLabel} (${sizeEval.fitScore}%)`
                              : "Ready"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {Boolean(slots.outer) && !slots.top && (
              <div
                style={{
                  background: "var(--amber-soft)",
                  border: "1px solid var(--amber-border)",
                  color: "var(--amber-ink)",
                  borderRadius: 10,
                  padding: "7px 10px",
                  fontSize: "0.74rem",
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                Tip for cleaner layering: add an <strong>Upper</strong> (tee or shirt) so the outerwear layers cleanly over it instead of keeping your original photo&apos;s shirt underneath.
              </div>
            )}

            <ProgressMorphButton
              loading={running}
              progress={
                running && activeOrder.length > 0
                  ? Math.max(8, Math.round((Math.max(0, stages.length - 1) / activeOrder.length) * 100))
                  : undefined
              }
              hasError={Boolean(runError)}
              loadingLabel={progressMsg ?? "Fitting Layer"}
              doneLabel="Complete Look Ready!"
              disabled={activeOrder.length < 2}
              onClick={() => void handleRunChainedOutfit()}
              idleContent={
                <>
                  <Sparkles size={16} />
                  Send to Clothsy AI &amp; Preview ({activeOrder.length} Pieces)
                </>
              }
            />

            <div style={{ fontSize: "0.72rem", color: "var(--muted)", lineHeight: 1.4 }}>
              Reviews your preprocessed photo locally first — nothing is sent to Clothsy AI until you click Send above.
            </div>

            {runError && (
              <div
                style={{
                  background: "var(--rose-soft)",
                  border: "1px solid var(--rose-border)",
                  color: "var(--rose-ink)",
                  borderRadius: 10,
                  padding: "8px 10px",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  display: "flex",
                  gap: 6,
                  alignItems: "flex-start",
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{runError}</span>
              </div>
            )}
          </div>

          {/* Right Column: Layered Try-On Stage, Stage Progression & 3D / Slider */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="tf-stage">
              {running && (
                <span className="tf-stage-pill" style={{ zIndex: 9 }}>
                  {progressMsg ?? "Draping outfit layer…"}
                </span>
              )}

              {stageView === "3d" && finalStage ? (
                <div style={{ width: "100%", padding: 8 }}>
                  <ThreeDTurntable
                    job={threeDJob}
                    loading={threeDLoading}
                    mode={threeDMode}
                    selectedSize={layerEvaluations.outer?.chosenSize ?? layerEvaluations.top?.chosenSize ?? "M"}
                    posterUrl={finalStage.imageUrl}
                    onModeChange={(nextMode) => {
                      setThreeDMode(nextMode);
                      void handleOpen3DOutfit(nextMode);
                    }}
                    onGenerate={(m) => void handleOpen3DOutfit(m)}
                  />
                </div>
              ) : stageView === "slider" && finalStage && fitPass ? (
                <BeforeAfterSlider beforeUrl={fitPass.previewDataUrl} afterUrl={finalStage.imageUrl} />
              ) : shownStage ? (
                <SkeletonHandoffImage
                  src={shownStage.imageUrl}
                  alt={shownStage.label}
                  wrapperClassName="tf-stage-frame"
                  className="tf-stage-img"
                  skeletonBorderRadius={10}
                />
              ) : fitPass ? (
                <SkeletonHandoffImage
                  src={fitPass.previewDataUrl}
                  alt="Standing photo ready for layering"
                  wrapperClassName="tf-stage-frame"
                  className="tf-stage-img"
                  skeletonBorderRadius={10}
                />
              ) : (
                <div style={{ textAlign: "center", color: "var(--muted)", padding: 24, fontSize: "0.84rem" }}>
                  <Layers size={28} style={{ marginBottom: 8, opacity: 0.7 }} />
                  <div>Upload a standing photo on the left to preview your complete outfit.</div>
                </div>
              )}
            </div>

            {/* Step-by-Step Progression Tabs & View Mode Controls */}
            {stages.length > 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {stages.map((st, idx) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => {
                        setStageView("layered");
                        setActiveStageIdx(idx);
                      }}
                      className={`tf-pill-btn ${
                        stageView === "layered" && activeStageIdx === idx ? "active" : ""
                      }`}
                      style={{ fontSize: "0.74rem", padding: "5px 10px" }}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {finalStage && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="tf-action-chip"
                      onClick={() => void handleDownloadOutfitPhoto(shownStage?.imageUrl ?? finalStage.imageUrl)}
                    >
                      <Download size={14} />
                      Download Photo
                    </button>

                    <button
                      type="button"
                      className={`tf-action-chip ${stageView === "slider" ? "emerald" : ""}`}
                      onClick={() =>
                        setStageView((prev) => (prev === "slider" ? "layered" : "slider"))
                      }
                    >
                      <SlidersHorizontal size={14} />
                      {stageView === "slider" ? "Back to Stage View" : "Before / After Full Outfit"}
                    </button>

                    <button
                      type="button"
                      className="tf-purple-3d-btn"
                      onClick={() => void handleOpen3DOutfit()}
                    >
                      <RotateCw size={14} />
                      Spin Full Outfit in 360° 3D
                    </button>
                  </div>
                )}
              </div>
            )}

            {savedLooks.length > 0 && (
              <div
                style={{
                  background: "var(--surface-elevated)",
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: "8px 10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <strong style={{ fontSize: "0.74rem", color: "var(--ink)" }}>
                  Recent Generated Photos ({savedLooks.length})
                </strong>
                <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
                  {savedLooks.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => {
                        setStageView("layered");
                        setStages([
                          {
                            key: entry.key,
                            label: entry.displayTitle ?? "Saved Look",
                            imageUrl: entry.displayUrl,
                          },
                        ]);
                        setActiveStageIdx(0);
                      }}
                      title={`View ${entry.displayTitle ?? "Saved Look"}`}
                      style={{
                        flexShrink: 0,
                        width: 64,
                        border: "1px solid var(--border)",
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
                          height: 68,
                          objectFit: "cover",
                          borderRadius: 5,
                          display: "block",
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeOrder.length >= 1 && (
              <button
                type="button"
                className="tf-dark-cta-btn"
                onClick={() => {
                  const entries = activeOrder
                    .map((slot) => layerEvaluations[slot])
                    .filter((x): x is NonNullable<typeof x> => Boolean(x))
                    .map((info) => {
                      const sw = info.product.colors[info.selection.colorIdx] ?? info.product.colors[0];
                      const badge =
                        info.fitReport?.evaluations[info.chosenSize]?.badgeLabel ?? "Verified Fit";
                      return {
                        productId: info.product.id,
                        title: info.product.displayTitle,
                        price: info.product.price,
                        currency: info.product.currency,
                        size: info.chosenSize,
                        fitLabel: badge,
                        colorName: sw?.name ?? "Default",
                        imageUrl: sw?.imageUrl ?? info.product.imageUrl,
                      };
                    });
                  onAddOutfitToCart(entries);
                  onClose();
                }}
              >
                <Check size={16} />
                Add All {activeOrder.length} Items to Bag (₹{totalOutfitInr.toLocaleString("en-IN")})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
