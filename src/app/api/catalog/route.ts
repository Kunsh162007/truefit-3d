import { NextRequest, NextResponse } from "next/server";
import { STANDARD_RETAIL_SIZE_CHARTS } from "@/data/standardSizeCharts";
import { listProducts } from "@/lib/catalog";
import { GarmentCategory, OccasionTag } from "@/types/truefit";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category") as GarmentCategory | null;
  const occasion = searchParams.get("occasion") as OccasionTag | null;
  const search = searchParams.get("search") ?? undefined;

  const products = listProducts({
    category: category || undefined,
    occasion: occasion || undefined,
    search,
  });

  return NextResponse.json(
    {
      count: products.length,
      products,
      standardRetailSizeCharts: STANDARD_RETAIL_SIZE_CHARTS,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=600",
      },
    }
  );
}
