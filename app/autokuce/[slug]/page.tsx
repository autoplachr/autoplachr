import { notFound } from "next/navigation";
import { getPublicDealer, getPublicDealerProfile } from "../../../src/lib/public-catalog";
import type { Metadata } from "next";
import Marketplace from "../../marketplace";
import { JsonLd } from "../../../src/components/JsonLd";
import { DEALERSHIP_DIRECTORY, findDealershipBySlug } from "../../../src/data/dealerships";
import { dealerShowroomUrl, DEMO_INVENTORY_ONLY, seoRobots, SITE_NAME, SITE_URL } from "../../../src/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  const slugs = DEALERSHIP_DIRECTORY.map(d => ({ slug: d.slug }));
  // Static export needs at least one param; with no verified dealers this renders a 404.
  return slugs.length ? slugs : [{ slug: "nema-autokuca" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const dealer = findDealershipBySlug(slug);
  const profile = dealer ? undefined : await getPublicDealerProfile(slug);
  if (!dealer && !profile) {
    const [vehicle] = await getPublicDealer(slug);
    if (!vehicle) return { title: "Autokuća nije pronađena" };
    const title = vehicle.seller;
    const description = `Aktivni oglasi i kontakt autokuće ${vehicle.seller} u gradu ${vehicle.city}.`;
    const canonical = dealerShowroomUrl(slug);
    return {
      title,
      description,
      alternates: { canonical },
      robots: seoRobots(!DEMO_INVENTORY_ONLY),
      openGraph: { title, description, url: canonical, images: [] },
    };
  }

  const name = dealer?.name ?? profile?.name ?? "Autokuća";
  const city = dealer?.city ?? profile?.city ?? "";
  const description = dealer
    ? `${dealer.name}, ${dealer.address}. ${dealer.description}`
    : `${name}${city ? `, ${city}` : ""}. Pregledajte aktivnu ponudu vozila i kontaktirajte salon.`;
  const title = `${name}${city ? ` (${city})` : ""} — Ponuda vozila i kontakt`;
  const canonical = dealerShowroomUrl(dealer?.slug ?? profile?.slug ?? slug);
  return {
    title,
    description,
    alternates: { canonical },
    robots: seoRobots(!DEMO_INVENTORY_ONLY),
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: canonical,
      locale: "hr_HR",
      type: "website",
      images: [dealer?.bannerImage ?? profile?.bannerUrl ?? undefined].filter(Boolean) as string[],
    },
  };
}

export default async function DealershipShowroomPage({ params }: Props) {
  const { slug } = await params;
  const dealer = findDealershipBySlug(slug);
  const profile = dealer ? undefined : await getPublicDealerProfile(slug);
  const stock = dealer ? [] : await getPublicDealer(slug);
  if (!dealer && !profile && !stock.length) notFound();
  const name = dealer?.name ?? profile?.name ?? stock[0]?.seller ?? "Autokuća";
  const canonical = dealerShowroomUrl(dealer?.slug ?? profile?.slug ?? slug);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AutoDealer",
    name,
    url: canonical,
    image: profile?.bannerUrl ?? dealer?.bannerImage ?? undefined,
    ...(profile?.verified && profile.phone ? { telephone: profile.phone } : {}),
    ...(profile?.verified && profile.email ? { email: profile.email } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: dealer?.address ?? profile?.address ?? stock[0]?.sellerAddress ?? undefined,
      addressLocality: dealer?.city ?? profile?.city ?? stock[0]?.city ?? undefined,
      addressCountry: "HR",
    },
  };

  return <>
    <JsonLd data={jsonLd} />
    <Marketplace
      initialPath={`/autokuce/${slug}`}
      initialVehicles={stock.slice(0, 24)}
      initialDealerId={profile?.userId ?? stock[0]?.dealershipId ?? null}
      initialDealerProfile={profile ?? null}
    />
  </>;
}
