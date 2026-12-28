"use client";

import React from "react";
import { Menu, Moon, Search, ShoppingBag, Sun, X } from "lucide-react";
import { AuthUser } from "@/types/truefit";

interface NavbarProps {
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSubmitSearch: (e: React.FormEvent) => void;
  onClearSearch: () => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  cartCount: number;
  authUser: AuthUser | null;
  onToggleMobileSidebar?: () => void;
  onOpenAuth: () => void;
  onOpenCart: () => void;
}

function GoogleGIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export default function Navbar({
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  onClearSearch,
  theme,
  onToggleTheme,
  cartCount,
  authUser,
  onToggleMobileSidebar,
  onOpenAuth,
  onOpenCart,
}: NavbarProps) {
  return (
    <header className="tf-nav">
      <div className="tf-nav-inner">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {onToggleMobileSidebar && (
            <button
              type="button"
              className="tf-mobile-menu-btn"
              aria-label="Open category sidebar"
              onClick={onToggleMobileSidebar}
            >
              <Menu size={18} />
            </button>
          )}

          <a href="/" className="tf-brand" style={{ textDecoration: "none" }}>
            <span className="tf-brand-dot" />
            <span>TrueFit 3D</span>
          </a>
        </div>

        {/* Search Bar + Search Button */}
        <form className="tf-search-form" onSubmit={onSubmitSearch} role="search" aria-label="Search clothing">
          <div className="tf-search-input-wrap">
            <Search
              size={15}
              style={{ position: "absolute", left: 13, color: "var(--muted)", pointerEvents: "none" }}
            />
            <input
              type="search"
              className="tf-search-input"
              placeholder="Search coat for men, dress for women, jeans, shirts…"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={onClearSearch}
                style={{
                  position: "absolute",
                  right: 10,
                  border: "none",
                  background: "transparent",
                  color: "var(--muted)",
                  display: "inline-flex",
                  padding: 2,
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="tf-search-btn">
            <Search size={14} />
            Search
          </button>
        </form>

        {/* Top-Right Corner: Dark Mode Toggle, Shopping Bag & Google Sign-In */}
        <div className="tf-nav-actions">
          <button
            type="button"
            className="tf-action-chip"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>

          <button
            type="button"
            className="tf-action-chip"
            onClick={onOpenCart}
          >
            <ShoppingBag size={14} />
            Bag ({cartCount})
          </button>

          <button
            type="button"
            className="tf-google-signin-btn"
            onClick={onOpenAuth}
            aria-label={authUser ? `Signed in as ${authUser.name}` : "Sign in with Google"}
          >
            {authUser ? (
              <>
                {authUser.avatarUrl ? (
                  <img
                    src={authUser.avatarUrl}
                    alt={authUser.name}
                    style={{ width: 20, height: 20, borderRadius: 99, objectFit: "cover" }}
                  />
                ) : (
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 99,
                      background: "var(--accent)",
                      color: "var(--accent-contrast)",
                      fontSize: "0.7rem",
                      fontWeight: 800,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {authUser.name.charAt(0).toUpperCase()}
                  </span>
                )}
                <span>{authUser.name}</span>
              </>
            ) : (
              <>
                <GoogleGIcon />
                <span>Sign in with Google</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
