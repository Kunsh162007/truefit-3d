"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import CartDrawer, { CartEntry } from "@/components/CartDrawer";
import FittingRoomDrawer, { CustomSandboxSpec } from "@/components/FittingRoomDrawer";
import OutfitBuilderModal from "@/components/OutfitBuilderModal";
import PehnavaStorefrontExperience, {
  PehnavaCategoryFilter,
} from "@/components/pehnava/PehnavaStorefrontExperience";
import { loadSavedFitPass, SavedFitPass } from "@/lib/fitPassStorage";
import {
  loadStoredCart,
  loadStoredOutfitSlots,
  loadStoredTheme,
  loadStoredWishlist,
  purgeStaleShopStorage,
  saveStoredCart,
  saveStoredOutfitSlots,
  saveStoredTheme,
  saveStoredWishlist,
  subscribeShopState,
} from "@/lib/shopStateStorage";
import {
  AuthProfileSync,
  AuthUser,
  GuestQuotaStatus,
  OutfitLayerSelection,
  OutfitLayerSlot,
  ProductItem,
  SizeCode,
  getOutfitSlotForCategory,
} from "@/types/truefit";

interface StorefrontClientProps {
  initialProducts: ProductItem[];
}

/**
 * Zero-scroll 100dvh Pehnava 3D Indian Market Storefront.
 * Clicking Shop Now, any category, Search, Wishlist, or an interior boutique rack opens
 * the matching warm-toned Walk-In Wardrobe (/wardrobe) in a new browser tab.
 */
export default function StorefrontClient({ initialProducts }: StorefrontClientProps) {
  const [products] = useState<ProductItem[]>(initialProducts);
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
  const [outfitSlots, setOutfitSlots] = useState<Partial<Record<OutfitLayerSlot, OutfitLayerSelection>>>({});
  const [outfitModalOpen, setOutfitModalOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [storageReady, setStorageReady] = useState(false);

  useEffect(() => {
    purgeStaleShopStorage();
    setFitPass(loadSavedFitPass());
    setCartItems(loadStoredCart());
    setWishlistIds(loadStoredWishlist());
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
    saveStoredWishlist(wishlistIds);
  }, [wishlistIds, storageReady]);

  useEffect(() => {
    if (!storageReady) return;
    saveStoredOutfitSlots(outfitSlots);
  }, [outfitSlots, storageReady]);

  function openWardrobeTab(filter: PehnavaCategoryFilter = "all") {
    const url =
      filter && filter !== "all"
        ? `/wardrobe?category=${encodeURIComponent(filter)}`
        : "/wardrobe";
    window.open(url, "_blank", "noopener,noreferrer");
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

  function canStartTryOnForItem(itemKey: string): boolean {
    if (authUser) return true;
    if (guestQuota.triedItems.includes(itemKey) || guestQuota.remaining > 0) return true;
    setAuthReason(
      `Free guest try-on covers ${guestQuota.limit} outfits. Sign in with Google Gmail to keep trying on more clothes!`
    );
    setAuthModalOpen(true);
    return false;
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

  const activeProduct =
    selectedProductId !== null ? products.find((p) => p.id === selectedProductId) ?? null : null;
  const drawerProduct = activeProduct ?? products[0] ?? null;

  return (
    <main
      style={{
        width: "100%",
        height: "100dvh",
        overflow: "hidden",
        background: "#1b130e",
      }}
    >
      <PehnavaStorefrontExperience
        products={products}
        authUser={authUser}
        cartCount={cartItems.length}
        wishlistIds={wishlistIds}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenAuth={() => {
          setAuthReason(null);
          setAuthModalOpen(true);
        }}
        onOpenCart={() => setCartOpen(true)}
        onOpenSearch={() => openWardrobeTab("all")}
        onSelectCategory={(filter) => openWardrobeTab(filter)}
        onOpenTryOn={(prod, cIdx = 0) => {
          if (!canStartTryOnForItem(prod.id)) return;
          setCustomSandbox(null);
          setSelectedProductId(prod.id);
          setSelectedColorIdx(cIdx);
          setFittingRoomOpen(true);
        }}
        onAddToCart={handleQuickAddToCart}
        onToggleWishlist={handleToggleWishlist}
        onOpenAbout={() => setAboutOpen(true)}
        onOpenContact={() => setContactOpen(true)}
      />

      {drawerProduct && (
        <FittingRoomDrawer
          open={fittingRoomOpen}
          product={drawerProduct}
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
            setOutfitSlots((prev) => ({
              ...prev,
              [slot]: { slot, productId: prod.id, colorIdx: cIdx, size: sz },
            }));
            setOutfitModalOpen(true);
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

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        onRemoveItem={(k) => setCartItems((prev) => prev.filter((item) => item.key !== k))}
        onClose={() => setCartOpen(false)}
      />

      {aboutOpen && (
        <div
          className="tf-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="About Pehnava"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAboutOpen(false);
          }}
        >
          <div className="tf-modal-card" style={{ maxWidth: 540 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2
                style={{
                  fontFamily: "var(--font-pehnava-serif), Georgia, serif",
                  fontSize: "1.6rem",
                  fontWeight: 700,
                }}
              >
                About Pehnava
              </h2>
              <button
                type="button"
                className="tf-action-chip"
                onClick={() => setAboutOpen(false)}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
            <p style={{ fontSize: "0.9rem", color: "var(--ink-soft)", lineHeight: 1.6, marginBottom: 12 }}>
              <strong>Pehnava — Wear Your Vibe</strong> blends the warmth of a traditional Indian market boutique with smart digital tailoring. Click <strong>Shop Now</strong> to step into our full walk-in wardrobe in a new tab with virtual try-on, centimeter sizing, and 360° 3D spinning.
            </p>
            <div style={{ fontSize: "0.82rem", color: "var(--muted)", lineHeight: 1.55 }}>
              • 52 curated garments across coats, blazers, jackets, shirts, tees, jeans, trousers, joggers, hoodies, sweaters &amp; evening dresses.<br />
              • Free shipping across India, secure payments &amp; easy returns.
            </div>
          </div>
        </div>
      )}

      {contactOpen && (
        <div
          className="tf-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Contact Pehnava"
          onClick={(e) => {
            if (e.target === e.currentTarget) setContactOpen(false);
          }}
        >
          <div className="tf-modal-card" style={{ maxWidth: 480 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2
                style={{
                  fontFamily: "var(--font-pehnava-serif), Georgia, serif",
                  fontSize: "1.6rem",
                  fontWeight: 700,
                }}
              >
                Visit &amp; Contact Pehnava
              </h2>
              <button
                type="button"
                className="tf-action-chip"
                onClick={() => setContactOpen(false)}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
            <p style={{ fontSize: "0.88rem", color: "var(--ink-soft)", lineHeight: 1.6 }}>
              <strong>Flagship Lane:</strong> Pehnava Boutique, Main Market Street<br />
              <strong>Hours:</strong> 10:30 AM – 9:30 PM IST (All days)<br />
              <strong>Support:</strong> support@pehnava-boutique.example
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
