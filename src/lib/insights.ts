import { kvGet, kvSet } from "@/lib/cache";
import { getProductById, listProducts } from "@/lib/catalog";
import { SIZE_ORDER, SizeCode, StoreInsightsSnapshot } from "@/types/truefit";

const INSIGHTS_KEY = "truefit:insights:v1";
const RESTOCK_KEY = "truefit:restock:v1";

interface InsightsState {
  totalTryOnsCompleted: number;
  totalLatencyMs: number;
  timedRenderCount: number;
  cacheHitCount: number;
  creditsSavedBreakdown: {
    selfieBlocked: number;
    outOfStockPreCheck: number;
    cacheHits: number;
  };
  soldOutDemand: Record<string, number>; // `${productId}::${size}`
  sizeChecks: Record<string, { total: number; shiftedUp: number; shiftedDown: number }>;
}

const DEFAULT_STATE: InsightsState = {
  totalTryOnsCompleted: 0,
  totalLatencyMs: 0,
  timedRenderCount: 0,
  cacheHitCount: 0,
  creditsSavedBreakdown: {
    selfieBlocked: 0,
    outOfStockPreCheck: 0,
    cacheHits: 0,
  },
  soldOutDemand: {},
  sizeChecks: {},
};

async function loadState(): Promise<InsightsState> {
  const stored = await kvGet<InsightsState>(INSIGHTS_KEY);
  if (!stored) {
    return structuredClone(DEFAULT_STATE);
  }
  return stored;
}

async function saveState(state: InsightsState): Promise<void> {
  await kvSet(INSIGHTS_KEY, state);
}

export async function recordTryOnMetric(params: { latencyMs?: number; cached: boolean }): Promise<void> {
  const state = await loadState();
  state.totalTryOnsCompleted += 1;
  if (params.cached) {
    state.cacheHitCount += 1;
    state.creditsSavedBreakdown.cacheHits += 1;
  } else if (params.latencyMs && params.latencyMs > 0) {
    state.totalLatencyMs += params.latencyMs;
    state.timedRenderCount += 1;
  }
  await saveState(state);
}

export async function recordCreditSaved(
  reason: "selfie_blocked" | "out_of_stock_precheck" | "cache_hit"
): Promise<void> {
  const state = await loadState();
  if (reason === "selfie_blocked") state.creditsSavedBreakdown.selfieBlocked += 1;
  else if (reason === "out_of_stock_precheck") state.creditsSavedBreakdown.outOfStockPreCheck += 1;
  else state.creditsSavedBreakdown.cacheHits += 1;
  await saveState(state);
}

export async function recordOutOfStockDemand(productId: string, size: SizeCode): Promise<void> {
  const state = await loadState();
  const compositeKey = `${productId}::${size}`;
  state.soldOutDemand[compositeKey] = (state.soldOutDemand[compositeKey] ?? 0) + 1;
  await saveState(state);
}

export async function recordSizeRecommendationShift(
  productId: string,
  baseSize: SizeCode,
  recommendedSize: SizeCode
): Promise<void> {
  const state = await loadState();
  if (!state.sizeChecks[productId]) {
    state.sizeChecks[productId] = { total: 0, shiftedUp: 0, shiftedDown: 0 };
  }
  state.sizeChecks[productId].total += 1;
  const baseIdx = SIZE_ORDER.indexOf(baseSize);
  const recIdx = SIZE_ORDER.indexOf(recommendedSize);
  if (recIdx > baseIdx) state.sizeChecks[productId].shiftedUp += 1;
  if (recIdx < baseIdx) state.sizeChecks[productId].shiftedDown += 1;
  await saveState(state);
}

export async function addRestockAlert(params: {
  productId: string;
  size: SizeCode;
  contact: string;
}): Promise<{ id: string; queuedCount: number }> {
  const alerts =
    (await kvGet<Array<{ id: string; productId: string; size: SizeCode; contact: string; createdAt: string }>>(
      RESTOCK_KEY
    )) ?? [];

  const id = `rst_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  alerts.push({
    id,
    productId: params.productId,
    size: params.size,
    contact: params.contact.trim().slice(0, 120),
    createdAt: new Date().toISOString(),
  });
  await kvSet(RESTOCK_KEY, alerts);
  await recordOutOfStockDemand(params.productId, params.size);

  const matchingCount = alerts.filter(
    (a) => a.productId === params.productId && a.size === params.size
  ).length;
  return { id, queuedCount: matchingCount };
}

export async function getStoreOwnerInsights(): Promise<StoreInsightsSnapshot> {
  const state = await loadState();
  const avgMs =
    state.timedRenderCount > 0 ? state.totalLatencyMs / state.timedRenderCount : 0;

  const soldOutDemand = Object.entries(state.soldOutDemand)
    .map(([key, requestCount]) => {
      const [productId, size] = key.split("::") as [string, SizeCode];
      const product = getProductById(productId);
      return {
        productId,
        displayTitle: product?.displayTitle ?? productId,
        size,
        requestCount,
      };
    })
    .sort((a, b) => b.requestCount - a.requestCount);

  const products = listProducts();
  const sizeShiftAlerts = Object.entries(state.sizeChecks)
    .map(([productId, counts]) => {
      const product = products.find((p) => p.id === productId);
      let alertText: string | null = null;
      if (counts.total >= 3) {
        const upPct = Math.round((counts.shiftedUp / counts.total) * 100);
        const downPct = Math.round((counts.shiftedDown / counts.total) * 100);
        if (upPct >= 55) {
          alertText = `${upPct}% of shoppers sized UP in this item — consider tagging "Runs Small".`;
        } else if (downPct >= 55) {
          alertText = `${downPct}% of shoppers sized DOWN in this item — consider tagging "Runs Large".`;
        }
      }
      return {
        productId,
        displayTitle: product?.displayTitle ?? productId,
        totalChecks: counts.total,
        shiftedUpCount: counts.shiftedUp,
        shiftedDownCount: counts.shiftedDown,
        alertText,
      };
    })
    .sort((a, b) => b.totalChecks - a.totalChecks);

  const saved = state.creditsSavedBreakdown;
  return {
    totalTryOnsCompleted: state.totalTryOnsCompleted,
    averageRenderSeconds: Number((avgMs / 1000).toFixed(1)),
    cacheHitCount: state.cacheHitCount,
    creditsSavedBreakdown: {
      ...saved,
      totalCreditsSaved: saved.selfieBlocked + saved.outOfStockPreCheck + saved.cacheHits,
    },
    soldOutDemand,
    sizeShiftAlerts,
  };
}
