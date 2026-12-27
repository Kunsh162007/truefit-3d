"use client";

import React, { useEffect, useState } from "react";
import AuthModal from "@/components/AuthModal";
import CartDrawer, { CartEntry } from "@/components/CartDrawer";
import CompareModal from "@/components/CompareModal";
import FittingRoomDrawer, { CustomSandboxSpec } from "@/components/FittingRoomDrawer";
import JudgeSandboxModal from "@/components/JudgeSandboxModal";
import Navbar from "@/components/Navbar";
import ProductDetailSection from "@/components/ProductDetailSection";
import ProductGrid from "@/components/ProductGrid";
import StoreOwnerModal from "@/components/StoreOwnerModal";
import { clearClientTryOnCache } from "@/lib/clientTryOnCache";
import { clearSavedFitPass, loadSavedFitPass, SavedFitPass } from "@/lib/fitPassStorage";
import { AuthProfileSync, AuthUser, ProductItem, SizeCode } from "@/types/truefit";

interface StorefrontClientProps {
  initialProducts: ProductItem[];
}

export default function StorefrontClient({ initialProducts }: StorefrontClientProps) {
  const [products] = useState<ProductItem[]>(initialProducts);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProducts[0]?.id ?? "utility-jacket-green"
  );
  const [selectedSize, setSelectedSize] = useState<SizeCode>("M");

  const [mockMode, setMockMode] = useState(true);
  const [credits, setCredits] = useState<number | null>(100);
  const [liveKeyValid, setLiveKeyValid] = useState(false);
  const [liveCreditsRemaining, setLiveCreditsRemaining] = useState<number | null>(null);
  const [fitPass, setFitPass] = useState<SavedFitPass | null>(null);

  // Auth State (optional guest-friendly cloud sync)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authProfile, setAuthProfile] = useState<AuthProfileSync | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Drawer & Modals
  const [fittingRoomOpen, setFittingRoomOpen] = useState(false);
  const [customSandbox, setCustomSandbox] = useState<CustomSandboxSpec | null>(null);
  const [judgeModalOpen, setJudgeModalOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>(
    initialProducts.slice(0, 2).map((p) => p.id)
  );
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartEntry[]>([]);

  useEffect(() => {
    setFitPass(loadSavedFitPass());

    fetch("/api/health")
      .then((r) => r.json())
      .then(
        (data: {
          mockMode?: boolean;
          liveKeyValid?: boolean;
          liveCreditsRemaining?: number | null;
          account?: { credits?: number | null };
        }) => {
          if (typeof data.mockMode === "boolean") setMockMode(data.mockMode);
          if (typeof data.liveKeyValid === "boolean") setLiveKeyValid(data.liveKeyValid);
          if (data.liveCreditsRemaining !== undefined) {
            setLiveCreditsRemaining(data.liveCreditsRemaining);
          }
          if (data.account && data.account.credits !== undefined) {
            setCredits(data.account.credits);
          }
        }
      )
      .catch(() => {});

    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { authenticated?: boolean; user?: AuthUser | null; profile?: AuthProfileSync | null }) => {
        if (data.authenticated && data.user) {
          setAuthUser(data.user);
          setAuthProfile(data.profile ?? null);
        }
      })
      .catch(() => {});
  }, []);

  const filteredProducts = products.filter((p) => {
    if (activeCategory === "all") return true;
    return p.category === activeCategory;
  });

  const activeProduct =
    products.find((p) => p.id === selectedProductId) ??
    filteredProducts[0] ??
    products[0] ??
    null;

  function handleToggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  function handleForgetMe() {
    clearSavedFitPass();
    clearClientTryOnCache();
    setFitPass(null);
    if (authUser) {
      void fetch("/api/auth/me", { method: "DELETE" });
      setAuthProfile((prev) => (prev ? { ...prev, history: [] } : null));
    }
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

  return (
    <div>
      <Navbar
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        compareCount={compareIds.length}
        cartCount={cartItems.length}
        hasSavedFitPass={Boolean(fitPass)}
        mockMode={mockMode}
        credits={credits}
        liveKeyValid={liveKeyValid}
        liveCreditsRemaining={liveCreditsRemaining}
        authUser={authUser}
        onOpenJudgeSandbox={() => setJudgeModalOpen(true)}
        onOpenCompare={() => setCompareModalOpen(true)}
        onOpenInsights={() => setInsightsOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onForgetMe={handleForgetMe}
      />

      <main className="tf-main">
        {activeProduct ? (
          <>
            <ProductDetailSection
              product={activeProduct}
              selectedSize={selectedSize}
              onSelectSize={setSelectedSize}
              onOpenFittingRoom={(prod) => {
                setCustomSandbox(null);
                setSelectedProductId(prod.id);
                setFittingRoomOpen(true);
              }}
            />

            <ProductGrid
              products={filteredProducts}
              selectedProductId={activeProduct.id}
              compareIds={compareIds}
              onSelectProduct={(prod) => {
                setSelectedProductId(prod.id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onOpenFittingRoom={(prod) => {
                setCustomSandbox(null);
                setSelectedProductId(prod.id);
                setFittingRoomOpen(true);
              }}
              onToggleCompare={handleToggleCompare}
            />
          </>
        ) : (
          <div style={{ padding: "60px 20px", textAlign: "center", color: "#64748b" }}>
            No garments found in catalog.
          </div>
        )}
      </main>

      {activeProduct && (
        <FittingRoomDrawer
          open={fittingRoomOpen}
          product={activeProduct}
          customSandbox={customSandbox}
          initialSize={selectedSize}
          fitPass={fitPass}
          mockMode={mockMode}
          onFitPassUpdated={handleSyncFitPassToCloud}
          onSyncTryOnToCloud={handleSyncTryOnToCloud}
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
        onAuthChanged={(u, prof) => {
          setAuthUser(u);
          setAuthProfile(prof);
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

      <CompareModal
        open={compareModalOpen}
        products={products}
        compareIds={compareIds}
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
