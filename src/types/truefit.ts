export type SizeCode = "S" | "M" | "L" | "XL";

export const SIZE_ORDER: readonly SizeCode[] = ["S", "M", "L", "XL"] as const;

export type FitPreference = "slim" | "regular" | "relaxed";

export type IntendedFit = "slim" | "regular" | "oversized";

export type GarmentCategory =
  | "tshirt"
  | "shirt"
  | "jacket"
  | "coat"
  | "hoodie"
  | "sweater"
  | "jeans"
  | "trousers"
  | "joggers"
  | "dress";

export function isLowerBodyCategory(category: GarmentCategory): boolean {
  return category === "jeans" || category === "trousers" || category === "joggers";
}

export type OccasionTag = "Casual" | "Office" | "Party" | "Weekend";

export type FitBadge =
  | "too_tight"
  | "fitted_snug"
  | "just_right"
  | "relaxed_loose";

export type SizingSource = "store_catalog" | "standard_retail_chart" | "exact_custom_cm";

export interface FabricFeel {
  /** 1 = Rigid / No stretch, 2 = Slight stretch, 3 = Stretchy */
  stretch: 1 | 2 | 3;
  /** 1 = Light, 2 = Medium, 3 = Heavy */
  weight: 1 | 2 | 3;
  /** 1 = Crisp / Structured, 2 = Balanced, 3 = Flowy */
  drape: 1 | 2 | 3;
  composition?: string;
  care?: string;
}

export interface GarmentSizeSpec {
  shoulderCm: number;
  chestCm: number;
  lengthCm: number;
  sleeveCm?: number;
  waistCm?: number;
  inseamCm?: number;
  sizeLabel?: string;
  inStock: boolean;
}

export interface ProductColorSwatch {
  name: string;
  hex: string;
  isSolidRecolorReady: boolean;
  imageUrl?: string;
  tryOnImageUrl?: string;
  galleryImages?: string[];
  sourceUrl?: string;
  sizes?: Record<SizeCode, GarmentSizeSpec>;
}

export interface ModelReference {
  modelHeightCm: number;
  modelWears: SizeCode;
  note?: string;
}

export interface ProductItem {
  id: string;
  displayTitle: string;
  subtitle: string;
  clothsyTitle: string;
  category: GarmentCategory;
  occasions: OccasionTag[];
  price: number;
  originalPrice?: number;
  currency: "INR" | "USD";
  rating?: number;
  reviewCount?: number;
  description: string;
  deliveryNote?: string;
  origin?: string;
  sourceUrl?: string;
  imageUrl: string;
  tryOnImageUrl?: string;
  galleryImages?: string[];
  intendedFit: IntendedFit;
  fabricFeel: FabricFeel;
  colors: ProductColorSwatch[];
  modelReference?: ModelReference;
  sizes: Record<SizeCode, GarmentSizeSpec>;
}

/** 2D/3D pose keypoint in normalized [0..1] image coordinates (MediaPipe Pose convention). */
export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface PhotoValidationInput {
  poseCount: number;
  landmarks: PoseLandmark[];
  /** Optional MediaPipe worldLandmarks (meters) for 3D camera pitch tilt compensation. */
  worldLandmarks?: PoseLandmark[];
  imageWidth: number;
  imageHeight: number;
  fileSizeBytes?: number;
  meanLuma?: number;
  meanRgb?: { r: number; g: number; b: number };
  /** Optional ratio of upper garment mask width (from MediaPipe SelfieMulticlass class 4) to shoulder span. */
  upperClothingMaskWidthRatio?: number;
}

export type PhotoGateCode =
  | "OK"
  | "NO_PERSON_DETECTED"
  | "MULTIPLE_PEOPLE_DETECTED"
  | "SELFIE_BLOCKED"
  | "LOW_RESOLUTION"
  | "FILE_TOO_LARGE"
  | "POOR_LIGHTING"
  | "BODY_TILTED"
  | "BAGGY_CLOTHING_TIP";

