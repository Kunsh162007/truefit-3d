import React from "react";
import PehnavaWardrobeClient from "@/components/pehnava/PehnavaWardrobeClient";
import { listProducts } from "@/lib/catalog";

interface WardrobePageProps {
  searchParams: Promise<{ category?: string; q?: string }>;
}

/** Dedicated Pehnava Walk-In Wardrobe tab — same warm Indian boutique palette, all 52 real clothes. */
export default async function PehnavaWardrobePage({ searchParams }: WardrobePageProps) {
  const params = await searchParams;
  const initialProducts = listProducts();
  return (
    <PehnavaWardrobeClient
      initialProducts={initialProducts}
      initialCategory={params.category ?? "all"}
      initialSearch={params.q ?? ""}
    />
  );
}
