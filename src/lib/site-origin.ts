/**
 * Single source of truth for auth/build redirect URLs.
 *
 * Production always resolves to the canonical public origin. Only an explicit
 * localhost / 127.0.0.1 page uses its own origin, so confirmation emails and
 * OAuth callbacks can never fall back to a preview domain.
 */
export const PRODUCTION_SITE_URL = "https://autoplac.hr";

/**
 * Single truthfulness gate for SEO and directory data. Kept here (a dependency-free
 * module) so data modules can consume it without creating an import cycle with seo.ts.
 *
 * All published listings currently come from local demo seeds and
 * `data/imported-listings.json` is empty. While true, inventory-dependent pages are
 * crawlable but not indexable, demo URLs stay out of the sitemap, no price/availability/
 * contact facts are emitted in structured data, and placeholder dealer contacts are blank.
 * Flip to false only when real, sourced inventory and verified contacts exist.
 */
export const DEMO_INVENTORY_ONLY = true;

export function getSiteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return origin;
  }
  return (configured || PRODUCTION_SITE_URL).replace(/\/+$/, "");
}

export function getAuthCallbackUrl(): string {
  return `${getSiteOrigin()}/auth/callback`;
}
