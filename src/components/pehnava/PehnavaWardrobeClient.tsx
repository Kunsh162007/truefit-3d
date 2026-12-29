"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Heart,
  Layers,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import AuthModal from "@/components/AuthModal";
import CartDrawer, { CartEntry } from "@/components/CartDrawer";
import CompareModal from "@/components/CompareModal";
import FittingRoomDrawer, { CustomSandboxSpec } from "@/components/FittingRoomDrawer";
import InlineCompareSection from "@/components/InlineCompareSection";
import JudgeSandboxModal from "@/components/JudgeSandboxModal";
import Navbar from "@/components/Navbar";
import OutfitBuilderModal from "@/components/OutfitBuilderModal";
import StoreOwnerModal from "@/components/StoreOwnerModal";
import WardrobeHangerItem from "@/components/pehnava/WardrobeHangerItem";
import { clearClientTryOnCache } from "@/lib/clientTryOnCache";
import { evaluateProductFit } from "@/lib/fitEngine";
import { clearSavedFitPass, loadSavedFitPass, SavedFitPass } from "@/lib/fitPassStorage";
import { hybridSearchProducts } from "@/lib/hybridSearch";
import {
  loadStoredCart,
  loadStoredCompare,
  loadStoredOutfitSlots,
  loadStoredTheme,
  loadStoredWishlist,
  purgeStaleShopStorage,
  saveStoredCart,
  saveStoredCompare,
  saveStoredOutfitSlots,
  saveStoredTheme,
  saveStoredWishlist,
  subscribeShopState,
} from "@/lib/shopStateStorage";
import {
  AuthProfileSync,
  AuthUser,
  CompareSelection,
  GuestQuotaStatus,
  OutfitLayerSelection,
  OutfitLayerSlot,
  ProductItem,
  SIZE_ORDER,
  SizeCode,
  getOutfitSlotForCategory,
} from "@/types/truefit";

interface PehnavaWardrobeClientProps {
  initialProducts: ProductItem[];
  initialCategory?: string;
  initialSearch?: string;
}

type SortMode = "featured" | "price_asc" | "price_desc" | "bestsellers" | "newest";

interface WardrobePortionDef {
  id: string;
  label: string;
  subtitle: string;
  rodNote: string;
  subTabs?: Array<{ id: string; label: string }>;
  match: (p: ProductItem) => boolean;
}

/** 6 architectural wooden wardrobe portions covering 100% of the 52-piece catalog. */
const WARDROBE_PORTIONS: WardrobePortionDef[] = [
  {
    id: "coat",
    label: "Blazers & Tailored Coats",
    subtitle: "Evening coats, double-breasted blazers & Macs",
    rodNote: "Structured Tailoring",
    match: (p) => p.category === "coat",
  },
  {
    id: "jacket",
    label: "Jackets & Chore Layers",
    subtitle: "Waxed cotton, canvas workwear & puffers",
    rodNote: "Casual Outerwear",
    match: (p) => p.category === "jacket",
  },
  {
    id: "tops_shirts",
    label: "Shirts, Tees & Polos",
    subtitle: "Organic cotton tees, knit polos & corduroy shirts",
    rodNote: "Everyday Uppers",
    subTabs: [
      { id: "tops_shirts", label: "All Tops & Shirts" },
      { id: "tshirt", label: "T-Shirts & Polos" },
      { id: "shirt", label: "Shirts" },
    ],
    match: (p) => p.category === "tshirt" || p.category === "shirt",
  },
  {
    id: "knit_hoodies",
    label: "Hoodies & Fine Knitwear",
    subtitle: "Heavyweight zip hoodies & wool-cashmere knits",
    rodNote: "Cozy Knit Rack",
    subTabs: [
      { id: "knit_hoodies", label: "All Knits & Hoodies" },
      { id: "hoodie", label: "Hoodies" },
      { id: "sweater", label: "Sweaters" },
    ],
    match: (p) => p.category === "hoodie" || p.category === "sweater",
  },
  {
    id: "dress",
    label: "Evening & Party Dresses",
    subtitle: "Velvet, satin & occasion silhouettes",
    rodNote: "Evening Dress Rail",
    match: (p) => p.category === "dress",
  },
  {
    id: "bottoms",
    label: "Jeans, Trousers & Joggers",
    subtitle: "Selvedge denim, tailored chinos & terry joggers",
    rodNote: "Clamp-Hung Bottoms",
    subTabs: [
      { id: "bottoms", label: "All Bottoms" },
      { id: "jeans", label: "Jeans" },
      { id: "trousers", label: "Trousers" },
      { id: "joggers", label: "Joggers" },
    ],
    match: (p) => p.category === "jeans" || p.category === "trousers" || p.category === "joggers",
  },
];

const CATEGORY_TITLE_MAP: Record<string, string> = {
  all: "Full Pehnava Wardrobe",
  coat: "Blazers & Tailored Coats",
  jacket: "Jackets & Chore Layers",
  outerwear: "Coats, Blazers & Jackets",
  tops_shirts: "Shirts, Tees & Polos",
  tshirt: "T-Shirts & Polos",
  shirt: "Shirts & Overshirts",
  knit_hoodies: "Hoodies & Fine Knitwear",
  cozy_dresses: "Hoodies, Knits & Party Dresses",
  hoodie: "Hoodies & Sweats",
  sweater: "Sweaters & Knits",
  dress: "Evening & Party Dresses",
  bottoms: "Jeans, Trousers & Joggers",
  jeans: "Denim & Jeans",
  trousers: "Trousers & Chinos",
  joggers: "Joggers & Trackpants",
  party: "Evening & Party Edit",
  bestsellers: "Best Sellers",
  new_arrivals: "New Arrivals",
  wishlist: "Your Saved Wishlist",
};

