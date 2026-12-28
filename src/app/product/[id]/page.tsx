import type { Metadata } from "next";
import React from "react";
import ProductWindowClient from "@/components/ProductWindowClient";
import { getProductById, listProducts } from "@/lib/catalog";

interface ProductPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ color?: string }>;
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = getProductById(decodeURIComponent(id));
  if (!product) {
    return { title: "Product Not Found | TrueFit 3D" };
  }
  return {
    title: `${product.displayTitle} | TrueFit 3D`,
    description: product.description,
  };
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: ProductPageProps) {
  const { id } = await params;
  const { color } = await searchParams;
  const product = getProductById(decodeURIComponent(id));

  if (!product) {
    return (
      <main className="tf-product-window-shell">
        <div
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 20,
            padding: "48px 24px",
            textAlign: "center",
            boxShadow: "0 12px 32px var(--shadow-soft)",
          }}
        >
          <h1 className="font-display" style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--ink)" }}>
            Product Not Found
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "0.9rem", marginTop: 8, marginBottom: 20 }}>
            This item may have been moved or is no longer listed.
          </p>
          <a
            href="/"
            className="tf-primary-indigo-btn"
            style={{ width: "auto", display: "inline-flex", textDecoration: "none" }}
          >
            ← Browse All Products
          </a>
        </div>
      </main>
    );
  }

  const parsedColor = Number.parseInt(color ?? "0", 10);
  const initialColorIdx =
    Number.isFinite(parsedColor) && parsedColor >= 0 && parsedColor < product.colors.length
      ? parsedColor
      : 0;
  const allProducts = listProducts();

  return (
    <ProductWindowClient
      product={product}
      allProducts={allProducts}
      initialColorIdx={initialColorIdx}
    />
  );
}
