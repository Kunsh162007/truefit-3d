import {
  CustomGarmentMeasurements,
  FabricFeel,
  GarmentCategory,
  GarmentSizeSpec,
  IntendedFit,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
} from "@/types/truefit";

interface CategoryTemplate {
  label: string;
  intendedFit: IntendedFit;
  fabricFeel: FabricFeel;
  sizes: Record<SizeCode, GarmentSizeSpec>;
}

/** Standard US/EU retail garment cm tables used ONLY for Judge Sandbox custom .jpg uploads. */
export const STANDARD_RETAIL_SIZE_CHARTS: Record<GarmentCategory, CategoryTemplate> = {
  tshirt: {
    label: "T-Shirt",
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 1, drape: 2, composition: "100% Cotton Jersey" },
    sizes: {
      S: { shoulderCm: 43, chestCm: 98, lengthCm: 67, sleeveCm: 21, inStock: true },
      M: { shoulderCm: 45, chestCm: 104, lengthCm: 70, sleeveCm: 22, inStock: true },
      L: { shoulderCm: 47, chestCm: 110, lengthCm: 72, sleeveCm: 23, inStock: true },
      XL: { shoulderCm: 49, chestCm: 116, lengthCm: 75, sleeveCm: 24, inStock: true },
    },
  },
  shirt: {
    label: "Button Shirt",
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 2, drape: 1, composition: "100% Woven Cotton" },
    sizes: {
      S: { shoulderCm: 44, chestCm: 102, lengthCm: 71, sleeveCm: 61, inStock: true },
      M: { shoulderCm: 46, chestCm: 108, lengthCm: 73, sleeveCm: 63, inStock: true },
      L: { shoulderCm: 48, chestCm: 114, lengthCm: 75, sleeveCm: 64, inStock: true },
      XL: { shoulderCm: 50, chestCm: 120, lengthCm: 77, sleeveCm: 65, inStock: true },
    },
  },
  jacket: {
    label: "Jacket",
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1, composition: "Structured Outerwear Fabric" },
    sizes: {
      S: { shoulderCm: 45, chestCm: 106, lengthCm: 64, sleeveCm: 62, inStock: true },
      M: { shoulderCm: 47, chestCm: 112, lengthCm: 66, sleeveCm: 63, inStock: true },
      L: { shoulderCm: 49, chestCm: 118, lengthCm: 68, sleeveCm: 65, inStock: true },
      XL: { shoulderCm: 51, chestCm: 124, lengthCm: 70, sleeveCm: 66, inStock: true },
    },
  },
  coat: {
    label: "Tailored Coat / Blazer",
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1, composition: "Structured Outerwear Twill" },
    sizes: {
      S: { shoulderCm: 46, chestCm: 112, lengthCm: 92, sleeveCm: 63, inStock: true },
      M: { shoulderCm: 48, chestCm: 118, lengthCm: 94, sleeveCm: 64, inStock: true },
      L: { shoulderCm: 50, chestCm: 124, lengthCm: 97, sleeveCm: 66, inStock: true },
      XL: { shoulderCm: 52, chestCm: 130, lengthCm: 99, sleeveCm: 67, inStock: true },
    },
  },
  jeans: {
    label: "Straight Jeans",
    intendedFit: "regular",
    fabricFeel: { stretch: 1, weight: 3, drape: 1, composition: "100% Cotton Denim" },
    sizes: {
      S: { shoulderCm: 42, chestCm: 96, lengthCm: 102, waistCm: 78, inseamCm: 76, sizeLabel: "30", inStock: true },
      M: { shoulderCm: 44, chestCm: 101, lengthCm: 104, waistCm: 83, inseamCm: 78, sizeLabel: "32", inStock: true },
      L: { shoulderCm: 46, chestCm: 106, lengthCm: 106, waistCm: 88, inseamCm: 80, sizeLabel: "34", inStock: true },
      XL: { shoulderCm: 48, chestCm: 112, lengthCm: 108, waistCm: 94, inseamCm: 81, sizeLabel: "36", inStock: true },
    },
  },
  trousers: {
    label: "Tailored Trousers & Chinos",
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 2, drape: 2, composition: "Cotton Twill / Wool Blend" },
    sizes: {
      S: { shoulderCm: 42, chestCm: 98, lengthCm: 102, waistCm: 78, inseamCm: 77, sizeLabel: "30", inStock: true },
      M: { shoulderCm: 44, chestCm: 103, lengthCm: 104, waistCm: 83, inseamCm: 79, sizeLabel: "32", inStock: true },
      L: { shoulderCm: 46, chestCm: 108, lengthCm: 106, waistCm: 88, inseamCm: 81, sizeLabel: "34", inStock: true },
      XL: { shoulderCm: 48, chestCm: 114, lengthCm: 108, waistCm: 94, inseamCm: 82, sizeLabel: "36", inStock: true },
    },
  },
  joggers: {
    label: "Relaxed Joggers & Trackpants",
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2, composition: "Loopback Cotton Fleece" },
    sizes: {
      S: { shoulderCm: 42, chestCm: 98, lengthCm: 99, waistCm: 76, inseamCm: 74, sizeLabel: "S", inStock: true },
      M: { shoulderCm: 44, chestCm: 103, lengthCm: 101, waistCm: 81, inseamCm: 76, sizeLabel: "M", inStock: true },
      L: { shoulderCm: 46, chestCm: 109, lengthCm: 103, waistCm: 86, inseamCm: 78, sizeLabel: "L", inStock: true },
      XL: { shoulderCm: 48, chestCm: 115, lengthCm: 105, waistCm: 92, inseamCm: 80, sizeLabel: "XL", inStock: true },
    },
  },
  hoodie: {
    label: "Oversized Hoodie",
    intendedFit: "oversized",
    fabricFeel: { stretch: 2, weight: 3, drape: 2, composition: "Heavyweight Cotton Fleece" },
    sizes: {
      S: { shoulderCm: 52, chestCm: 116, lengthCm: 67, sleeveCm: 58, inStock: true },
      M: { shoulderCm: 55, chestCm: 122, lengthCm: 70, sleeveCm: 60, inStock: true },
      L: { shoulderCm: 58, chestCm: 128, lengthCm: 72, sleeveCm: 61, inStock: true },
      XL: { shoulderCm: 61, chestCm: 134, lengthCm: 75, sleeveCm: 63, inStock: true },
    },
  },
  sweater: {
    label: "Knit Sweater",
    intendedFit: "regular",
    fabricFeel: { stretch: 3, weight: 2, drape: 2, composition: "Cotton-Blend Knit" },
    sizes: {
      S: { shoulderCm: 44, chestCm: 102, lengthCm: 65, sleeveCm: 60, inStock: true },
      M: { shoulderCm: 46, chestCm: 108, lengthCm: 67, sleeveCm: 62, inStock: true },
      L: { shoulderCm: 48, chestCm: 114, lengthCm: 70, sleeveCm: 63, inStock: true },
      XL: { shoulderCm: 50, chestCm: 120, lengthCm: 72, sleeveCm: 64, inStock: true },
    },
  },
  dress: {
    label: "Classic Dress",
    intendedFit: "regular",
    fabricFeel: { stretch: 2, weight: 1, drape: 3, composition: "Breathable Woven Blend" },
    sizes: {
      S: { shoulderCm: 38, chestCm: 92, lengthCm: 96, inStock: true },
      M: { shoulderCm: 40, chestCm: 98, lengthCm: 99, inStock: true },
      L: { shoulderCm: 42, chestCm: 104, lengthCm: 102, inStock: true },
      XL: { shoulderCm: 44, chestCm: 112, lengthCm: 105, inStock: true },
    },
  },
};

