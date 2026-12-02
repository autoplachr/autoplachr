import type { Metadata } from "next";
import { CAR_MAKES, modelFor, modelsFor } from "../data/car-catalog";
import importedListings from "../../data/imported-listings.json";
import type { Vehicle } from "../../app/catalog";
import { DEMO_INVENTORY_ONLY, PRODUCTION_SITE_URL } from "./site-origin";
import { buildVehicleSlug, extractVehicleIdFromParam, isShortIdMatch } from "./vehicle-slug";

// Single gate for SEO output. Defined in the dependency-free site-origin module and
// re-exported here so data modules can use it without an import cycle.
export { DEMO_INVENTORY_ONLY };
// Slug helpers are shared by SSR pages, client navigation and the importer.
export { extractVehicleIdFromParam, isShortIdMatch } from "./vehicle-slug";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || PRODUCTION_SITE_URL).replace(/\/$/, "");
export const SITE_NAME = "AUTOPLAC.HR";

/** Canonical public showroom URL: each verified salon gets its own subdomain. */
export function dealerShowroomUrl(slug: string): string {
  const clean = slugifyDealerName(slug);
  const host = new URL(SITE_URL).hostname.replace(/^www\./, "");
  return `https://${clean}.${host}`;
}

/** Path form stays available for redirects and local preview. */
export function dealerShowroomPath(slug: string): string {
  return `/autokuce/${slugifyDealerName(slug)}`;
}

/**
 * Robots policy shared by every listing/dealer/brand/city page. Demo-dependent pages
 * remain followable so crawlers can reach stable editorial pages, but are not indexed.
 */
export function seoRobots(indexable: boolean): Metadata["robots"] {
  return indexable
    ? {
        index: true,
        follow: true,
        googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
      }
    : { index: false, follow: true };
}

export function slugifyHr(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Croatian legal-entity forms never belong in a public showroom slug/subdomain. */
const LEGAL_FORM_RE = /(?:^|[\s,.·])+(?:d\.?\s*o\.?\s*o\.?|j\.?\s*d\.?\s*o\.?\s*o\.?|obrt(?:[a-zčćšžđ]*)?|vl\.?)(?=$|[\s,.·])/gi;

export function stripLegalForms(input: string): string {
  return input.replace(LEGAL_FORM_RE, " ").replace(/\s+/g, " ").trim();
}

/** Clean showroom slug: "Axial grupa d.o.o." -> "axial-grupa". */
export function slugifyDealerName(input: string): string {
  return slugifyHr(stripLegalForms(input));
}

/** Trailing slugified legal forms ("axial-grupa-d-o-o") that old URLs may carry. */
const LEGAL_SLUG_SUFFIX_RE = /-(?:d-o-o|j-d-o-o|obrt|vl)$/;

export function stripLegalSlugSuffix(slug: string): string {
  return slug.replace(LEGAL_SLUG_SUFFIX_RE, "");
}

/**
 * Vanity showroom host: <slug>.autoplac.hr. Returns the slug when the hostname
 * is a dealer subdomain of the live apex, else null (apex, www, preview hosts).
 */
export function dealerSubdomainSlug(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
  const apex = new URL(SITE_URL).hostname.replace(/^www\./, "");
  if (!apex.includes(".") || !host.endsWith("." + apex)) return null;
  if (host === apex || host === "www." + apex) return null;
  const slug = host.slice(0, -apex.length - 1);
  return /^[a-z0-9-]{2,48}$/.test(slug) ? slug : null;
}

export type SeoBrand = {
  name: string;
  slug: string;
};

export type SeoCity = {
  city: string;
  slug: string;
  county: string;
};

export const SEO_BRANDS: readonly SeoBrand[] = CAR_MAKES.map(name => ({
  name,
  slug: slugifyHr(name),
}));

export const SEO_CITIES: readonly SeoCity[] = [
  { city: "Zagreb", slug: "zagreb", county: "Grad Zagreb" },
  { city: "Split", slug: "split", county: "Splitsko-dalmatinska" },
  { city: "Rijeka", slug: "rijeka", county: "Primorsko-goranska" },
  { city: "Osijek", slug: "osijek", county: "Osječko-baranjska" },
  { city: "Zadar", slug: "zadar", county: "Zadarska" },
  { city: "Pula", slug: "pula", county: "Istarska" },
  { city: "Slavonski Brod", slug: "slavonski-brod", county: "Brodsko-posavska" },
  { city: "Varaždin", slug: "varazdin", county: "Varaždinska" },
  { city: "Šibenik", slug: "sibenik", county: "Šibensko-kninska" },
  { city: "Dubrovnik", slug: "dubrovnik", county: "Dubrovačko-neretvanska" },
  { city: "Karlovac", slug: "karlovac", county: "Karlovačka" },
  { city: "Sisak", slug: "sisak", county: "Sisačko-moslavačka" },
  { city: "Vinkovci", slug: "vinkovci", county: "Vukovarsko-srijemska" },
  { city: "Čakovec", slug: "cakovec", county: "Međimurska" },
  { city: "Koprivnica", slug: "koprivnica", county: "Koprivničko-križevačka" },
  { city: "Bjelovar", slug: "bjelovar", county: "Bjelovarsko-bilogorska" },
];

export const TOP_FOOTER_BRANDS = [
  "BMW",
  "Volkswagen",
  "Audi",
  "Mercedes-Benz",
  "Škoda",
  "Porsche",
  "Toyota",
  "Renault",
  "Peugeot",
  "Hyundai",
  "Tesla",
  "Volvo",
] as const;

export function findBrandBySlug(slug: string): SeoBrand | undefined {
  return SEO_BRANDS.find(b => b.slug === slug);
}

export function findCityBySlug(slug: string): SeoCity | undefined {
  return SEO_CITIES.find(c => c.slug === slug);
}

export function staticCatalogVehicles(): Vehicle[] {
  return [...(importedListings as Vehicle[])];
}

/** Descriptive, human-readable slug for every listing (seed and Supabase), ending in an 8-char id suffix. */
export function vehicleSeoSlug(vehicle: Vehicle): string {
  return buildVehicleSlug({
    id: vehicle.id,
    title: vehicle.title,
    make: vehicle.make,
    model: vehicle.model,
    date: vehicle.date,
  });
}

export const VEHICLE_SEO_SLUGS: ReadonlyMap<string, string> = new Map(
  staticCatalogVehicles().map(vehicle => [vehicle.id, vehicleSeoSlug(vehicle)]),
);

export function vehicleSeoPath(vehicle: Vehicle): string {
  return `/oglas/${vehicleSeoSlug(vehicle)}`;
}

/** Descriptive static URL for known catalog vehicles, `?oglas=` fallback for user-created listings. */
export function vehicleListingPath(id: string): string {
  const slug = VEHICLE_SEO_SLUGS.get(id);
  return slug ? `/oglas/${slug}` : `/oglas/${encodeURIComponent(id)}`;
}

export function findVehicleBySeoSlug(slug: string): Vehicle | undefined {
  return staticCatalogVehicles().find(vehicle => vehicleSeoSlug(vehicle) === slug);
}

/** Resolve an `/oglas/<slug>` pathname back to its vehicle id (SPA + ?oglas= fallback). */
export function isListingUuid(id: string) {
  return /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id);
}

