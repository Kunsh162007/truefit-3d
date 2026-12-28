import { NextRequest, NextResponse } from "next/server";
import { buildCustomGarmentVirtualProduct } from "@/data/standardSizeCharts";
import { getProductById, resolveProductColorVariant } from "@/lib/catalog";
import { evaluateProductFit } from "@/lib/fitEngine";
import { recordCreditSaved, recordOutOfStockDemand, recordSizeRecommendationShift } from "@/lib/insights";
import {
  BodyMeasurementsCm,
  CustomGarmentMeasurements,
  FitPreference,
  GarmentCategory,
} from "@/types/truefit";

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as {
      productId?: string;
      colorVariant?: string;
      fitPreference?: FitPreference;
      body?: BodyMeasurementsCm;
      customGarment?: {
        title?: string;
        category: GarmentCategory;
        imageUrl?: string;
        measurementsCm?: CustomGarmentMeasurements;
      };
    };

    if (!payload.body) {
      return NextResponse.json(
        { error: "Shopper body measurements are required.", code: "MISSING_BODY_PROFILE" },
        { status: 400 }
      );
    }

    let product = payload.productId ? getProductById(payload.productId) : null;
    if (product && payload.colorVariant) {
      product = resolveProductColorVariant(product, payload.colorVariant);
    }
    let sizingSource: "store_catalog" | "standard_retail_chart" | "exact_custom_cm" = "store_catalog";

    if (!product && payload.customGarment) {
      const built = buildCustomGarmentVirtualProduct({
        title: payload.customGarment.title,
        category: payload.customGarment.category,
        imageUrl: payload.customGarment.imageUrl ?? "custom-upload",
        customMeasurementsCm: payload.customGarment.measurementsCm,
      });
      product = built.product;
      sizingSource = built.sizingSource;
    }

    if (!product) {
      return NextResponse.json(
        { error: "Provide a valid productId or customGarment details.", code: "PRODUCT_NOT_FOUND" },
        { status: 404 }
      );
    }

    const report = evaluateProductFit({
      body: payload.body,
      product,
      fitPreference: payload.fitPreference ?? "regular",
      sizingSource,
    });

    await recordSizeRecommendationShift(product.id, report.trueBaseSize, report.recommendedSize);
    if (!report.stockPreCheck.isRecommendedInStock) {
      await recordCreditSaved("out_of_stock_precheck");
      await recordOutOfStockDemand(product.id, report.recommendedSize);
    }

    return NextResponse.json({ report });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to score fit", code: "FIT_ERROR" },
      { status: 400 }
    );
  }
}