/**
 * Builds an honest virtual product entry for Judge Sandbox custom .jpg uploads.
 * Never fabricates pixel-derived cm: starts from Standard Retail Sizing, and upgrades
 * cleanly to exact graded cm if the judge/shopper enters Chest + Length from a brand chart.
 */
export function buildCustomGarmentVirtualProduct(params: {
  title?: string;
  category: GarmentCategory;
  imageUrl: string;
  customMeasurementsCm?: CustomGarmentMeasurements;
}): {
  product: ProductItem;
  sizingSource: "standard_retail_chart" | "exact_custom_cm";
} {
  const template = STANDARD_RETAIL_SIZE_CHARTS[params.category];
  const baseSizes: Record<SizeCode, GarmentSizeSpec> = {
    S: { ...template.sizes.S },
    M: { ...template.sizes.M },
    L: { ...template.sizes.L },
    XL: { ...template.sizes.XL },
  };

  let sizingSource: "standard_retail_chart" | "exact_custom_cm" = "standard_retail_chart";

  if (
    params.customMeasurementsCm &&
    Number.isFinite(params.customMeasurementsCm.chestCm) &&
    Number.isFinite(params.customMeasurementsCm.lengthCm) &&
    params.customMeasurementsCm.chestCm > 30 &&
    params.customMeasurementsCm.lengthCm > 30
  ) {
    sizingSource = "exact_custom_cm";
    const refSize = params.customMeasurementsCm.referenceSize ?? "M";
    const refIdx = SIZE_ORDER.indexOf(refSize);
    const normalizedChest =
      params.customMeasurementsCm.chestCm < 72
        ? params.customMeasurementsCm.chestCm * 2
        : params.customMeasurementsCm.chestCm;
    const baseChestDelta = normalizedChest - baseSizes[refSize].chestCm;
    const baseLengthDelta = params.customMeasurementsCm.lengthCm - baseSizes[refSize].lengthCm;
    const baseShoulderDelta = params.customMeasurementsCm.shoulderCm
      ? params.customMeasurementsCm.shoulderCm - baseSizes[refSize].shoulderCm
      : baseChestDelta * 0.3;

    for (let i = 0; i < SIZE_ORDER.length; i += 1) {
      const s = SIZE_ORDER[i];
      if (s === refSize) {
        baseSizes[s] = {
          ...baseSizes[s],
          chestCm: Math.round(normalizedChest),
          lengthCm: Math.round(params.customMeasurementsCm.lengthCm),
          shoulderCm: params.customMeasurementsCm.shoulderCm
            ? Math.round(params.customMeasurementsCm.shoulderCm)
            : Math.round(baseSizes[s].shoulderCm + baseShoulderDelta),
        };
      } else {
        const step = i - refIdx;
        baseSizes[s] = {
          ...baseSizes[s],
          chestCm: Math.round(normalizedChest + step * 6),
          lengthCm: Math.round(params.customMeasurementsCm.lengthCm + step * 2.5),
          shoulderCm: Math.round(baseSizes[refSize].shoulderCm + baseShoulderDelta + step * 2),
        };
      }
    }
  }

  const cleanTitle =
    params.title?.trim().slice(0, 100) || `Custom ${template.label.toLowerCase()} garment`;

  return {
    sizingSource,
    product: {
      id: "custom-judge-sandbox",
      displayTitle: cleanTitle,
      subtitle: `${template.label} • Custom Garment Test`,
      clothsyTitle: cleanTitle,
      category: params.category,
      occasions: ["Casual"],
      price: 0,
      currency: "USD",
      rating: 5,
      reviewCount: 0,
      description:
        sizingSource === "exact_custom_cm"
          ? "Using the custom brand chest & length measurements you entered."
          : `Using US/EU Standard ${template.label} sizing (custom JPGs don’t carry brand size tags).`,
      deliveryNote: "Custom Sandbox Preview",
      imageUrl: params.imageUrl,
      intendedFit: template.intendedFit,
      fabricFeel: template.fabricFeel,
      colors: [{ name: "Original", hex: "#64748b", isSolidRecolorReady: false }],
      modelReference: {
        modelHeightCm: 178,
        modelWears: "M",
        note: "Standard retail garment reference",
      },
      sizes: baseSizes,
    },
  };
}