export function vehicleIdFromPath(pathname: string): string | null {
  const match = /^\/oglas\/([^/]+)\/?$/.exec(pathname);
  if (!match) return null;
  let slug = match[1];
  try { slug = decodeURIComponent(slug); } catch { /* keep raw */ }
  if (isListingUuid(slug)) return slug.toLowerCase();
  for (const [id, candidate] of VEHICLE_SEO_SLUGS) {
    if (candidate === slug) return id;
  }
  const shortId = extractVehicleIdFromParam(slug);
  if (shortId) {
    for (const id of VEHICLE_SEO_SLUGS.keys()) {
      if (isShortIdMatch(id, shortId)) return id;
    }
    return shortId;
  }
  return null;
}

export function absoluteImageUrl(src?: string): string {
  if (!src || !/^(?:https?:\/\/|\/[^/])/i.test(src)) return `${SITE_URL}/hero-twilight.webp`;
  if (/^https?:\/\//i.test(src)) return src;
  return `${SITE_URL}${typeof src === "string" && src.startsWith("/") ? src : "/" + String(src)}`;
}

export function popularModelsForBrand(brand: string): string[] {
  return modelsFor(brand, false)
    .filter(m => {
      const fam = modelFor(brand, m);
      return Boolean(fam);
    })
    .slice(0, 6);
}

export type SeoFaqItem = {
  question: string;
  answer: string;
};

export const SEO_FAQS: readonly SeoFaqItem[] = [
  {
    question: "Kako se računa PPMV pri uvozu rabljenog auta iz Njemačke u Hrvatsku?",
    answer:
      "Posebni porez na motorna vozila (PPMV) sastoji se od vrijednosne komponente prema hrvatskoj cijeni novog vozila (umanjenoj za tablicu starosti) i ekološke komponente prema CO₂ emisiji u g/km (WLTP ili NEDC) i vrsti goriva. Električna vozila s 0 g/km CO₂ oslobođena su plaćanja PPMV-a.",
  },
  {
    question: "Koliko košta objava oglasa na AUTOPLAC.HR?",
    answer:
      "Privatni prodavači mogu besplatno objaviti do 2 aktivna oglasa u kalendarskoj godini (0 €). Autokuće i trgovci mogu upravljati neograničenim zalihama vozila i koristiti javnu poddomenu salona.",
  },
  {
    question: "Kako provjeriti stvarne kilometre vozila u RH?",
    answer:
      "Stanje brojila kilometara za vozila registrirana u Hrvatskoj može se potvrditi putem službene potvrde Centra za vozila Hrvatske (CVH) na stanici za tehnički pregled, kao i dodatnom provjerom povijesti po broju šasije (VIN) za uvozna vozila.",
  },
  {
    question: "Kako AUTOPLAC.HR procjenjuje je li cijena vozila odlična ili fer?",
    answer:
      "Naš parametarski algoritam analizira mjesečnu starost vozila, generaciju šasije, snagu motora (kW), vrstu goriva, odstupanje kilometraže od hrvatskog prosjeka, ugrađenu tvorničku opremu, status PDV-a/CVH-a i regionalnu potražnju u RH.",
  },
  {
    question: "Što znači oznaka Na ime kupca u odnosu na Sustav PDV-a (R1)?",
    answer:
      "Oznaka 'Na ime kupca' znači da je prodavač već podmirio davanja ili se prijenos obavlja bez plaćanja upravne pristojbe na prijenos vlasništva. 'Sustav PDV-a (R1)' znači da je vozilo u sustavu PDV-a te pravne osobe i obrtnici mogu ostvariti odbitak pretporeza.",
  },
];
