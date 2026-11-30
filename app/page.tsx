import type { Metadata } from "next";
import Marketplace from "./marketplace";
import { JsonLd } from "../src/components/JsonLd";
import { DEMO_INVENTORY_ONLY, SITE_NAME, SITE_URL, staticCatalogVehicles, vehicleSeoPath } from "../src/lib/seo";
import { getPublicCatalog } from "../src/lib/public-catalog";

// Re-render at most once a minute so the SSR listing count matches the live inventory.
export const revalidate = 60;

// The homepage is the single indexable editorial entry point. `/rabljena-vozila` is the
// noindex filterable catalogue, so this description and canonical are deliberately unique.
export const metadata: Metadata = {
  title: "Rabljena vozila u Hrvatskoj — pregled ponude i cijena",
  description:
    "Pregledajte ponudu rabljenih vozila u Hrvatskoj, usporedite cijene i izračunajte trošarine uvoza. AUTOPLAC.HR je editorialni ulaz u katalog.",
  alternates: { canonical: "/" },
};

export default async function Page() {
  // Same catalog the client would fetch, so hydration starts at the final count (no 38 -> 40 jump).
  const catalog = await getPublicCatalog().catch(() => staticCatalogVehicles());
  /**
   * ItemList count must match emitted entries. Use the same `catalog` source as the
   * visible H1; never slice 12 items while declaring all listings. While inventory is
   * demo-only no listing URLs are published here at all, so the demo catalogue cannot
   * be indexed through the homepage's structured data.
   */
  const listable = DEMO_INVENTORY_ONLY ? [] : catalog;
  const itemList = listable.length
    ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Rabljena vozila u Hrvatskoj",
        numberOfItems: listable.length,
        itemListElement: listable.map((v, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          url: `${SITE_URL}${vehicleSeoPath(v)}`,
          name: v.title,
          image: v.photos[0]?.src,
        })),
      }
    : null;

  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
      inLanguage: "hr",
      potentialAction: {
        "@type": "SearchAction",
        // Canonical search key is `upit` (app/search.ts), not a legacy `?q=`.
        target: `${SITE_URL}/?upit={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "INO-TEH d.o.o. (AUTOPLAC.HR)",
      url: SITE_URL,
      logo: `${SITE_URL}/icon.svg`,
      address: { "@type": "PostalAddress", addressLocality: "Orahovica", addressCountry: "HR" },
    },
    ...(itemList ? [itemList] : []),
  ];

  return (
    <>
      <JsonLd data={structuredData} />
      <Marketplace initialVehicles={catalog} />
    </>
  );
}
