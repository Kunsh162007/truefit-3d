"use client";

import React, { useEffect, useState } from "react";
import { Layers, Sparkles, X } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import CartDrawer, { CartEntry } from "@/components/CartDrawer";
import FittingRoomDrawer from "@/components/FittingRoomDrawer";
import InlineCompareSection from "@/components/InlineCompareSection";
import Navbar from "@/components/Navbar";
import OutfitBuilderModal from "@/components/OutfitBuilderModal";
import ProductDetailSection from "@/components/ProductDetailSection";
import { loadSavedFitPass, SavedFitPass } from "@/lib/fitPassStorage";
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

interface ProductWindowClientProps {
  product: ProductItem;
  allProducts: ProductItem[];
  initialColorIdx?: number;
}

export default function ProductWindowClient({
  product,
  allProducts,
  initialColorIdx = 0,
}: ProductWindowClientProps) {
  const safeInitialColor =
    initialColorIdx >= 0 && initialColorIdx < product.colors.length ? initialColorIdx : 0;

  const [selectedColorIdx, setSelectedColorIdx] = useState(safeInitialColor);
  const [selectedSize, setSelectedSize] = useState<SizeCode>(() => {
    const swatchSizes = product.colors[safeInitialColor]?.sizes ?? product.sizes;
    return SIZE_ORDER.find((sz) => swatchSizes[sz].inStock) ?? "M";
  });

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [searchInput, setSearchInput] = useState("");
  const [fitPass, setFitPass] = useState<SavedFitPass | null>(null);
  const [mockMode, setMockMode] = useState(false);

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
  const [outfitSlots, setOutfitSlots] = useState<
    Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>
  >({});
  const [outfitModalOpen, setOutfitModalOpen] = useState(false);
  const [compareItems, setCompareItems] = useState<CompareSelection[]>([]);
  const [compareExpanded, setCompareExpanded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [storageReady, setStorageReady] = useState(false);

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

  function handleToggleWishlist() {
    setWishlistIds((prev) =>
      prev.includes(product.id) ? prev.filter((id) => id !== product.id) : [...prev, product.id]
    );
  }

  function handleSelectColorIdx(idx: number) {
    setSelectedColorIdx(idx);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("color", String(idx));
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Ignore URL errors
    }
  }

  function handleToggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    saveStoredTheme(next);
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

  function handleOpenOutfitBuilder(
    seed?: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>,
    replaceAll = false
  ) {
    if (replaceAll && seed) {
      setOutfitSlots(seed);
    } else if (seed) {
      setOutfitSlots((prev) => ({ ...prev, ...seed }));
    }
    setOutfitModalOpen(true);
  }

  function handleToggleOutfitLayer(item: ProductItem, colorIdx = 0) {
    const slot = getOutfitSlotForCategory(item.category);
    if (!slot) return;
    setOutfitSlots((prev) => {
      const cur = prev[slot];
      if (cur && cur.productId === item.id && cur.colorIdx === colorIdx) {
        const copy = { ...prev };
        delete copy[slot];
        return copy;
      }
      return { ...prev, [slot]: { slot, productId: item.id, colorIdx } };
    });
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

  function handleOpenCompareFromDetail(ensureId: string, colorIdx = 0) {
    if (!requireSignInForCompare()) return;
    const key = `${ensureId}::${colorIdx}`;
    setCompareItems((prev) => {
      if (prev.some((x) => x.key === key)) return prev;
      const entry: CompareSelection = { key, productId: ensureId, colorIdx };
      if (prev.length < 4) return [...prev, entry];
      return [...prev.slice(1), entry];
    });
    setCompareExpanded(true);
    setTimeout(() => {
      document.getElementById("inline-compare-section")?.scrollIntoView({ behavior: "smooth" });
    }, 60);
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

  function handleAddSelectedToCart(size: SizeCode, colorIdx: number) {
    const sw = product.colors[colorIdx] ?? product.colors[0];
    setCartItems((prev) => [
      ...prev,
      {
        key: `${product.id}-${size}-${colorIdx}-${Date.now()}`,
        productId: product.id,
        title: product.displayTitle,
        price: product.price,
        currency: product.currency,
        size,
        fitLabel:
          product.intendedFit === "oversized"
            ? "Relaxed Fit"
            : product.intendedFit === "slim"
            ? "Slim Fit"
            : "Regular Fit",
        colorName: sw?.name ?? "Default",
        imageUrl: sw?.imageUrl ?? product.imageUrl,
      },
    ]);
    setCartOpen(true);
  }

  const compareKeys = compareItems.map((c) => c.key);
  const selectedLayeredSlots: Partial<Record<OutfitLayerSlot, OutfitLayerSelection>> = {};
  for (const sel of compareItems) {
    const p = allProducts.find((item) => item.id === sel.productId);
    const slot = p ? getOutfitSlotForCategory(p.category) : null;
    if (p && slot) {
      selectedLayeredSlots[slot] = { slot, productId: p.id, colorIdx: sel.colorIdx };
    }
  }
  const layeredPieceCount = Object.keys(selectedLayeredSlots).length;

  return (
    <div style={{ paddingBottom: compareItems.length > 0 ? 84 : 20 }}>
      <Navbar
        searchQuery={searchInput}
        onSearchQueryChange={setSearchInput}
        onSubmitSearch={(e) => {
          e.preventDefault();
          const trimmed = searchInput.trim();
          window.location.assign(trimmed ? `/wardrobe?q=${encodeURIComponent(trimmed)}` : "/wardrobe");
        }}
        onClearSearch={() => setSearchInput("")}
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

      <main className="tf-product-window-shell">
        <ProductDetailSection
          product={product}
          selectedSize={selectedSize}
          selectedColorIdx={selectedColorIdx}
          compareKeys={compareKeys}
          compareCount={compareItems.length}
          outfitSlots={outfitSlots}
          isWishlisted={wishlistIds.includes(product.id)}
          onToggleWishlist={handleToggleWishlist}
          onSelectSize={setSelectedSize}
          onSelectColorIdx={handleSelectColorIdx}
          onOpenFittingRoom={(prod, cIdx) => {
            if (!canStartTryOnForItem(prod.id)) return;
            setSelectedColorIdx(cIdx);
            setFittingRoomOpen(true);
          }}
          onToggleCompare={handleToggleCompare}
          onOpenCompareSection={handleOpenCompareFromDetail}
          onToggleOutfitLayer={handleToggleOutfitLayer}
          onOpenOutfitBuilder={() => handleOpenOutfitBuilder()}
          onAddToCart={handleAddSelectedToCart}
          closeLabel="Close Window"
          onCloseDetail={() => {
            window.close();
            setTimeout(() => {
              window.location.assign("/wardrobe");
            }, 150);
          }}
        />

        {compareExpanded && compareItems.length >= 2 && (
          <InlineCompareSection
            products={allProducts}
            compareItems={compareItems}
            fitPass={fitPass}
            onRemoveCompareKey={(key) => {
              setCompareItems((prev) => {
                const next = prev.filter((x) => x.key !== key);
                if (next.length < 2) setCompareExpanded(false);
                return next;
              });
            }}
            onAddCompareSelection={(sel) => {
              if (!requireSignInForCompare()) return;
              setCompareItems((prev) =>
                prev.some((x) => x.key === sel.key) || prev.length >= 4 ? prev : [...prev, sel]
              );
            }}
            onReplaceCompareSelection={(index, nextSel) => {
              setCompareItems((prev) => {
                const next = prev.slice();
                next[index] = nextSel;
                const seen = new Set<string>();
                return next.filter((item) => {
                  if (seen.has(item.key)) return false;
                  seen.add(item.key);
                  return true;
                });
              });
            }}
            onClearCompare={() => {
              setCompareItems([]);
              setCompareExpanded(false);
            }}
            onCloseCompare={() => setCompareExpanded(false)}
            onOpenFittingRoom={(prod, cIdx) => {
              if (!canStartTryOnForItem(prod.id)) return;
              if (prod.id === product.id) {
                setSelectedColorIdx(cIdx);
                setFittingRoomOpen(true);
              } else {
                window.open(
                  `/product/${encodeURIComponent(prod.id)}?color=${cIdx}`,
                  "_blank",
                  "noopener,noreferrer"
                );
              }
            }}
            onRequireAuth={() => {
              setAuthReason("Sign in with Google Gmail to compare outfits on yourself.");
              setAuthModalOpen(true);
            }}
            onRequirePhoto={() => setFittingRoomOpen(true)}
          />
        )}
      </main>

      {compareItems.length > 0 && !fittingRoomOpen && (
        <div
          role="region"
          aria-label="Selected items for comparison"
          className="tf-floating-compare-tray"
        >
          <div className="tf-compare-tray-chips">
            {compareItems.map((sel) => {
              const p = allProducts.find((item) => item.id === sel.productId);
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
                  <span
                    style={{
                      maxWidth: 130,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.displayTitle} ({sw?.name ?? "Default"})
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
                onClick={() => {
                  const firstUnTried = Object.values(selectedLayeredSlots).find(
                    (entry) => entry && !guestQuota.triedItems.includes(entry.productId)
                  );
                  if (firstUnTried && !canStartTryOnForItem(firstUnTried.productId)) return;
                  handleOpenOutfitBuilder(selectedLayeredSlots, true);
                }}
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
                <Sparkles size={14} />
                Try Together ({layeredPieceCount})
              </button>
            )}

            {compareItems.length >= 2 ? (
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
                <Layers size={14} />
                {compareExpanded ? "View Comparison ↑" : `Compare (${compareItems.length}) →`}
              </button>
            ) : (
              <span style={{ fontSize: "0.76rem", opacity: 0.85, fontWeight: 600 }}>
                Long-press another image to try together or compare
              </span>
            )}
          </div>
        </div>
      )}

      <FittingRoomDrawer
        open={fittingRoomOpen}
        product={product}
        catalogProducts={allProducts}
        onSwitchProduct={(prod, cIdx = 0) => {
          if (prod.id === product.id) {
            setSelectedColorIdx(cIdx);
          } else {
            window.open(
              `/product/${encodeURIComponent(prod.id)}?color=${cIdx}`,
              "_blank",
              "noopener,noreferrer"
            );
          }
        }}
        customSandbox={null}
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
          window.open(`/product/${encodeURIComponent(id)}`, "_blank", "noopener,noreferrer");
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

      <OutfitBuilderModal
        open={outfitModalOpen}
        products={allProducts}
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

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        onRemoveItem={(k) => setCartItems((prev) => prev.filter((item) => item.key !== k))}
        onClearCart={() => setCartItems([])}
        onClose={() => setCartOpen(false)}
      />
    </div>
  );
}
