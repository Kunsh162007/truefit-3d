import sampleCatalog from "@/data/products.sample.json";
import { hybridSearchProducts } from "@/lib/hybridSearch";
import { GarmentCategory, OccasionTag, ProductItem, SizeCode } from "@/types/truefit";

const CATALOG_ITEMS: ProductItem[] = sampleCatalog as ProductItem[];

export interface CatalogFilters {
  category?: GarmentCategory;
  occasion?: OccasionTag;
  search?: string;
}

export function listProducts(filters?: CatalogFilters): ProductItem[] {
  let items = CATALOG_ITEMS.slice();

  if (filters?.category) {
    items = items.filter((item) => item.category === filters.category);
  }
  if (filters?.occasion) {
    items = items.filter((item) => item.occasions.includes(filters.occasion!));
  }
  if (filters?.search) {
    items = hybridSearchProducts(items, filters.search).items;
  }

  return items;
}

export function getProductById(id: string): ProductItem | null {
  return CATALOG_ITEMS.find((item) => item.id === id) ?? null;
}

/**
 * Resolves a unified multi-color product to the specific color's studio photo,
 * gallery angles, source URL, and live per-color stock table when available.
 */
export function resolveProductColorVariant(
  product: ProductItem,
  colorNameOrIdx?: string | number
): ProductItem {
  if (colorNameOrIdx === undefined || colorNameOrIdx === null || product.colors.length === 0) {
    return product;
  }
  const swatch =
    typeof colorNameOrIdx === "number"
      ? product.colors[colorNameOrIdx]
      : product.colors.find(
          (c) => c.name.trim().toLowerCase() === colorNameOrIdx.trim().toLowerCase()
        );
  if (!swatch) return product;

  return {
    ...product,
    imageUrl: swatch.imageUrl ?? product.imageUrl,
    tryOnImageUrl:
      swatch.tryOnImageUrl ?? product.tryOnImageUrl ?? swatch.imageUrl ?? product.imageUrl,
    galleryImages:
      swatch.galleryImages ??
      (swatch.imageUrl ? [swatch.imageUrl] : product.galleryImages),
    sourceUrl: swatch.sourceUrl ?? product.sourceUrl,
    sizes: swatch.sizes ?? product.sizes,
  };
}

/** Finds alternative items in the catalog where the shopper's ideal size IS currently in stock. */
export function findSimilarInStockProducts(
  sourceProduct: ProductItem,
  targetSize: SizeCode,
  limit = 3
): ProductItem[] {
  const sameCategory = CATALOG_ITEMS.filter(
    (item) =>
      item.id !== sourceProduct.id &&
      item.category === sourceProduct.category &&
      item.sizes[targetSize]?.inStock
  );

  if (sameCategory.length >= limit) {
    return sameCategory.slice(0, limit);
  }

  const otherCategories = CATALOG_ITEMS.filter(
    (item) =>
      item.id !== sourceProduct.id &&
      item.category !== sourceProduct.category &&
      item.sizes[targetSize]?.inStock
  );

  return [...sameCategory, ...otherCategories].slice(0, limit);
}
