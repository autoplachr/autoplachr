import { connection } from "next/server";
import { getPublicFacet } from "../../../../src/lib/public-catalog";
import type { Metadata } from "next";
import Link from "next/link";
import Marketplace from "../../../marketplace";
import { JsonLd } from "../../../../src/components/JsonLd";
import {
  DEMO_INVENTORY_ONLY,
  findCityBySlug,
  seoRobots,
  SEO_CITIES,
  SITE_NAME,
  SITE_URL,
  slugifyHr,
  vehicleSeoPath,
} from "../../../../src/lib/seo";

type Props = { params: Promise<{ citySlug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return SEO_CITIES.map(c => ({ citySlug: c.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { citySlug } = await params;
  const city = findCityBySlug(citySlug);
  if (!city) return { title: "Rabljena vozila po gradovima" };

  const title = `Rabljena vozila ${city.city} (${city.county}) — Oglasi i tržišne cijene`;
  const description = `Pronađite rabljena vozila u gradu ${city.city} i županiji ${city.county}. Usporedite cijene, autokuće i kilometre na AUTOPLAC.HR.`;
  return {
    title,
    description,
    alternates: { canonical: `/grad/${city.slug}` },
    robots: seoRobots(!DEMO_INVENTORY_ONLY),
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: `${SITE_URL}/grad/${city.slug}`,
      locale: "hr_HR",
      type: "website",
      images: ["/hero-twilight.webp"],
    },
  };
}

export default async function CitySeoPage({ params }: Props) {
  const { citySlug } = await params;
  const cityInfo = findCityBySlug(citySlug);
  const cityName = cityInfo?.city ?? citySlug;
  const countyName = cityInfo?.county ?? "";
  if (process.env.AUTOPLAC_STATIC_EXPORT !== "1") await connection();
  const matching = await getPublicFacet("city", cityName);
  // Demo prices and demo listing URLs are never published in structured data. The
  // visible grid uses this same slice, so its count and the ItemList cannot diverge.
  const displayed = DEMO_INVENTORY_ONLY ? [] : matching.filter(vehicle => !vehicle.demo).slice(-24);

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Početna", item: SITE_URL },
        {
          "@type": "ListItem",
          position: 2,
          name: `Rabljena vozila ${cityName}`,
          item: `${SITE_URL}/grad/${citySlug}`,
        },
      ],
    },
    ...(displayed.length
      ? [{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: `Rabljena vozila ${cityName}`,
          numberOfItems: displayed.length,
          itemListElement: displayed.map((v, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            url: `${SITE_URL}${vehicleSeoPath(v)}`,
            name: v.title,
          })),
        }]
      : []),
  ];

  const seoBanner = (
    <nav className="mx-auto max-w-6xl px-4 pt-6 text-[12.5px] text-[var(--ap-text-2)]" aria-label="Putanja">
      <Link href="/" className="hover:underline">Početna</Link>
      <span aria-hidden="true"> / </span>
      <span>Rabljena vozila</span>
      <span aria-hidden="true"> / </span>
      <strong className="text-[var(--ap-ink)]">{cityName}</strong>
    </nav>
  );

  return (
    <>
      <JsonLd data={jsonLd} />
      <Marketplace
        initialPath={`/grad/${citySlug}`}
        initialVehicles={displayed}
        initialSearchOverride={{ grad: countyName || cityName }}
        skipHero
        seoHeader={seoBanner}
      />
    </>
  );
}
