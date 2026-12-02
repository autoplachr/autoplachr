import type { MetadataRoute } from "next";
import { DEALERSHIP_DIRECTORY } from "../src/data/dealerships";
import { dealerShowroomUrl, DEMO_INVENTORY_ONLY, SEO_BRANDS, SEO_CITIES, SITE_URL, slugifyHr, vehicleSeoPath } from "../src/lib/seo";

import { getPublicCatalog } from "../src/lib/public-catalog";

export const revalidate = 300;

/**
 * Fixed editorial content date. It documents the last content revision; it is never a
 * request-time timestamp, so a rebuild cannot make every URL look freshly modified.
 */
const CONTENT_UPDATED_AT = new Date("2026-11-29");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Only stable editorial/tool/legal routes are indexable while inventory is demo-only.
  // The homepage is kept as the single canonical catalogue entry point; the filterable
  // `/rabljena-vozila` catalogue and every listing, dealer, brand and city route are
  // noindex and therefore omitted instead of being published with a synthetic mtime.
  const coreRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/procjena-cijene`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/ppmv-kalkulator`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/opci-uvjeti`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/politika-privatnosti`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/kolacici`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "yearly", priority: 0.4 },
    { url: `${SITE_URL}/dsa-prijava`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "yearly", priority: 0.4 },
  ];

  if (DEMO_INVENTORY_ONLY) return coreRoutes;

  // With real, sourced inventory the demo-dependent routes become indexable again.
  const vehicles = await getPublicCatalog();
  const brands = new Set(vehicles.map(vehicle => slugifyHr(vehicle.make)));
  const cities = new Set(vehicles.map(vehicle => slugifyHr(vehicle.city)));
  const sellers = new Set(vehicles.filter(vehicle => vehicle.dealer).map(vehicle => vehicle.seller));
  const dealers = new Set(DEALERSHIP_DIRECTORY.filter(dealer => sellers.has(dealer.name)).map(dealer => dealer.slug));
  for (const vehicle of vehicles) {
    if (vehicle.dealer && vehicle.dealershipId && !DEALERSHIP_DIRECTORY.some(dealer => dealer.name === vehicle.seller)) dealers.add(vehicle.dealershipId);
  }

  const catalogueRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/rabljena-vozila`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/autokuce`, lastModified: CONTENT_UPDATED_AT, changeFrequency: "weekly", priority: 0.85 },
  ];

  const brandRoutes: MetadataRoute.Sitemap = SEO_BRANDS.filter(brand => brands.has(brand.slug)).map(brand => ({
    url: `${SITE_URL}/rabljena-vozila/${brand.slug}`,
    lastModified: CONTENT_UPDATED_AT,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const cityRoutes: MetadataRoute.Sitemap = SEO_CITIES.filter(city => cities.has(city.slug)).map(city => ({
    url: `${SITE_URL}/grad/${city.slug}`,
    lastModified: CONTENT_UPDATED_AT,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const listingRoutes: MetadataRoute.Sitemap = vehicles.map(vehicle => ({
    url: `${SITE_URL}${vehicleSeoPath(vehicle)}`,
    lastModified: CONTENT_UPDATED_AT,
    changeFrequency: "weekly",
    priority: 0.75,
  }));

  const dealershipRoutes: MetadataRoute.Sitemap = [...dealers].map(slug => ({
    url: dealerShowroomUrl(slug),
    lastModified: CONTENT_UPDATED_AT,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  // Map by URL keeps the XML unique even if a slug collides across route groups.
  return [...new Map(
    [...coreRoutes, ...catalogueRoutes, ...dealershipRoutes, ...brandRoutes, ...cityRoutes, ...listingRoutes]
      .map(entry => [entry.url, entry]),
  ).values()];
}
