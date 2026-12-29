"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  Moon,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Truck,
  Undo2,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import ExpandableSearch from "@/components/micro/ExpandableSearch";
import GlidingTabs from "@/components/micro/GlidingTabs";
import LiquidHeartButton from "@/components/micro/LiquidHeartButton";
import MagneticButton from "@/components/micro/MagneticButton";
import OriginAwareMenu from "@/components/micro/OriginAwareMenu";
import SquashToggle from "@/components/micro/SquashToggle";
import { playShopChime } from "@/components/pehnava/PehnavaAudio";
import RollingShutterOverlay from "@/components/pehnava/RollingShutterOverlay";
import { AuthUser, ProductItem, SIZE_ORDER, SizeCode } from "@/types/truefit";

export type PehnavaCategoryFilter =
  | "all"
  | "party"
  | "bestsellers"
  | "new_arrivals"
  | "wishlist"
  | "tops_shirts"
  | "bottoms"
  | "outerwear"
  | "cozy_dresses"
  | "coat"
  | "tshirt"
  | "jeans"
  | "trousers"
  | "joggers"
  | "shirt"
  | "jacket"
  | "hoodie"
  | "sweater"
  | "dress";

interface PehnavaStorefrontExperienceProps {
  products: ProductItem[];
  authUser: AuthUser | null;
  cartCount: number;
  wishlistIds: string[];
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onOpenCart: () => void;
  onOpenSearch: () => void;
  onSelectCategory: (categoryId: PehnavaCategoryFilter, scrollToGrid?: boolean) => void;
  onOpenTryOn: (product: ProductItem, colorIdx?: number) => void;
  onAddToCart: (product: ProductItem, size: SizeCode, colorIdx?: number) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenAbout: () => void;
  onOpenContact: () => void;
  exteriorImgSrc?: string;
  interiorImgSrc?: string;
}

interface InteriorZone {
  id: string;
  categoryFilter: PehnavaCategoryFilter;
  title: string;
  subtitle: string;
  categories: string[];
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  focusX: number; // subtle camera pan % when hovered
  focusY: number;
}

