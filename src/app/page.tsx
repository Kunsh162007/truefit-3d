import React from "react";
import StorefrontClient from "@/components/StorefrontClient";
import { listProducts } from "@/lib/catalog";

/** Instant 0ms SSR hydration — storefront renders immediately without a client fetch waterfall. */
export default function TrueFitHomePage() {
  const initialProducts = listProducts();
  return <StorefrontClient initialProducts={initialProducts} />;
}
