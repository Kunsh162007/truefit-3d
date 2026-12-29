"use client";

import React, { useState } from "react";
import { Clock, Menu, Moon, Search, ShoppingBag, Sun, X } from "lucide-react";
import OriginAwareMenu from "@/components/micro/OriginAwareMenu";
import SquashToggle from "@/components/micro/SquashToggle";
import { AuthUser } from "@/types/truefit";

interface NavbarProps {
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  onSubmitSearch: (e: React.FormEvent) => void;
  onClearSearch: () => void;
  recentSearches?: string[];
  onSelectRecentSearch?: (q: string) => void;
  onClearRecentSearches?: () => void;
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
  recentSearches = [],
  onSelectRecentSearch,
  onClearRecentSearches,
  theme,
  onToggleTheme,
  cartCount,
  authUser,
  onToggleMobileSidebar,
  onOpenAuth,
  onOpenCart,
}: NavbarProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const showRecentDropdown = Boolean(authUser && searchFocused && recentSearches.length > 0);
  return (
    <header className="tf-nav">
      <div className="tf-nav-inner">
        <div className="tf-nav-brand-group" style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
            <svg
              width="24"
              height="18"
              viewBox="0 0 42 30"
              fill="none"
              aria-hidden="true"
              style={{ color: "var(--terracotta)", flexShrink: 0 }}
            >
              <path
                d="M21 8.5C21 6.5 23.2 5.2 24.4 3.8C25.5 2.5 24.6 1 22.3 1C20.2 1 18.8 2.2 18.7 3.7"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <path
                d="M21 8.5L3.6 21.8C2.1 22.9 2.9 25.4 4.8 25.4H37.2C39.1 25.4 39.9 22.9 38.4 21.8L21 8.5Z"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
            </svg>
            <span style={{ fontFamily: "var(--font-pehnava-serif), Georgia, serif", fontSize: "1.35rem", letterSpacing: "0.02em" }}>
              Pehnava
            </span>
          </a>
        </div>

        {/* Search Bar + Search Button (#1 Search Expand + #5 Origin-Aware Recent Dropdown) */}
        <form
          className={`tf-search-form ${searchQuery.trim() ? "has-query" : ""}`}
          onSubmit={(e) => {
            setSearchFocused(false);
            onSubmitSearch(e);
          }}
          role="search"
          aria-label="Search clothing"
          style={{ position: "relative" }}
        >
          <div className="tf-search-input-wrap" style={{ position: "relative" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: 13, color: "var(--muted)", pointerEvents: "none" }}
            />
            <input
              type="search"
              className="tf-search-input"
              placeholder="Search coat for men, dress for women, jeans, shirts…"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                setTimeout(() => setSearchFocused(false), 160);
              }}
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
            <OriginAwareMenu
              open={showRecentDropdown}
              origin="top left"
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: 0,
                right: 0,
                zIndex: 60,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                boxShadow: "0 10px 28px var(--shadow-soft)",
                padding: 6,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "4px 8px 6px",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  color: "var(--muted)",
                }}
              >
                <span>Recent searches</span>
                {onClearRecentSearches && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onClearRecentSearches();
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "var(--ink-soft)",
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              {recentSearches.map((q) => (
                <button
                  key={q}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSearchFocused(false);
                    onSelectRecentSearch?.(q);
                  }}
                  style={{
                    width: "100%",
                    border: "none",
                    background: "transparent",
                    color: "var(--ink)",
                    borderRadius: 8,
                    padding: "7px 8px",
                    fontSize: "0.82rem",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <Clock size={13} style={{ color: "var(--muted)", flexShrink: 0 }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {q}
                  </span>
                </button>
              ))}
            </OriginAwareMenu>
          </div>
          <button type="submit" className="tf-search-btn">
            <Search size={14} />
            Search
          </button>
        </form>

        {/* Top-Right Corner: Squash Dark Mode Toggle, Shopping Bag & Google Sign-In */}
        <div className="tf-nav-actions">
          <div className="tf-action-chip tf-nav-theme-btn" style={{ padding: "4px 9px" }}>
            <SquashToggle
              size="sm"
              checked={theme === "dark"}
              onChange={() => onToggleTheme()}
              ariaLabel={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              onIcon={<Moon size={10} />}
              offIcon={<Sun size={10} />}
              label={<span className="tf-theme-label">{theme === "dark" ? "Dark" : "Light"}</span>}
            />
          </div>

          <button
            type="button"
            className="tf-action-chip tf-nav-bag-btn"
            onClick={onOpenCart}
          >
            <ShoppingBag size={14} />
            <span>Bag ({cartCount})</span>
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
                <span className="tf-signin-label">{authUser.name}</span>
              </>
            ) : (
              <>
                <GoogleGIcon />
                <span className="tf-signin-label">Sign in with Google</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