function findParentPortionId(categoryId: string): string | null {
  if (categoryId === "tshirt" || categoryId === "shirt" || categoryId === "tops_shirts") {
    return "tops_shirts";
  }
  if (categoryId === "hoodie" || categoryId === "sweater" || categoryId === "knit_hoodies") {
    return "knit_hoodies";
  }
  if (
    categoryId === "jeans" ||
    categoryId === "trousers" ||
    categoryId === "joggers" ||
    categoryId === "bottoms"
  ) {
    return "bottoms";
  }
  if (categoryId === "coat" || categoryId === "jacket" || categoryId === "dress") {
    return categoryId;
  }
  return null;
}

export default function PehnavaWardrobeClient({
  initialProducts,
  initialCategory = "all",
  initialSearch = "",
}: PehnavaWardrobeClientProps) {
  const normalizedInitialCat = initialCategory || "all";
  const startsInPortion =
    normalizedInitialCat !== "all" || Boolean(initialSearch.trim());

  const [products] = useState<ProductItem[]>(initialProducts);
  const [activeCategory, setActiveCategory] = useState<string>(normalizedInitialCat);
  const [viewMode, setViewMode] = useState<"overview" | "portion">(
    startsInPortion ? "portion" : "overview"
  );
  const [spotlightProductId, setSpotlightProductId] = useState<string | null>(null);

  const [sortMode, setSortMode] = useState<SortMode>("featured");
  const [sizeFilter, setSizeFilter] = useState<SizeCode | "ALL">("ALL");
  const [colorFilter, setColorFilter] = useState<string>("ALL");

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [appliedSearch, setAppliedSearch] = useState(initialSearch);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedSize] = useState<SizeCode>("M");
  const [selectedColorIdx, setSelectedColorIdx] = useState<number>(0);

  const [mockMode, setMockMode] = useState(false);
  const [fitPass, setFitPass] = useState<SavedFitPass | null>(null);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authProfile, setAuthProfile] = useState<AuthProfileSync | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | null>(null);
  const [googleClientIdConfigured, setGoogleClientIdConfigured] = useState(false);
  const [guestQuota, setGuestQuota] = useState<GuestQuotaStatus>({
    used: 0,
    limit: 3,
    remaining: 3,
    triedItems: [],
  });

  const [fittingRoomOpen, setFittingRoomOpen] = useState(false);
  const [customSandbox, setCustomSandbox] = useState<CustomSandboxSpec | null>(null);
  const [judgeModalOpen, setJudgeModalOpen] = useState(false);
  const [outfitSlots, setOutfitSlots] = useState<
    Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>
  >({});
  const [outfitModalOpen, setOutfitModalOpen] = useState(false);
  const [compareItems, setCompareItems] = useState<CompareSelection[]>([]);
  const [compareExpanded, setCompareExpanded] = useState(false);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [storageReady, setStorageReady] = useState(false);

  const wardrobeTopRef = useRef<HTMLElement>(null);
  const railRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    purgeStaleShopStorage();
    setFitPass(loadSavedFitPass());
    setCartItems(loadStoredCart());
    setWishlistIds(loadStoredWishlist());
    setCompareItems(loadStoredCompare());
    setOutfitSlots(loadStoredOutfitSlots());

    const storedTheme = loadStoredTheme();
    if (storedTheme) {
      setTheme(storedTheme);
      document.documentElement.dataset.theme = storedTheme;
    }

    setStorageReady(true);

    const unsubscribe = subscribeShopState(() => {
      setFitPass(loadSavedFitPass());
      setCartItems(loadStoredCart());
      setWishlistIds(loadStoredWishlist());
      setCompareItems(loadStoredCompare());
      setOutfitSlots(loadStoredOutfitSlots());
      const syncedTheme = loadStoredTheme();
      if (syncedTheme) {
        setTheme(syncedTheme);
        document.documentElement.dataset.theme = syncedTheme;
      }
    });

    fetch("/api/health")
      .then((r) => r.json())
      .then((data: { mockMode?: boolean }) => {
        if (typeof data.mockMode === "boolean") setMockMode(data.mockMode);
      })
      .catch(() => {});

    fetch("/api/auth/me")
      .then((r) => r.json())
      .then(
        (data: {
          authenticated?: boolean;
          user?: AuthUser | null;
          profile?: AuthProfileSync | null;
          guestQuota?: GuestQuotaStatus;
          googleClientIdConfigured?: boolean;
        }) => {
          if (data.authenticated && data.user) {
            setAuthUser(data.user);
            setAuthProfile(data.profile ?? null);
          }
          if (data.guestQuota) setGuestQuota(data.guestQuota);
          if (typeof data.googleClientIdConfigured === "boolean") {
            setGoogleClientIdConfigured(data.googleClientIdConfigured);
          }
        }
      )
      .catch(() => {});

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authUser) {
      setRecentSearches([]);
      return;
    }
    try {
      const localKey = `truefit_recent_searches:${authUser.id}`;
      const localRaw = window.localStorage.getItem(localKey);
      const localList = localRaw ? (JSON.parse(localRaw) as string[]) : [];
      const cloudList = Array.isArray(authProfile?.recentSearches)
        ? authProfile.recentSearches
        : [];
      const seen = new Set<string>();
      const merged: string[] = [];
      for (const q of [...cloudList, ...(Array.isArray(localList) ? localList : [])]) {
        const clean = typeof q === "string" ? q.trim() : "";
        if (!clean || seen.has(clean.toLowerCase())) continue;
        seen.add(clean.toLowerCase());
        merged.push(clean);
        if (merged.length >= 12) break;
      }
      setRecentSearches(merged);
    } catch {
      setRecentSearches(
        Array.isArray(authProfile?.recentSearches) ? authProfile.recentSearches : []
      );
    }
  }, [authUser, authProfile?.recentSearches]);

  useEffect(() => {
    if (!storageReady) return;
    saveStoredCart(cartItems);
  }, [cartItems, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    saveStoredCompare(compareItems);
  }, [compareItems, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    saveStoredOutfitSlots(outfitSlots);
  }, [outfitSlots, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    saveStoredWishlist(wishlistIds);
  }, [wishlistIds, storageReady]);

  function recordSignedInSearch(rawQuery: string) {
    const clean = rawQuery.trim().slice(0, 80);
    if (!clean || !authUser) return;
    setRecentSearches((prev) => {
      const lower = clean.toLowerCase();
      const next = [clean, ...prev.filter((q) => q.toLowerCase() !== lower)].slice(0, 12);
      try {
        window.localStorage.setItem(
          `truefit_recent_searches:${authUser.id}`,
          JSON.stringify(next)
        );
      } catch {
        // Ignore
      }
      return next;
    });
    void fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appendSearch: clean }),
    })
      .then((r) => r.json())
      .then((d: { profile?: AuthProfileSync }) => {
        if (d.profile) setAuthProfile(d.profile);
      })
      .catch(() => {});
  }

  function clearSignedInSearches() {
    setRecentSearches([]);
    if (!authUser) return;
    try {
      window.localStorage.removeItem(`truefit_recent_searches:${authUser.id}`);
    } catch {
      // Ignore
    }
    void fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearSearches: true }),
    })
      .then((r) => r.json())
      .then((d: { profile?: AuthProfileSync }) => {
        if (d.profile) setAuthProfile(d.profile);
      })
      .catch(() => {});
  }

  function handleToggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    saveStoredTheme(next);
  }

  function handleToggleWishlist(productId: string) {
    setWishlistIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }

  function handleQuickAddToCart(product: ProductItem, size: SizeCode, colorIdx = 0) {
    const sw = product.colors[colorIdx] ?? product.colors[0];
    setCartItems((prev) => [
      ...prev,
      {
        key: `${product.id}-${size}-${Date.now()}`,
        productId: product.id,
        title: product.displayTitle,
        price: product.price,
        currency: product.currency,
        size,
        fitLabel: product.intendedFit === "oversized" ? "Relaxed Fit" : "Standard Fit",
        colorName: sw?.name ?? "Default",
        imageUrl: sw?.imageUrl ?? product.imageUrl,
      },
    ]);
    setCartOpen(true);
  }

  function requireSignInForCompare(): boolean {
    if (authUser) return true;
    setAuthReason(
      "Sign in with your Google Gmail account to compare outfits or different colors of the same product."
    );
    setAuthModalOpen(true);
    return false;
  }

  function canStartTryOnForItem(itemKey: string): boolean {
    if (authUser) return true;
    if (guestQuota.triedItems.includes(itemKey) || guestQuota.remaining > 0) return true;
    setAuthReason(
      `Free guest try-on covers ${guestQuota.limit} outfits. Sign in with Google Gmail to keep trying on more clothes!`
    );
    setAuthModalOpen(true);
    return false;
  }

  function openPortion(categoryId: string, spotlightId?: string | null) {
    setActiveCategory(categoryId);
    setViewMode("portion");
    setSortMode("featured");
    setSizeFilter("ALL");
    setColorFilter("ALL");
    setSpotlightProductId(spotlightId ?? null);

    setTimeout(() => {
      if (spotlightId) {
        document
          .getElementById(`wardrobe-item-${spotlightId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        wardrobeTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
  }

  function returnToOverview() {
    setActiveCategory("all");
    setAppliedSearch("");
    setSearchInput("");
    setSortMode("featured");
    setSizeFilter("ALL");
    setColorFilter("ALL");
    setSpotlightProductId(null);
    setViewMode("overview");
    wardrobeTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function scrollOverviewRail(portionId: string, direction: -1 | 1) {
    const el = railRefs.current[portionId];
    if (!el) return;
    el.scrollBy({ left: direction * 280, behavior: "smooth" });
  }

  const categoryProducts = useMemo(
    () =>
      products.filter((p) => {
        if (activeCategory === "all") return true;
        if (activeCategory === "party") return p.occasions.includes("Party");
        if (activeCategory === "bestsellers") {
          return p.occasions.includes("Party") || p.colors.length >= 3;
        }
        if (activeCategory === "new_arrivals") return p.occasions.includes("Weekend");
        if (activeCategory === "wishlist") return wishlistIds.includes(p.id);
        if (activeCategory === "tops_shirts") return p.category === "tshirt" || p.category === "shirt";
        if (activeCategory === "knit_hoodies") {
          return p.category === "hoodie" || p.category === "sweater";
        }
        if (activeCategory === "bottoms") {
          return p.category === "jeans" || p.category === "trousers" || p.category === "joggers";
        }
        if (activeCategory === "outerwear") return p.category === "coat" || p.category === "jacket";
        if (activeCategory === "cozy_dresses") {
          return p.category === "hoodie" || p.category === "sweater" || p.category === "dress";
        }
        return p.category === activeCategory;
      }),
    [products, activeCategory, wishlistIds]
  );

  const searchResult = useMemo(
    () => hybridSearchProducts(categoryProducts, appliedSearch),
    [categoryProducts, appliedSearch]
  );

  const availableColors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of searchResult.items) {
      for (const c of p.colors) {
        const token = c.name.trim().split(/\s+/).slice(-1)[0];
        if (token) counts.set(token, (counts.get(token) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [searchResult.items]);

  const filteredProducts = useMemo(() => {
    let list = searchResult.items.slice();
    if (sizeFilter !== "ALL") {
      list = list.filter((p) => p.sizes[sizeFilter]?.inStock);
    }
    if (colorFilter !== "ALL") {
      const needle = colorFilter.toLowerCase();
      list = list.filter((p) => p.colors.some((c) => c.name.toLowerCase().includes(needle)));
    }
    if (sortMode === "price_asc") {
      list.sort((a, b) => a.price - b.price);
    } else if (sortMode === "price_desc") {
      list.sort((a, b) => b.price - a.price);
    } else if (sortMode === "bestsellers") {
      list.sort(
        (a, b) =>
          (b.occasions.includes("Party") ? 1 : 0) - (a.occasions.includes("Party") ? 1 : 0) ||
          b.colors.length - a.colors.length
      );
    } else if (sortMode === "newest") {
      list.reverse();
    }
    return list;
  }, [searchResult.items, sizeFilter, colorFilter, sortMode]);

  const activePortion = useMemo(() => {
    const parentId = findParentPortionId(activeCategory);
    return parentId ? WARDROBE_PORTIONS.find((p) => p.id === parentId) ?? null : null;
  }, [activeCategory]);

  const fitMap = useMemo(() => {
    const map = new Map<string, { size: SizeCode; score: number; badgeLabel: string }>();
    if (!fitPass?.body) return map;
    for (const prod of products) {
      const rep = evaluateProductFit({
        body: fitPass.body,
        product: prod,
        fitPreference: fitPass.fitPreference,
      });
      const recEval = rep.evaluations[rep.recommendedSize];
      map.set(prod.id, {
        size: rep.recommendedSize,
        score: recEval.fitScore,
        badgeLabel: recEval.badgeLabel,
      });
    }
    return map;
  }, [products, fitPass]);

  const activeProduct =
    selectedProductId !== null ? products.find((p) => p.id === selectedProductId) ?? null : null;
  const drawerProduct = activeProduct ?? products[0] ?? null;
  const compareKeys = compareItems.map((c) => c.key);
  const selectedLayeredSlots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>> = {};
  for (const sel of compareItems) {
    const p = products.find((item) => item.id === sel.productId);
    const slot = p ? getOutfitSlotForCategory(p.category) : null;
    if (p && slot) {
      selectedLayeredSlots[slot] = { slot, productId: p.id, colorIdx: sel.colorIdx };
    }
  }
  const layeredPieceCount = Object.keys(selectedLayeredSlots).length;

  function handleOpenOutfitBuilder(
    seed?: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>,
    replaceAll = false
  ) {
    if (replaceAll && seed) setOutfitSlots(seed);
    else if (seed) setOutfitSlots((prev) => ({ ...prev, ...seed }));
    setOutfitModalOpen(true);
  }

  function handleToggleCompare(productId: string, colorIdx = 0) {
    const key = `${productId}::${colorIdx}`;
    setCompareItems((prev) => {
      if (prev.some((x) => x.key === key)) {
        const next = prev.filter((x) => x.key !== key);
        if (next.length < 2) setCompareExpanded(false);
        return next;
      }
      const nextItem: CompareSelection = { key, productId, colorIdx };
      if (prev.length < 4) return [...prev, nextItem];
      return [...prev.slice(1), nextItem];
    });
  }

  function handleSyncFitPassToCloud(nextPass: SavedFitPass) {
    setFitPass(nextPass);
    if (authUser) {
      void fetch("/api/auth/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          savedHeightCm: nextPass.heightCm,
          savedFitPreference: nextPass.fitPreference,
          savedPersonImageId: nextPass.personImageId,
          savedBody: nextPass.body,
        }),
      })
        .then((r) => r.json())
        .then((d: { profile?: AuthProfileSync }) => {
          if (d.profile) setAuthProfile(d.profile);
        })
        .catch(() => {});
    }
  }

  function handleSyncTryOnToCloud(entry: {
    id: string;
    productId: string;
    displayTitle: string;
    size: SizeCode;
    resultUrl: string;
    createdAt: string;
  }) {
    if (!authUser) return;
    void fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appendHistory: entry }),
    })
      .then((r) => r.json())
      .then((d: { profile?: AuthProfileSync }) => {
        if (d.profile) setAuthProfile(d.profile);
      })
      .catch(() => {});
  }

  const resolvedTitle = CATEGORY_TITLE_MAP[activeCategory] ?? "Wardrobe Collection";

  return (
    <div style={{ paddingBottom: compareItems.length > 0 ? 88 : 36 }}>
      <Navbar
        searchQuery={searchInput}
        onSearchQueryChange={(val) => {
          setSearchInput(val);
          if (!val.trim()) setAppliedSearch("");
        }}
        onSubmitSearch={(e) => {
          e.preventDefault();
          const trimmed = searchInput.trim();
          setAppliedSearch(trimmed);
          if (trimmed) {
            setViewMode("portion");
            setSpotlightProductId(null);
            recordSignedInSearch(trimmed);
          }
        }}
        onClearSearch={() => {
          setSearchInput("");
          setAppliedSearch("");
        }}
        recentSearches={recentSearches}
        onSelectRecentSearch={(q) => {
          setSearchInput(q);
          setAppliedSearch(q);
          setViewMode("portion");
          setSpotlightProductId(null);
          recordSignedInSearch(q);
        }}
        onClearRecentSearches={clearSignedInSearches}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        cartCount={cartItems.length}
        authUser={authUser}
        onOpenAuth={() => {
          setAuthReason(null);
          setAuthModalOpen(true);
        }}
        onOpenCart={() => setCartOpen(true)}
      />

      {/* ==================== ARCHITECTURAL PEHNAVA HANGER WARDROBE ==================== */}
      <section
        ref={wardrobeTopRef}
        className="pn-wardrobe-showcase"
        aria-label="Pehnava walk-in wardrobe"
      >
        {/* Top Boutique Header Bar */}
        <div className="pn-wardrobe-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <a href="/" className="pn-wardrobe-back">
              <ArrowLeft size={14} /> Market Street
            </a>

            {viewMode === "portion" && (
              <button
                type="button"
                className="pn-wardrobe-back active"
                onClick={returnToOverview}
              >
                <ArrowLeft size={14} /> Full Wardrobe (All 6 Portions)
              </button>
            )}

            <div>
              <h1 className="pn-wardrobe-title">
                {viewMode === "overview" ? "Pehnava Walk-In Wardrobe" : resolvedTitle}
              </h1>
              <p className="pn-wardrobe-sub">
                {viewMode === "overview"
                  ? `All ${products.length} curated pieces hanging by section — click any wardrobe portion to zoom into its rail, or hover a cloth to try it on.`
                  : `${filteredProducts.length} garment${filteredProducts.length === 1 ? "" : "s"} hanging on the rail — click a cloth to Try On, switch colour dots on the hanger, or long-press to Compare.`}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {fitPass && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: "var(--emerald-soft)",
                  border: "1px solid var(--emerald-border)",
                  color: "var(--emerald-ink)",
                  borderRadius: 999,
                  padding: "4px 10px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setCustomSandbox(null);
                    setFittingRoomOpen(true);
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "inherit",
                    fontSize: "inherit",
                    fontWeight: "inherit",
                    padding: 0,
                  }}
                >
                  Photo Ready • {fitPass.heightCm} cm
                </button>
                <button
                  type="button"
                  title="Forget saved photo"
                  aria-label="Forget saved photo"
                  onClick={() => {
                    clearSavedFitPass();
                    clearClientTryOnCache();
                    setFitPass(null);
                  }}
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "inherit",
                    display: "inline-flex",
                    alignItems: "center",
                    padding: 0,
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            )}
            <button
              type="button"
              className="tf-action-chip"
              onClick={() => handleOpenOutfitBuilder()}
            >
              <Sparkles size={13} /> Style Complete Look
            </button>
            <button
              type="button"
              className="tf-action-chip"
              onClick={() => {
                if (!canStartTryOnForItem("custom:outfit")) return;
                setJudgeModalOpen(true);
              }}
            >
              <Upload size={13} /> Try Custom Outfit
            </button>
            <button
              type="button"
              className={`tf-action-chip ${activeCategory === "wishlist" ? "amber" : ""}`}
              onClick={() => openPortion("wishlist")}
            >
              <Heart size={13} fill={wishlistIds.length > 0 ? "#b85a3a" : "none"} />
              Wishlist ({wishlistIds.length})
            </button>
          </div>
        </div>

        {/* Active Search Pill Strip */}
        {appliedSearch && (
          <div className="pn-wardrobe-search-strip">
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.84rem" }}>
              <Sparkles size={15} />
              <span>
                Showing <strong>{filteredProducts.length}</strong> hanger result
                {filteredProducts.length === 1 ? "" : "s"} for <strong>“{appliedSearch}”</strong>
              </span>
            </div>
            <button
              type="button"
              className="tf-action-chip"
              onClick={() => {
                setSearchInput("");
                setAppliedSearch("");
              }}
            >
              <X size={13} /> Clear Search
            </button>
          </div>
        )}

        {/* Inline Side-by-Side Compare (when expanded) */}
        {compareExpanded && compareItems.length >= 2 && (
          <div id="inline-compare-section" style={{ marginBottom: 18 }}>
            <InlineCompareSection
              products={products}
              compareItems={compareItems}
              fitPass={fitPass}
              onRemoveCompareKey={(k) =>
                setCompareItems((prev) => prev.filter((item) => item.key !== k))
              }
              onAddCompareSelection={(sel) =>
                setCompareItems((prev) =>
                  prev.some((x) => x.key === sel.key)
                    ? prev
                    : prev.length < 4
                    ? [...prev, sel]
                    : [...prev.slice(1), sel]
                )
              }
              onReplaceCompareSelection={(idx, nextSel) =>
                setCompareItems((prev) => prev.map((x, i) => (i === idx ? nextSel : x)))
              }
              onClearCompare={() => {
                setCompareItems([]);
                setCompareExpanded(false);
              }}
              onCloseCompare={() => setCompareExpanded(false)}
              onOpenFittingRoom={(prod, cIdx = 0) => {
                if (!canStartTryOnForItem(prod.id)) return;
                setCustomSandbox(null);
                setSelectedProductId(prod.id);
                setSelectedColorIdx(cIdx);
                setFittingRoomOpen(true);
              }}
              onRequireAuth={() => {
                requireSignInForCompare();
              }}
              onRequirePhoto={() => {
                setCustomSandbox(null);
                setFittingRoomOpen(true);
              }}
            />
          </div>
        )}

        {/* ==================== MODE 1: FULL 6-PORTION WOODEN WARDROBE OVERVIEW ==================== */}
        {viewMode === "overview" ? (
          <div className="pn-closet-overview-cabinet">
            <div className="pn-wardrobe-crown">
              <span>— Pehnava Atelier Wardrobe • Select a Portion to Step Inside —</span>
            </div>

            <div className="pn-closet-overview-grid">
              {WARDROBE_PORTIONS.map((portion) => {
                const sectionItems = products.filter(portion.match);
                return (
                  <div key={portion.id} className="pn-overview-portion">
                    {/* Clickable Wooden Valance Header -> Zooms into this portion */}
                    <button
                      type="button"
                      className="pn-overview-portion-head"
                      onClick={() => openPortion(portion.id)}
                    >
                      <div className="pn-overview-portion-titles">
                        <strong>
                          {portion.label} ({sectionItems.length})
                        </strong>
                        <span>{portion.subtitle}</span>
                      </div>
                      <span className="pn-open-portion-pill">
                        Open Portion <ArrowRight size={13} />
                      </span>
                    </button>

                    {/* Backlit Ivory-Linen Alcove with Continuous Brushed-Brass Rod */}
                    <div className="pn-bay-alcove">
                      <div className="pn-brass-rod continuous" aria-hidden="true" />

                      <button
                        type="button"
                        className="pn-rail-scroll-btn left"
                        aria-label={`Scroll ${portion.label} left`}
                        onClick={() => scrollOverviewRail(portion.id, -1)}
                      >
                        <ChevronLeft size={15} />
                      </button>

                      <div
                        className="pn-hanger-scroll-track"
                        ref={(el) => {
                          railRefs.current[portion.id] = el;
                        }}
                      >
                        {sectionItems.map((item) => (
                          <WardrobeHangerItem
                            key={item.id}
                            product={item}
                            variant="compact"
                            compareKeys={compareKeys}
                            wishlistIds={wishlistIds}
                            onToggleWishlist={handleToggleWishlist}
                            onQuickAddToCart={handleQuickAddToCart}
                            onOpenFittingRoom={(prod, cIdx) => {
                              if (!canStartTryOnForItem(prod.id)) return;
                              setCustomSandbox(null);
                              setSelectedProductId(prod.id);
                              setSelectedColorIdx(cIdx);
                              setFittingRoomOpen(true);
                            }}
                            onToggleCompare={handleToggleCompare}
                            onCompactClick={(clickedProd) => openPortion(portion.id, clickedProd.id)}
                          />
                        ))}
                      </div>

                      <button
                        type="button"
                        className="pn-rail-scroll-btn right"
                        aria-label={`Scroll ${portion.label} right`}
                        onClick={() => scrollOverviewRail(portion.id, 1)}
                      >
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* ==================== MODE 2: ZOOMED-IN PORTION WITH EVERY CLOTH ON FULL HANGER ==================== */
          <div className="pn-portion-stage">
            {/* Warm Walnut Architectural Valance: Quick Portion Switcher + Filters */}
            <div className="pn-portion-valance">
              <div className="pn-portion-tabs" role="tablist" aria-label="Wardrobe portions">
                <button
                  type="button"
                  className="pn-portion-tab"
                  onClick={returnToOverview}
                >
                  All Portions
                </button>
                <button
                  type="button"
                  className={`pn-portion-tab ${activeCategory === "all" ? "active" : ""}`}
                  onClick={() => openPortion("all")}
                >
                  All ({products.length})
                </button>
                {WARDROBE_PORTIONS.map((p) => {
                  const count = products.filter(p.match).length;
                  const isActive = activePortion?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`pn-portion-tab ${isActive ? "active" : ""}`}
                      onClick={() => openPortion(p.id)}
                    >
                      {p.label.split("&")[0].trim()} ({count})
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`pn-portion-tab ${activeCategory === "bestsellers" ? "active" : ""}`}
                  onClick={() => openPortion("bestsellers")}
                >
                  Best Sellers
                </button>
                <button
                  type="button"
                  className={`pn-portion-tab ${activeCategory === "party" ? "active" : ""}`}
                  onClick={() => openPortion("party")}
                >
                  Party Edit
                </button>
              </div>

              {/* Sub-Rack Tabs + Sort / Size / Colour Controls */}
              <div className="pn-portion-controls-row">
                {activePortion?.subTabs && (
                  <div className="pn-subtabs">
                    {activePortion.subTabs.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        className={`pn-subtab-btn ${activeCategory === sub.id ? "active" : ""}`}
                        onClick={() => openPortion(sub.id)}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="pn-portion-filters">
                  <label className="pn-valance-select-wrap">
                    <span>Sort:</span>
                    <select
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as SortMode)}
                    >
                      <option value="featured">Featured</option>
                      <option value="price_asc">Price: Low → High</option>
                      <option value="price_desc">Price: High → Low</option>
                      <option value="bestsellers">Best Sellers</option>
                      <option value="newest">Newest Arrivals</option>
                    </select>
                  </label>

                  <label className="pn-valance-select-wrap">
                    <span>Size:</span>
                    <select
                      value={sizeFilter}
                      onChange={(e) => setSizeFilter(e.target.value as SizeCode | "ALL")}
                    >
                      <option value="ALL">All Sizes</option>
                      {SIZE_ORDER.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} (In Stock)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="pn-valance-select-wrap">
                    <span>Colour:</span>
                    <select
                      value={colorFilter}
                      onChange={(e) => setColorFilter(e.target.value)}
                    >
                      <option value="ALL">All Colours</option>
                      {availableColors.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  {(sortMode !== "featured" || sizeFilter !== "ALL" || colorFilter !== "ALL") && (
                    <button
                      type="button"
                      className="pn-valance-reset-btn"
                      onClick={() => {
                        setSortMode("featured");
                        setSizeFilter("ALL");
                        setColorFilter("ALL");
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Warm Ivory Backlit Closet Wall with Continuous Wall-to-Wall Hanging Brass Rails */}
            <div className="pn-portion-alcove">
              {filteredProducts.length > 0 ? (
                <div className="pn-portion-rail-grid">
                  {filteredProducts.map((product) => (
                    <WardrobeHangerItem
                      key={product.id}
                      product={product}
                      variant="full"
                      spotlighted={spotlightProductId === product.id}
                      recommendedFit={fitMap.get(product.id) ?? null}
                      compareKeys={compareKeys}
                      wishlistIds={wishlistIds}
                      onToggleWishlist={handleToggleWishlist}
                      onQuickAddToCart={handleQuickAddToCart}
                      onOpenFittingRoom={(prod, cIdx) => {
                        if (!canStartTryOnForItem(prod.id)) return;
                        setCustomSandbox(null);
                        setSelectedProductId(prod.id);
                        setSelectedColorIdx(cIdx);
                        setFittingRoomOpen(true);
                      }}
                      onToggleCompare={handleToggleCompare}
                    />
                  ))}
                </div>
              ) : (
                <div className="pn-portion-empty">
                  <p>
                    No hanging pieces matched {appliedSearch ? `“${appliedSearch}”` : "those filters"} in this portion.
                  </p>
                  <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
                    <button
                      type="button"
                      className="tf-action-chip"
                      onClick={() => {
                        setSizeFilter("ALL");
                        setColorFilter("ALL");
                        setSortMode("featured");
                        setAppliedSearch("");
                        setSearchInput("");
                      }}
                    >
                      Clear Filters
                    </button>
                    <button type="button" className="tf-action-chip" onClick={returnToOverview}>
                      Back to Full Wardrobe
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Floating Multi-Select Compare & Layer Tray */}
      {compareItems.length > 0 && !fittingRoomOpen && (
        <div
          role="region"
          aria-label="Selected outfits for comparison"
          className="tf-floating-compare-tray"
        >
          <div className="tf-compare-tray-chips">
            {compareItems.map((sel) => {
              const p = products.find((item) => item.id === sel.productId);
              if (!p) return null;
              const sw = p.colors[sel.colorIdx] ?? p.colors[0];
              return (
                <div
                  key={sel.key}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    background: "rgba(128, 128, 128, 0.22)",
                    borderRadius: 10,
                    padding: "4px 8px 4px 4px",
                    fontSize: "0.74rem",
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={sw?.imageUrl ?? p.imageUrl}
                    alt={p.displayTitle}
                    style={{ width: 26, height: 32, objectFit: "cover", borderRadius: 6 }}
                  />
                  <span style={{ maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.displayTitle}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.displayTitle}`}
                    onClick={() => handleToggleCompare(sel.productId, sel.colorIdx)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--accent-contrast)",
                      display: "inline-flex",
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="tf-compare-tray-actions">
            <button
              type="button"
              onClick={() => {
                setCompareItems([]);
                setCompareExpanded(false);
              }}
              style={{
                border: "1px solid var(--border-strong)",
                background: "transparent",
                color: "var(--accent-contrast)",
                borderRadius: 9,
                padding: "7px 10px",
                fontSize: "0.76rem",
                fontWeight: 600,
              }}
            >
              Clear
            </button>
            {layeredPieceCount >= 2 && (
              <button
                type="button"
                onClick={() => handleOpenOutfitBuilder(selectedLayeredSlots, true)}
                style={{
                  border: "none",
                  background: "var(--emerald-soft)",
                  color: "var(--emerald-ink)",
                  borderRadius: 10,
                  padding: "8px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Sparkles size={14} /> Try Together ({layeredPieceCount})
              </button>
            )}
            {compareItems.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  if (!requireSignInForCompare()) return;
                  setCompareExpanded(true);
                  setTimeout(() => {
                    document
                      .getElementById("inline-compare-section")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }, 60);
                }}
                style={{
                  border: "none",
                  background: "var(--surface)",
                  color: "var(--ink)",
                  borderRadius: 10,
                  padding: "8px 14px",
                  fontSize: "0.8rem",
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Layers size={14} /> Compare ({compareItems.length})
              </button>
            )}
          </div>
        </div>
      )}

      {drawerProduct && (
        <FittingRoomDrawer
          open={fittingRoomOpen}
          product={drawerProduct}
          catalogProducts={products}
          onSwitchProduct={(prod, cIdx = 0) => {
            setCustomSandbox(null);
            setSelectedProductId(prod.id);
            setSelectedColorIdx(cIdx);
          }}
          customSandbox={customSandbox}
          initialSize={selectedSize}
          initialColorIdx={selectedColorIdx}
          fitPass={fitPass}
          mockMode={mockMode}
          onFitPassUpdated={handleSyncFitPassToCloud}
          onSyncTryOnToCloud={handleSyncTryOnToCloud}
          onGuestQuotaUpdated={(nextQuota) => setGuestQuota(nextQuota)}
          onRequireAuthForTryOnLimit={() => {
            setFittingRoomOpen(false);
            setAuthReason(
              `Free guest try-on covers ${guestQuota.limit} outfits. Sign in with Google Gmail to keep trying on more clothes!`
            );
            setAuthModalOpen(true);
          }}
          onLayerInOutfitBuilder={(prod, cIdx, sz) => {
            const slot = getOutfitSlotForCategory(prod.category);
            if (!slot) return;
            handleOpenOutfitBuilder({
              [slot]: { slot, productId: prod.id, colorIdx: cIdx, size: sz },
            });
          }}
          onSelectProductFromOos={(id) => {
            setCustomSandbox(null);
            setSelectedProductId(id);
          }}
          onAddToCart={(entry) => {
            setCartItems((prev) => [
              ...prev,
              { ...entry, key: `${entry.productId}-${entry.size}-${Date.now()}` },
            ]);
            setCartOpen(true);
          }}
          onClose={() => setFittingRoomOpen(false)}
        />
      )}

      <AuthModal
        open={authModalOpen}
        user={authUser}
        profile={authProfile}
        reasonMessage={authReason}
        googleClientIdConfigured={googleClientIdConfigured}
        onAuthChanged={(u, prof) => {
          setAuthUser(u);
          setAuthProfile(prof);
          if (u) setAuthReason(null);
        }}
        onClose={() => setAuthModalOpen(false)}
      />

      <JudgeSandboxModal
        open={judgeModalOpen}
        onClose={() => setJudgeModalOpen(false)}
        onLaunchSandbox={(spec) => {
          setCustomSandbox(spec);
          setFittingRoomOpen(true);
        }}
      />

      <OutfitBuilderModal
        open={outfitModalOpen}
        products={products}
        slots={outfitSlots}
        fitPass={fitPass}
        mockMode={mockMode}
        onUpdateSlot={(slot, sel) =>
          setOutfitSlots((prev) => {
            const copy = { ...prev };
            if (!sel) delete copy[slot];
            else copy[slot] = sel;
            return copy;
          })
        }
        onFitPassUpdated={handleSyncFitPassToCloud}
        onGuestQuotaUpdated={(nextQuota) => setGuestQuota(nextQuota)}
        onRequireAuthForTryOnLimit={() => {
          setOutfitModalOpen(false);
          setAuthReason(
            `Free guest try-on covers ${guestQuota.limit} outfits. Sign in with Google Gmail to keep trying on more clothes!`
          );
          setAuthModalOpen(true);
        }}
        onSyncTryOnToCloud={handleSyncTryOnToCloud}
        onAddOutfitToCart={(entries) => {
          const ts = Date.now();
          setCartItems((prev) => [
            ...prev,
            ...entries.map((e, idx) => ({
              ...e,
              key: `${e.productId}-${e.size}-${ts}-${idx}`,
            })),
          ]);
          setCartOpen(true);
        }}
        onClose={() => setOutfitModalOpen(false)}
      />

      <CompareModal
        open={compareModalOpen}
        products={products}
        compareIds={compareItems.map((c) => c.productId)}
        fitPass={fitPass}
        onClose={() => setCompareModalOpen(false)}
        onRequirePhoto={() => {
          setCustomSandbox(null);
          setFittingRoomOpen(true);
        }}
      />

      <StoreOwnerModal open={insightsOpen} onClose={() => setInsightsOpen(false)} />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        onRemoveItem={(k) => setCartItems((prev) => prev.filter((item) => item.key !== k))}
        onClose={() => setCartOpen(false)}
      />
    </div>
  );
}
