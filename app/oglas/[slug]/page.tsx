import { notFound, permanentRedirect } from "next/navigation";
import { getPublicListing, getPublicCatalog } from "../../../src/lib/public-catalog";
import type { Metadata } from "next";
import Marketplace from "../../marketplace";
import { euro, registered, type Vehicle } from "../../catalog";
import type { OwnedListing } from "../../account-api";
import { JsonLd } from "../../../src/components/JsonLd";
import {
  absoluteImageUrl,
  DEMO_INVENTORY_ONLY,
  findVehicleBySeoSlug,
  isListingUuid,
  extractVehicleIdFromParam,
  isShortIdMatch,
  seoRobots,
  SITE_NAME,
  SITE_URL,
  slugifyHr,
  staticCatalogVehicles,
  vehicleSeoSlug,
} from "../../../src/lib/seo";

type Props = { params: Promise<{ slug: string }> };


export async function generateStaticParams() {
  // Static export cannot render unknown slugs at request time. Pre-render all
  // static catalog slugs plus every live listing that loads successfully.
  const live = await getPublicCatalog();
  const liveListings = (await Promise.all(
    [...new Set(live.filter(vehicle => isListingUuid(vehicle.id)).map(vehicle => vehicle.id))]
      .map(id => getPublicListing(id).catch(() => null)),
  )).filter((vehicle): vehicle is OwnedListing => Boolean(vehicle));
  const slugs = [...new Set([...staticCatalogVehicles(), ...liveListings].map(vehicle => vehicleSeoSlug(vehicle)))];
  // Next 15 static export needs at least one param for a dynamic route. With an empty
  // catalogue this placeholder renders the honest "Oglas nije dostupan" 404 page.
  return (slugs.length ? slugs : ["nema-oglasa"]).map(slug => ({ slug }));
}

/** Resolve any accepted URL form (seed slug, readable short-id slug, full UUID) to a listing. */
async function resolveListing(slug: string): Promise<Vehicle | undefined> {
  const seed = findVehicleBySeoSlug(slug);
  if (seed) return seed;
  const exact = await getPublicListing(slug);
  if (exact) return exact;
  const shortId = extractVehicleIdFromParam(slug);
  if (!shortId) return undefined;
  const catalog = await getPublicCatalog();
  return catalog.find(v => isShortIdMatch(v.id, shortId));
}

function carJsonLd(vehicle: Vehicle, slug: string) {
  const url = `${SITE_URL}/oglas/${slug}`;
  const image = absoluteImageUrl(vehicle.photos[0]?.src || vehicle.photos[0]?.backup);
  return [
    {
      "@context": "https://schema.org",
      "@type": ["Vehicle", "Car"],
      name: vehicle.title,
      url,
      image: vehicle.photos.map(photo => absoluteImageUrl(photo.src || photo.backup)).filter(Boolean),
      brand: { "@type": "Brand", name: vehicle.make },
      model: vehicle.model,
      vehicleModelDate: vehicle.date.slice(0, 4),
      mileageFromOdometer: {
        "@type": "QuantitativeValue",
        value: vehicle.km,
        unitCode: "KMT",
      },
      fuelType: vehicle.fuel,
      vehicleTransmission: vehicle.gear,
      driveWheelConfiguration: vehicle.drive,
      vehicleEngine: {
        "@type": "EngineSpecification",
        enginePower: {
          "@type": "QuantitativeValue",
          value: vehicle.kw,
          unitCode: "KWT",
        },
        ...(vehicle.cc > 0
          ? {
              engineDisplacement: {
                "@type": "QuantitativeValue",
                value: vehicle.cc,
                unitCode: "CMQ",
              },
            }
          : {}),
      },
      ...(vehicle.color ? { color: vehicle.color } : {}),
      itemCondition: "https://schema.org/UsedCondition",
      // Demo inventory has no sourced price, stock status or seller offer. Never
      // publish an Offer (price/availability/seller) while the gate is on.
      ...(DEMO_INVENTORY_ONLY
        ? {}
        : {
            offers: {
              "@type": "Offer",
              priceCurrency: "EUR",
              price: vehicle.price,
              availability: "https://schema.org/InStock",
              itemCondition: "https://schema.org/UsedCondition",
              url,
              seller: {
                "@type": vehicle.dealer ? "AutoDealer" : "Person",
                name: vehicle.seller || "Privatni prodavač",
              },
            },
          }),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Početna", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Rabljena vozila", item: `${SITE_URL}/rabljena-vozila` },
        {
          "@type": "ListItem",
          position: 3,
          name: vehicle.make,
          item: `${SITE_URL}/rabljena-vozila/${slugifyHr(vehicle.make)}`,
        },
        { "@type": "ListItem", position: 4, name: vehicle.model, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: `${vehicle.title} | ${SITE_NAME}`,
      url,
      image,
      inLanguage: "hr",
      isPartOf: { "@type": "WebSite", name: SITE_NAME, url: SITE_URL },
    },
  ];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const vehicle = await resolveListing(slug);
  if (!vehicle) return { title: "Oglas nije dostupan" };

  const title = `${vehicle.title} (${registered(vehicle.date)}) • ${euro(vehicle.price)}`;
  const description = `${vehicle.title}, ${registered(vehicle.date)}, ${vehicle.km.toLocaleString("hr-HR")} km, ${vehicle.kw} kW, ${vehicle.fuel}, ${vehicle.gear}, ${vehicle.city}. Provjerite tržišnu cijenu, povijest vozila i kontakt prodavača na AUTOPLAC.HR.`;
  const image = absoluteImageUrl(vehicle.photos[0]?.src || vehicle.photos[0]?.backup);
  const canonical = `/oglas/${vehicleSeoSlug(vehicle)}`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: seoRobots(!DEMO_INVENTORY_ONLY),
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: SITE_NAME,
      locale: "hr_HR",
      type: "website",
      images: [{ url: image, width: 1280, height: 800, alt: vehicle.title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function VehicleListingPage({ params }: Props) {
  const { slug } = await params;
  const vehicle = await resolveListing(slug);
  if (!vehicle) notFound();
  const canonicalSlug = vehicleSeoSlug(vehicle);
  // Normalise raw UUID and any other non-canonical URL form to the readable slug.
  if (slug !== canonicalSlug) permanentRedirect(`/oglas/${canonicalSlug}`);
  return (
    <>
      <JsonLd data={carJsonLd(vehicle, vehicleSeoSlug(vehicle))} />
      <Marketplace initialPath={`/oglas/${canonicalSlug}`} initialDetailId={vehicle.id} initialVehicles={[vehicle]} />
    </>
  );
}