export interface CropRectNormalized {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PhotoValidationResult {
  allowed: boolean;
  code: PhotoGateCode;
  message: string;
  warnings: Array<{ code: PhotoGateCode; message: string }>;
  framingMode: "full_body" | "head_to_hips" | "incomplete";
  shoulderTiltDeg: number;
  cameraPitchDeg: number;
  autoCropRect: CropRectNormalized | null;
  whiteBalanceGains: { r: number; g: number; b: number } | null;
}

export interface DepthRatios {
  /** Depth-Anything-V2-Small front-to-back chest depth / width ellipse factor (defaults ~0.71). */
  chestDepthRatio?: number;
  /** Depth-Anything-V2-Small waist depth / width ellipse factor (defaults ~0.68). */
  waistDepthRatio?: number;
}

export interface BodyMeasurementsInput {
  heightCm: number;
  landmarks: PoseLandmark[];
  worldLandmarks?: PoseLandmark[];
  /** Actual pixel dimensions of the image matching `landmarks` so asymmetric crops preserve true width proportions. */
  imageWidth?: number;
  imageHeight?: number;
  /** Optional MediaPipe ImageSegmenter pixel silhouette widths as fraction of image width. */
  chestMaskWidthFrac?: number;
  waistMaskWidthFrac?: number;
  depthRatios?: DepthRatios;
}

export interface BodyMeasurementsCm {
  heightCm: number;
  cmPerNormY: number;
  cameraPitchDeg: number;
  shoulderWidthCm: number;
  chestCircumferenceCm: number;
  waistCircumferenceCm: number;
  torsoLengthCm: number;
  armLengthCm: number;
  inseamLengthCm: number;
  shoulderYNorm: number;
  hipYNorm: number;
  usedDepthEstimate: boolean;
}

export interface CustomGarmentMeasurements {
  chestCm: number;
  lengthCm: number;
  shoulderCm?: number;
  referenceSize?: SizeCode;
}

export interface ZoneEaseDetail {
  zone: "shoulders" | "chest" | "length" | "waist" | "hips" | "inseam";
  easeCm: number;
  status: FitBadge;
  summary: string;
}

export interface SizeFitEvaluation {
  size: SizeCode;
  inStock: boolean;
  badge: FitBadge;
  badgeLabel: string;
  fitScore: number;
  shoulderEaseCm: number;
  chestEaseCm: number;
  lengthCm: number;
  /** Normalized [0..1] Y coordinate on the shopper's photo where the garment hem lands. */
  hemLineYNorm: number;
  hemPlacementLabel: string;
  zoneBreakdown: ZoneEaseDetail[];
}

export interface StockPreCheckResult {
  requestedOrRecommendedSize: SizeCode;
  isRecommendedInStock: boolean;
  creditSaved: boolean;
  headline: string;
  closestInStockSize: SizeCode | null;
  closestInStockNote: string | null;
  similarInStockProductIds: string[];
}

export interface FitReport {
  productId: string;
  sizingSource: SizingSource;
  sizingDisclaimer: string;
  fitPreference: FitPreference;
  intendedFit: IntendedFit;
  trueBaseSize: SizeCode;
  recommendedSize: SizeCode;
  adjustmentNote: string;
  modelVsYouText: string;
  stockPreCheck: StockPreCheckResult;
  evaluations: Record<SizeCode, SizeFitEvaluation>;
}

export type TryOnJobStatus =
  | "pending"
  | "success"
  | "failed"
  | "blocked_out_of_stock"
  | "blocked_selfie";

export interface TryOnJobRecord {
  id: string;
  clothsyId?: string;
  status: TryOnJobStatus;
  cached: boolean;
  mockMode: boolean;
  productId: string;
  chosenSize: SizeCode;
  fitPreference: FitPreference;
  colorVariant?: string;
  cacheKey?: string;
  personImageId?: string;
  resultUrl: string | null;
  clothsyResultUrl?: string;
  rawMediaKey?: string;
  aiLabel: {
    notice: string;
    iptcDigitalSourceType: "compositeWithTrainedAlgorithmicMedia";
  };
  message?: string;
  latencyMs?: number;
  createdAt: string;
  updatedAt: string;
}

export type ThreeDMode = "fast" | "hd";

export interface ThreeDJobRecord {
  jobId: string;
  mode: ThreeDMode;
  status: "pending" | "success" | "failed";
  cached: boolean;
  mockMode: boolean;
  glbUrl: string | null;
  glbDataUrl?: string;
  disclosure: string;
  estimatedSeconds: number;
  createdAt: string;
  updatedAt: string;
  message?: string;
}

export interface FriendPoll {
  pollId: string;
  createdAt: string;
  lookA: {
    label: string;
    productId: string;
    size: SizeCode;
    imageUrl: string;
  };
  lookB: {
    label: string;
    productId: string;
    size: SizeCode;
    imageUrl: string;
  };
  votesA: number;
  votesB: number;
  reactions: Array<{
    choice: "A" | "B";
    reactionTag: string;
    createdAt: string;
  }>;
}

export interface QrHandoffSession {
  token: string;
  status: "waiting" | "ready";
  createdAt: string;
  expiresAt: string;
  personImageId?: string;
  imageDataUrl?: string;
  heightCm?: number;
  fitPreference?: FitPreference;
  body?: BodyMeasurementsCm;
}

export interface StoreInsightsSnapshot {
  totalTryOnsCompleted: number;
  averageRenderSeconds: number;
  cacheHitCount: number;
  creditsSavedBreakdown: {
    selfieBlocked: number;
    outOfStockPreCheck: number;
    cacheHits: number;
    totalCreditsSaved: number;
  };
  soldOutDemand: Array<{
    productId: string;
    displayTitle: string;
    size: SizeCode;
    requestCount: number;
  }>;
  sizeShiftAlerts: Array<{
    productId: string;
    displayTitle: string;
    totalChecks: number;
    shiftedUpCount: number;
    shiftedDownCount: number;
    alertText: string | null;
  }>;
}

export type AuthRole = "shopper" | "judge" | "owner";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
  avatarUrl?: string;
  authProvider?: "email" | "google";
  createdAt: string;
}

export interface CompareSelection {
  key: string; // `${productId}::${colorIdx}`
  productId: string;
  colorIdx: number;
}

export interface GuestQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  triedItems: string[];
}

export type OutfitLayerSlot = "bottom" | "top" | "outer";

export interface OutfitLayerSelection {
  slot: OutfitLayerSlot;
  productId: string;
  colorIdx: number;
  size?: SizeCode;
}

export function getOutfitSlotForCategory(category: GarmentCategory): OutfitLayerSlot | null {
  if (category === "jeans" || category === "trousers" || category === "joggers") return "bottom";
  if (category === "tshirt" || category === "shirt" || category === "sweater") return "top";
  if (category === "coat" || category === "jacket" || category === "hoodie") return "outer";
  return null;
}

export interface TryOnHistoryItem {
  id: string;
  productId: string;
  displayTitle: string;
  size: SizeCode;
  resultUrl: string;
  createdAt: string;
}

export interface AuthProfileSync {
  userId: string;
  savedHeightCm?: number;
  savedFitPreference?: FitPreference;
  savedPersonImageId?: string;
  savedBody?: BodyMeasurementsCm;
  history: TryOnHistoryItem[];
  recentSearches?: string[];
  updatedAt: string;
}