function HangerLogoSvg({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 42 30"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M21 8.5C21 6.5 23.2 5.2 24.4 3.8C25.5 2.5 24.6 1 22.3 1C20.2 1 18.8 2.2 18.7 3.7"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M21 8.5L3.6 21.8C2.1 22.9 2.9 25.4 4.8 25.4H37.2C39.1 25.4 39.9 22.9 38.4 21.8L21 8.5Z"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const EXTERIOR_HOTSPOT_POS = [
  { left: "34.1%", top: "59%" },
  { left: "40.1%", top: "58%" },
  { left: "46.2%", top: "59%" },
];

export default function PehnavaStorefrontExperience({
  products,
  authUser,
  cartCount,
  wishlistIds,
  theme,
  onToggleTheme,
  onOpenAuth,
  onOpenCart,
  onOpenSearch,
  onSelectCategory,
  onOpenTryOn,
  onAddToCart,
  onToggleWishlist,
  onOpenAbout,
  onOpenContact,
  exteriorImgSrc = "/pehnava/pehnava-exterior.jpg",
  interiorImgSrc = "/pehnava/pehnava-interior.jpg",
}: PehnavaStorefrontExperienceProps) {
  const [scene, setScene] = useState<"exterior" | "entering" | "interior">("exterior");
  const [shutterPlayId, setShutterPlayId] = useState(1);
  const [shutterOpen, setShutterOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeMannequinIdx, setActiveMannequinIdx] = useState<number | null>(null);
  const [hoveredZoneId, setHoveredZoneId] = useState<string | null>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  // Pick 3 real best-selling outfits spanning distinct silhouettes (Outerwear/Blazer, Shirt/Tee, Party Dress/Coat)
  const mannequinProducts = useMemo(() => {
    const preferredIds = [
      "double-breasted-dinner-blazer",
      "wax-zip-chore-jacket",
      "dean-peached-organic-tee",
    ];
    const picked: ProductItem[] = [];
    for (const id of preferredIds) {
      const found = products.find((p) => p.id === id);
      if (found) picked.push(found);
    }
    for (const p of products) {
      if (picked.length >= 3) break;
      if (!picked.some((x) => x.id === p.id)) picked.push(p);
    }
    return picked.slice(0, 3);
  }, [products]);

  // Real category zones mapped 1:1 to products.sample.json
  const interiorZones: InteriorZone[] = useMemo(
    () => [
      {
        id: "shirts_tees",
        categoryFilter: "tops_shirts",
        title: "Shirts & T-Shirts",
        subtitle: "Organic cotton tees, polos & casual overshirts",
        categories: ["tshirt", "shirt"],
        leftPct: 1,
        topPct: 24,
        widthPct: 22,
        heightPct: 49,
        focusX: 3.6,
        focusY: 0.5,
      },
      {
        id: "bottoms",
        categoryFilter: "bottoms",
        title: "Jeans & Trousers",
        subtitle: "Relaxed denim, tailored chinos & smart joggers",
        categories: ["jeans", "trousers", "joggers"],
        leftPct: 23.5,
        topPct: 29,
        widthPct: 12,
        heightPct: 41,
        focusX: 2.0,
        focusY: 0.2,
      },
      {
        id: "center_table",
        categoryFilter: "bestsellers",
        title: "Best Sellers & Curated Picks",
        subtitle: "Customer favourites & seasonal evening highlights",
        categories: ["coat", "shirt", "tshirt", "dress"],
        leftPct: 37,
        topPct: 50,
        widthPct: 26,
        heightPct: 34,
        focusX: 0,
        focusY: -1.6,
      },
      {
        id: "outerwear",
        categoryFilter: "outerwear",
        title: "Coats & Jackets",
        subtitle: "Structured wool coats, linen blazers & chore jackets",
        categories: ["coat", "jacket"],
        leftPct: 63.5,
        topPct: 29,
        widthPct: 9.5,
        heightPct: 39,
        focusX: -2.0,
        focusY: 0.5,
      },
      {
        id: "cozy_dresses",
        categoryFilter: "cozy_dresses",
        title: "Hoodies, Knits & Dresses",
        subtitle: "Heavyweight hoodies, cashmere knits & party dresses",
        categories: ["hoodie", "sweater", "dress"],
        leftPct: 70.5,
        topPct: 25,
        widthPct: 14,
        heightPct: 48,
        focusX: -3.5,
        focusY: 0.4,
      },
    ],
    []
  );

  // Preload interior boutique photograph immediately after shutter opens so transition is instantaneous
  useEffect(() => {
    if (typeof window === "undefined") return;
    const preload = new window.Image();
    preload.src = interiorImgSrc;
  }, [interiorImgSrc]);

  // Keep the 16:9 boutique entrance centered on narrow/portrait mobile viewports
  useEffect(() => {
    const centerViewport = () => {
      const vp = viewportRef.current;
      if (!vp) return;
      if (vp.scrollWidth > vp.clientWidth + 4) {
        vp.scrollLeft = Math.round((vp.scrollWidth - vp.clientWidth) * 0.5);
      }
    };
    const raf = window.requestAnimationFrame(centerViewport);
    window.addEventListener("resize", centerViewport);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", centerViewport);
    };
  }, [scene, shutterPlayId]);

  function panToPercent(pct: number) {
    const vp = viewportRef.current;
    if (!vp || vp.scrollWidth <= vp.clientWidth + 4) return;
    const targetLeft = Math.max(0, (pct / 100) * vp.scrollWidth - vp.clientWidth / 2);
    vp.scrollTo({ left: targetLeft, behavior: "smooth" });
  }

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!stageRef.current || scene === "entering") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    if (window.matchMedia?.("(hover: none), (pointer: coarse)")?.matches) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
    setParallax({ x: nx, y: ny });
  }

  function handleEnterShop() {
    if (scene !== "exterior") return;
    setActiveMannequinIdx(null);
    setCollectionsOpen(false);
    setMobileNavOpen(false);
    if (soundEnabled) playShopChime();
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) {
      setScene("interior");
      return;
    }
    setScene("entering");
    window.setTimeout(() => {
      setScene("interior");
      setParallax({ x: 0, y: 0 });
    }, 1050);
  }

  function handleBackToStreet() {
    setHoveredZoneId(null);
    setMobileNavOpen(false);
    setScene("exterior");
  }

  function handlePickCategory(filter: PehnavaCategoryFilter) {
    setCollectionsOpen(false);
    setMobileNavOpen(false);
    onSelectCategory(filter, true);
  }

  function openWardrobeNewTab(category?: PehnavaCategoryFilter) {
    setCollectionsOpen(false);
    setMobileNavOpen(false);
    const url = category && category !== "all" ? `/wardrobe?category=${encodeURIComponent(category)}` : "/wardrobe";
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const activeZone = interiorZones.find((z) => z.id === hoveredZoneId) ?? null;

  const exteriorTransform =
    scene === "entering"
      ? "scale(2.15) translate3d(6%, 6%, 0)"
      : `scale(1.04) translate3d(${(-parallax.x * 1.15).toFixed(2)}%, ${(-parallax.y * 0.7).toFixed(2)}%, 0) rotateY(${(parallax.x * 1.1).toFixed(2)}deg) rotateX(${(-parallax.y * 0.6).toFixed(2)}deg)`;

  const interiorTransform = activeZone
    ? `scale(1.11) translate3d(${activeZone.focusX}%, ${activeZone.focusY}%, 0)`
    : `scale(1.04) translate3d(${(-parallax.x * 1.0).toFixed(2)}%, ${(-parallax.y * 0.6).toFixed(2)}%, 0) rotateY(${(parallax.x * 0.9).toFixed(2)}deg) rotateX(${(-parallax.y * 0.5).toFixed(2)}deg)`;

  const countForZone = (cats: string[]) =>
    products.filter((p) => cats.includes(p.category)).length;

  const mobileMannequinProd =
    activeMannequinIdx !== null ? mannequinProducts[activeMannequinIdx] ?? null : null;
  const mobileMannequinWished = mobileMannequinProd
    ? wishlistIds.includes(mobileMannequinProd.id)
    : false;
  const mobileMannequinStockSize = mobileMannequinProd
    ? SIZE_ORDER.find((s) => mobileMannequinProd.sizes[s].inStock) ?? "M"
    : "M";

  return (
    <section
      ref={stageRef}
      className="pn-hero-shell"
      aria-label="Pehnava 3D Indian Market Storefront"
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setParallax({ x: 0, y: 0 })}
    >
      {/* Floating Translucent Boutique Navbar matching reference composition */}
      <header className="pn-floating-nav">
        <div className="pn-nav-left">
          <button
            type="button"
            className="pn-brand-btn"
            onClick={() => {
              setScene("exterior");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <HangerLogoSvg size={26} />
            <span className="pn-brand-word">Pehnava</span>
          </button>
        </div>

        <nav className="pn-nav-links" aria-label="Primary navigation">
          <button
            type="button"
            className={scene === "exterior" ? "active" : ""}
            onClick={() => setScene("exterior")}
          >
            Home
          </button>
          <button
            type="button"
            className={scene === "interior" ? "active" : ""}
            onClick={() => (scene === "exterior" ? handleEnterShop() : handlePickCategory("all"))}
          >
            Shop
          </button>
          <div className="pn-dropdown-wrap">
            <button
              type="button"
              onClick={() => setCollectionsOpen((v) => !v)}
              aria-expanded={collectionsOpen}
            >
              Collections <ChevronDown size={13} />
            </button>
            <OriginAwareMenu
              open={collectionsOpen}
              origin="top center"
              className="pn-collections-menu"
              role="menu"
            >
              <button type="button" onClick={() => handlePickCategory("all")}>
                All Outfits ({products.length})
              </button>
              <button type="button" onClick={() => handlePickCategory("party")}>
                Evening &amp; Party Wear ({products.filter((p) => p.occasions.includes("Party")).length})
              </button>
              <button type="button" onClick={() => handlePickCategory("coat")}>
                Coats &amp; Blazers ({products.filter((p) => p.category === "coat").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("jacket")}>
                Jackets ({products.filter((p) => p.category === "jacket").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("tshirt")}>
                T-Shirts &amp; Polos ({products.filter((p) => p.category === "tshirt").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("shirt")}>
                Shirts ({products.filter((p) => p.category === "shirt").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("jeans")}>
                Jeans ({products.filter((p) => p.category === "jeans").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("trousers")}>
                Trousers ({products.filter((p) => p.category === "trousers").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("joggers")}>
                Joggers ({products.filter((p) => p.category === "joggers").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("hoodie")}>
                Hoodies ({products.filter((p) => p.category === "hoodie").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("sweater")}>
                Sweaters ({products.filter((p) => p.category === "sweater").length})
              </button>
              <button type="button" onClick={() => handlePickCategory("dress")}>
                Party Dresses ({products.filter((p) => p.category === "dress").length})
              </button>
            </OriginAwareMenu>
          </div>
          <button type="button" onClick={onOpenAbout}>
            About
          </button>
          <button type="button" onClick={onOpenContact}>
            Contact
          </button>
        </nav>

        <div className="pn-nav-icons">
          <button
            type="button"
            className="pn-icon-btn pn-desktop-utility-btn"
            title="Replay opening shutter"
            aria-label="Replay opening shutter"
            onClick={() => {
              setScene("exterior");
              setShutterOpen(false);
              setShutterPlayId((n) => n + 1);
            }}
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className="pn-icon-btn pn-desktop-utility-btn"
            title={soundEnabled ? "Mute ambient sound" : "Enable shutter & door chime sound"}
            aria-label={soundEnabled ? "Mute sound" : "Enable sound"}
            onClick={() => setSoundEnabled((v) => !v)}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <ExpandableSearch
            products={products}
            onOpenTryOn={onOpenTryOn}
            onOpenFullModal={onOpenSearch}
          />
          <button
            type="button"
            className="pn-icon-btn"
            aria-label={`Wishlist (${wishlistIds.length})`}
            title="Wishlist"
            onClick={() => handlePickCategory("wishlist")}
          >
            <Heart size={16} fill={wishlistIds.length > 0 ? "currentColor" : "none"} />
            {wishlistIds.length > 0 && <span className="pn-icon-badge">{wishlistIds.length}</span>}
          </button>
          <button
            type="button"
            className="pn-icon-btn"
            aria-label={authUser ? `Account: ${authUser.name}` : "Sign in with Google"}
            title={authUser ? authUser.name : "Sign in with Google"}
            onClick={onOpenAuth}
          >
            {authUser?.avatarUrl ? (
              <img src={authUser.avatarUrl} alt={authUser.name} className="pn-avatar-dot" />
            ) : (
              <User size={16} />
            )}
          </button>
          <button
            type="button"
            className="pn-icon-btn"
            aria-label={`Shopping bag (${cartCount})`}
            title="Shopping Bag"
            onClick={onOpenCart}
          >
            <ShoppingBag size={16} />
            <span className="pn-icon-badge">{cartCount}</span>
          </button>
          <button
            type="button"
            className="pn-icon-btn pn-mobile-menu-btn"
            aria-label="Open boutique menu"
            title="Boutique Menu"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={17} />
          </button>
        </div>
      </header>

      {/* ==================== ASPECT-LOCKED 16:9 3D SCENE STAGE VIEWPORT ==================== */}
      <div ref={viewportRef} className="pn-stage-viewport">
        <div className="pn-scene-canvas">
          {/* ==================== SCENE 1: EXTERIOR INDIAN MARKET ==================== */}
          <div
            className={`pn-scene pn-scene-exterior ${scene === "interior" ? "is-hidden" : ""} ${
              scene === "entering" ? "is-entering" : ""
            }`}
          >
            <div
              className="pn-scene-camera"
              style={{ transform: exteriorTransform }}
            >
              <img
                src={exteriorImgSrc}
                alt="Pehnava — Indian market street clothing boutique exterior with chai stall, electric pole, street dog, kirana shop and parked scooter"
                className="pn-scene-img"
                draggable={false}
              />

              {/* Subtle golden warm-glow pulse over doorway & chai bulb */}
              <div className="pn-chai-bulb-glow" aria-hidden="true" />
              <div className="pn-doorway-bloom" aria-hidden="true" />

              {/* Subtle animated overhead electrical wires + swaying breeze dust motes */}
              <svg
                className="pn-overhead-wires"
                viewBox="0 0 1600 260"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M-20,38 Q380,98 780,44 T1620,30" className="pn-wire-path w1" />
                <path d="M-20,60 Q420,130 840,56 T1620,66" className="pn-wire-path w2" />
              </svg>

              {/* Drifting warm evening light motes */}
              <div className="pn-dust-motes" aria-hidden="true">
                <span className="m1" />
                <span className="m2" />
                <span className="m3" />
                <span className="m4" />
                <span className="m5" />
              </div>

              {/* Rolling Metal Shop Shutter (mounted over the Pehnava boutique entrance) */}
              <RollingShutterOverlay
                playTrigger={shutterPlayId}
                soundEnabled={soundEnabled}
                onToggleSound={() => setSoundEnabled((v) => !v)}
                onOpened={() => setShutterOpen(true)}
              />

              {/* Interactive Best-Seller Mannequin Hotspots (real products inside the shop doorway!) */}
              {shutterOpen && scene === "exterior" && (
                <div className="pn-mannequin-layer" aria-label="Featured boutique mannequins">
                  {mannequinProducts.map((prod, idx) => {
                    const pos = EXTERIOR_HOTSPOT_POS[idx] ?? { left: "42%", top: "55%" };
                    const isOpen = activeMannequinIdx === idx;
                    const isWished = wishlistIds.includes(prod.id);
                    const firstInStock = SIZE_ORDER.find((s) => prod.sizes[s].inStock) ?? "M";

                    return (
                      <div
                        key={prod.id}
                        className="pn-mannequin-pin-wrap"
                        style={{ left: pos.left, top: pos.top }}
                        onMouseEnter={() => {
                          if (!window.matchMedia?.("(hover: none), (pointer: coarse)")?.matches) {
                            setActiveMannequinIdx(idx);
                          }
                        }}
                        onMouseLeave={() => {
                          if (!window.matchMedia?.("(hover: none), (pointer: coarse)")?.matches) {
                            setActiveMannequinIdx(null);
                          }
                        }}
                      >
                        <button
                          type="button"
                          className={`pn-mannequin-dot ${isOpen ? "is-active" : ""}`}
                          onClick={() => setActiveMannequinIdx(isOpen ? null : idx)}
                          aria-label={`Inspect featured outfit: ${prod.displayTitle}`}
                        >
                          <span className="pn-dot-pulse" />
                          <span className="pn-dot-core" />
                        </button>

                        <OriginAwareMenu
                          open={isOpen}
                          origin="bottom center"
                          className="pn-mannequin-card"
                          role="dialog"
                          ariaLabel={prod.displayTitle}
                        >
                          <button
                            type="button"
                            className="pn-card-close-x"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMannequinIdx(null);
                            }}
                            aria-label="Close product preview"
                          >
                            <X size={12} />
                          </button>
                          <img
                            src={prod.imageUrl}
                            alt={prod.displayTitle}
                            className="pn-mannequin-thumb"
                          />
                          <div className="pn-mannequin-meta">
                            <span className="pn-mannequin-tag">Best Seller</span>
                            <h4>{prod.displayTitle}</h4>
                            <div className="pn-mannequin-price">
                              ₹{prod.price.toLocaleString("en-IN")}
                            </div>
                            <div className="pn-mannequin-actions">
                              <button
                                type="button"
                                className="pn-mini-cta primary"
                                onClick={() => onOpenTryOn(prod, 0)}
                              >
                                <Sparkles size={11} /> Try On
                              </button>
                              <button
                                type="button"
                                className="pn-mini-cta"
                                onClick={() => onAddToCart(prod, firstInStock, 0)}
                              >
                                <ShoppingBag size={11} /> Add
                              </button>
                              <LiquidHeartButton
                                active={isWished}
                                size={13}
                                className="pn-mini-cta icon"
                                ariaLabel="Save to wishlist"
                                onToggle={() => onToggleWishlist(prod.id)}
                              />
                            </div>
                            <a
                              href={`/product/${encodeURIComponent(prod.id)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="pn-view-link"
                            >
                              View Product →
                            </a>
                          </div>
                        </OriginAwareMenu>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Right-side Wooden Directory Sign (inspired by reference image) */}
              {shutterOpen && scene === "exterior" && (
                <aside className="pn-wooden-directory" aria-label="Store directory">
                  <button type="button" onClick={() => handlePickCategory("outerwear")}>
                    Coats &amp; Blazers
                  </button>
                  <button type="button" onClick={() => handlePickCategory("tops_shirts")}>
                    Shirts &amp; Tees
                  </button>
                  <button type="button" onClick={() => handlePickCategory("bottoms")}>
                    Jeans &amp; Trousers
                  </button>
                  <button type="button" onClick={() => handlePickCategory("party")}>
                    Evening &amp; Dresses
                  </button>
                  <button type="button" onClick={() => handlePickCategory("bestsellers")}>
                    Best Sellers
                  </button>
                </aside>
              )}
            </div>
          </div>

          {/* ==================== SCENE 2: INTERACTIVE BOUTIQUE INTERIOR ==================== */}
          <div
            className={`pn-scene pn-scene-interior ${scene === "interior" ? "is-active" : ""} ${
              scene === "entering" ? "is-entering" : ""
            }`}
            aria-hidden={scene !== "interior"}
          >
            <div className="pn-scene-camera" style={{ transform: interiorTransform }}>
              <img
                src={interiorImgSrc}
                alt="Inside Pehnava boutique — warm wood shelves, illuminated hanging racks, and curated Indian fashion displays"
                className="pn-scene-img"
                draggable={false}
              />

              {/* Subtle golden spotlight tint overlay */}
              <div className="pn-interior-warmth" aria-hidden="true" />

              {/* Interactive Clothing Rack Hotspots */}
              {interiorZones.map((zone) => {
                const isHovered = hoveredZoneId === zone.id;
                const itemCount = countForZone(zone.categories);
                return (
                  <button
                    key={zone.id}
                    type="button"
                    className={`pn-rack-zone ${isHovered ? "is-hovered" : ""}`}
                    style={{
                      left: `${zone.leftPct}%`,
                      top: `${zone.topPct}%`,
                      width: `${zone.widthPct}%`,
                      height: `${zone.heightPct}%`,
                    }}
                    onMouseEnter={() => {
                      if (!window.matchMedia?.("(hover: none), (pointer: coarse)")?.matches) {
                        setHoveredZoneId(zone.id);
                      }
                    }}
                    onMouseLeave={() => setHoveredZoneId(null)}
                    onFocus={() => {
                      setHoveredZoneId(zone.id);
                      panToPercent(zone.leftPct + zone.widthPct / 2);
                    }}
                    onBlur={() => setHoveredZoneId(null)}
                    onClick={() => handlePickCategory(zone.categoryFilter)}
                    aria-label={`${zone.title} (${itemCount} items) — Explore this collection`}
                  >
                    <span className="pn-rack-label">
                      <strong>{zone.title}</strong>
                      <span className="pn-rack-meta">
                        {itemCount} items • Explore →
                      </span>
                      {isHovered && <span className="pn-rack-desc">{zone.subtitle}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Doorway warm light flash during forward walk-in camera dolly transition */}
          {scene === "entering" && <div className="pn-walkthrough-bloom" aria-hidden="true" />}
        </div>
      </div>

      {/* Viewport-clamped Mobile Mannequin Sheet (shown on <=900px so cards never clip off the left/top stage) */}
      {shutterOpen && scene === "exterior" && mobileMannequinProd && (
        <div
          className="pn-mobile-mannequin-sheet"
          role="dialog"
          aria-label={mobileMannequinProd.displayTitle}
        >
          <button
            type="button"
            className="pn-card-close-x"
            onClick={() => setActiveMannequinIdx(null)}
            aria-label="Close product preview"
          >
            <X size={13} />
          </button>
          <img
            src={mobileMannequinProd.imageUrl}
            alt={mobileMannequinProd.displayTitle}
            className="pn-mannequin-thumb"
          />
          <div className="pn-mannequin-meta">
            <span className="pn-mannequin-tag">Mannequin Display</span>
            <h4>{mobileMannequinProd.displayTitle}</h4>
            <div className="pn-mannequin-price">
              ₹{mobileMannequinProd.price.toLocaleString("en-IN")}
            </div>
            <div className="pn-mannequin-actions">
              <button
                type="button"
                className="pn-mini-cta primary"
                onClick={() => onOpenTryOn(mobileMannequinProd, 0)}
              >
                <Sparkles size={11} /> Try On
              </button>
              <button
                type="button"
                className="pn-mini-cta"
                onClick={() => onAddToCart(mobileMannequinProd, mobileMannequinStockSize, 0)}
              >
                <ShoppingBag size={11} /> Add
              </button>
              <LiquidHeartButton
                active={mobileMannequinWished}
                size={13}
                className="pn-mini-cta icon"
                ariaLabel="Save to wishlist"
                onToggle={() => onToggleWishlist(mobileMannequinProd.id)}
              />
            </div>
            <a
              href={`/product/${encodeURIComponent(mobileMannequinProd.id)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="pn-view-link"
            >
              View Product →
            </a>
          </div>
        </div>
      )}

      {/* Exterior Footpath CTAs & Trust Bar (floating overlay on desktop, docked action deck on portrait mobile) */}
      {scene !== "interior" && (
        <div
          className={`pn-exterior-overlay-ui ${
            shutterOpen && scene === "exterior" ? "is-visible" : ""
          }`}
        >
          {shutterOpen && (
            <div className="pn-mobile-pan-hint" aria-hidden="true">
              ↔ Swipe street view • Tap mannequins to inspect
            </div>
          )}

          {shutterOpen && mannequinProducts.length > 0 && (
            <div className="pn-mobile-mannequin-strip" aria-label="Window mannequins">
              {mannequinProducts.map((prod, idx) => (
                <button
                  key={prod.id}
                  type="button"
                  className={`pn-mobile-mann-pill ${activeMannequinIdx === idx ? "is-active" : ""}`}
                  onClick={() => {
                    setActiveMannequinIdx(activeMannequinIdx === idx ? null : idx);
                    const posLeft = Number.parseFloat(EXTERIOR_HOTSPOT_POS[idx]?.left ?? "40");
                    panToPercent(posLeft);
                  }}
                >
                  Look {idx + 1}
                </button>
              ))}
            </div>
          )}

          <div className="pn-cta-row">
            <MagneticButton
              className="pn-cta-cream"
              onClick={() => openWardrobeNewTab("all")}
            >
              <span>Shop Now</span>
              <ArrowRight size={17} />
            </MagneticButton>
            <MagneticButton
              className="pn-cta-brown"
              onClick={handleEnterShop}
            >
              <span>Walk Inside Shop</span>
            </MagneticButton>
          </div>

          <div className="pn-trust-strip" role="list" aria-label="Shopping assurances">
            <span role="listitem">
              <Truck size={15} /> Free Shipping Across India
            </span>
            <span className="pn-trust-sep" aria-hidden="true" />
            <span role="listitem">
              <ShieldCheck size={15} /> Secure Payments
            </span>
            <span className="pn-trust-sep" aria-hidden="true" />
            <span role="listitem">
              <Undo2 size={15} /> Easy Returns
            </span>
          </div>
        </div>
      )}

      {/* Interior Navigation & Mobile-Friendly Category Strip */}
      {scene === "interior" && (
        <div className="pn-interior-hud">
          <div className="pn-mobile-pan-hint" aria-hidden="true">
            ↔ Swipe across racks or tap a collection below
          </div>
          <div className="pn-interior-top-bar">
            <button type="button" className="pn-hud-pill" onClick={handleBackToStreet}>
              <ArrowLeft size={14} /> Back to Street
            </button>
            <span className="pn-hud-hint">
              Hover or tap any clothing rack to explore collections
            </span>
            <MagneticButton
              className="pn-hud-pill primary"
              onClick={() => openWardrobeNewTab("all")}
            >
              Open Full Wardrobe ({products.length}) <ArrowRight size={14} />
            </MagneticButton>
          </div>

          <GlidingTabs
            variant="chips"
            role="navigation"
            ariaLabel="Shop racks"
            className="pn-interior-chip-bar"
            activeId={hoveredZoneId ?? ""}
            onChange={(zoneId) => {
              const found = interiorZones.find((z) => z.id === zoneId);
              if (found) {
                setHoveredZoneId(found.id);
                panToPercent(found.leftPct + found.widthPct / 2);
                handlePickCategory(found.categoryFilter);
              }
            }}
            items={interiorZones.map((zone) => ({
              id: zone.id,
              label: `${zone.title} (${countForZone(zone.categories)})`,
            }))}
          />
        </div>
      )}

      {/* Mobile & Tablet Boutique Menu Drawer */}
      {mobileNavOpen && (
        <div
          className="pn-mobile-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Pehnava Boutique Menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="pn-mobile-drawer">
            <div className="pn-mobile-drawer-head">
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#fff3da" }}>
                <HangerLogoSvg size={22} />
                <span className="pn-brand-word" style={{ fontSize: "1.3rem" }}>
                  Pehnava
                </span>
              </div>
              <button
                type="button"
                className="pn-icon-btn"
                aria-label="Close boutique menu"
                onClick={() => setMobileNavOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="pn-mobile-drawer-body">
              <div className="pn-mobile-drawer-group">
                <button
                  type="button"
                  className={scene === "exterior" ? "active" : ""}
                  onClick={handleBackToStreet}
                >
                  Market Street (Home)
                </button>
                <button
                  type="button"
                  className={scene === "interior" ? "active" : ""}
                  onClick={() => {
                    if (scene === "exterior") handleEnterShop();
                    else setMobileNavOpen(false);
                  }}
                >
                  Walk Inside Shop
                </button>
                <button
                  type="button"
                  className="highlight"
                  onClick={() => openWardrobeNewTab("all")}
                >
                  Open Walk-In Wardrobe ({products.length}) <ArrowRight size={14} />
                </button>
              </div>

              <div className="pn-mobile-drawer-label">Collections</div>
              <div className="pn-mobile-drawer-cats">
                <button type="button" onClick={() => handlePickCategory("all")}>
                  All Outfits ({products.length})
                </button>
                <button type="button" onClick={() => handlePickCategory("party")}>
                  Party Edit ({products.filter((p) => p.occasions.includes("Party")).length})
                </button>
                <button type="button" onClick={() => handlePickCategory("coat")}>
                  Coats &amp; Blazers ({products.filter((p) => p.category === "coat").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("jacket")}>
                  Jackets ({products.filter((p) => p.category === "jacket").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("tshirt")}>
                  T-Shirts ({products.filter((p) => p.category === "tshirt").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("shirt")}>
                  Shirts ({products.filter((p) => p.category === "shirt").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("jeans")}>
                  Jeans ({products.filter((p) => p.category === "jeans").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("trousers")}>
                  Trousers ({products.filter((p) => p.category === "trousers").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("joggers")}>
                  Joggers ({products.filter((p) => p.category === "joggers").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("hoodie")}>
                  Hoodies ({products.filter((p) => p.category === "hoodie").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("sweater")}>
                  Sweaters ({products.filter((p) => p.category === "sweater").length})
                </button>
                <button type="button" onClick={() => handlePickCategory("dress")}>
                  Dresses ({products.filter((p) => p.category === "dress").length})
                </button>
              </div>

              <div className="pn-mobile-drawer-label">Atmosphere &amp; Boutique</div>
              <div className="pn-mobile-drawer-group">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setScene("exterior");
                    setShutterOpen(false);
                    setShutterPlayId((n) => n + 1);
                  }}
                >
                  <RotateCcw size={14} /> Replay Opening Shutter
                </button>
                <div
                  style={{
                    border: "1px solid rgba(214, 174, 104, 0.28)",
                    background: "rgba(255, 244, 224, 0.07)",
                    borderRadius: 11,
                    padding: "8px 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.84rem", fontWeight: 700 }}>
                    {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                    {soundEnabled ? "Sound: Enabled" : "Sound: Muted"}
                  </span>
                  <SquashToggle
                    size="sm"
                    checked={soundEnabled}
                    onChange={(next) => setSoundEnabled(next)}
                    ariaLabel="Toggle sound effects"
                    onIcon={<Volume2 size={10} />}
                    offIcon={<VolumeX size={10} />}
                  />
                </div>
                <div
                  style={{
                    border: "1px solid rgba(214, 174, 104, 0.28)",
                    background: "rgba(255, 244, 224, 0.07)",
                    borderRadius: 11,
                    padding: "8px 12px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.84rem", fontWeight: 700 }}>
                    {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                    {theme === "dark" ? "Theme: Dark" : "Theme: Light"}
                  </span>
                  <SquashToggle
                    size="sm"
                    checked={theme === "dark"}
                    onChange={() => onToggleTheme()}
                    ariaLabel="Toggle light and dark theme"
                    onIcon={<Moon size={10} />}
                    offIcon={<Sun size={10} />}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onOpenAbout();
                  }}
                >
                  About Pehnava
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    onOpenContact();
                  }}
                >
                  Contact &amp; Hours
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
