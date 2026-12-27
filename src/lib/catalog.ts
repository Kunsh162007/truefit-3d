import sampleCatalog from "@/data/products.sample.json";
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
    const q = filters.search.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (item) =>
          item.displayTitle.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      );
    }
  }

  return items;
}

export function getProductById(id: string): ProductItem | null {
  return CATALOG_ITEMS.find((item) => item.id === id) ?? null;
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
