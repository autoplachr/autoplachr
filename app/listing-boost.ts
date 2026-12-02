import { marketValuation, type Vehicle } from "./catalog";

/** Active 2026 launch charter. Prices are locked and include no hidden fees. */
export const B2B_TRIAL_OFFER = "Prvih 40 partnerskih autokuća: 30 dana besplatne B2B probe uz besplatnu migraciju postojećeg lagera i neograničene crno-bijele A4 cjenike za staklo s QR kodom.";
export const B2B_FOUNDING_PRICE = "490 €/god. (ekvivalent ~40 €/mj., zaključana cijena bez skrivenih naknada)";
export const B2B_SYNC_PRICE = "250 € jednokratno za opcionalnu XML/Web automatsku sinkronizaciju lagera";
export const B2B_FOUNDER_OFFER = `${B2B_TRIAL_OFFER} Founding Partner godišnji paket: ${B2B_FOUNDING_PRICE}. ${B2B_SYNC_PRICE}. Privatni prodavači: 0 € zauvijek.`;

/** Displayed B2B charter. The id is an existing Supabase tier, so no migration is needed. */
export const B2B_PACKAGES = [
  {
    id: "pro" as const,
    name: "Founding Partner",
    priceEur: 490,
    priceLabel: "490 €/god.",
    desc: "~40 €/mj. · zaključana cijena bez skrivenih naknada. Uključuje 30 dana besplatne probe za prvih 40 salona, migraciju lagera i neograničene A4 cjenike za staklo s QR kodom.",
  },
] as const;

/** Private seller post-publish highlight upsells (promo: 0 €). */
export const boostPlans = {
  boost_72h: { name: "Istakni 72h", price: 2.9, description: "Prioritet u gornjem redu i pretrazi 3 dana." },
  top_7d: { name: "Istaknuto 7 dana", price: 6.9, description: "Najviši prioritet u gornjem redu 7 dana." },
  fast_sale: { name: "Paket Brza prodaja", price: 9.9, description: "Istaknuto na naslovnici 7 dana + automatski skok na vrh." },
  bump: { name: "Skok na vrh", price: 2.5, description: "Kratki skok na vrh oglasnika (2 sata)." },
} as const;

/** Test account: OIB of eleven ones bypasses every photo limit for QA uploads. */
export const TEST_OIB = "11111111111";
export const PRIVATE_PHOTO_LIMIT = 6;

/** One-time 5 € add-on for private sellers: more photos + one free highlight. */
export const PHOTO_PACK = {
  id: "photo_pack" as const,
  name: "Paket fotografija",
  price: 5,
  photos: 24,
  freeBoost: "Istakni 72h",
  description: `Do ${24} fotografija po oglasu + 1 besplatni boost (Istakni 72h). Jednokratno, ${5} €.`,
} as const;

/**
 * Photo ceiling for the publish form. Test OIB and dealers with a paid B2B
 * package get no limit; private sellers get 6, or 24 with the 5 € photo pack.
 */
export function photoLimitFor(contact: { oib?: string; type?: string; subscriptionTier?: string }, photoPack?: boolean): number {
  if (contact.oib === TEST_OIB) return Number.POSITIVE_INFINITY;
  if (contact.type === "dealer" && contact.subscriptionTier && contact.subscriptionTier !== "starter") return Number.POSITIVE_INFINITY;
  if (photoPack) return PHOTO_PACK.photos;
  return contact.type === "dealer" ? 20 : PRIVATE_PHOTO_LIMIT;
}

export type PaidBoostTier = keyof typeof boostPlans;
export type BoostTier = PaidBoostTier | "none";

export function hasActiveBoost(vehicle: Vehicle, now = Date.now()) {
  if (vehicle.isBoosted === undefined) return (vehicle.boostedUntil ?? 0) * 1000 > now;
  return vehicle.isBoosted && (vehicle.boostExpiresAt == null || Date.parse(vehicle.boostExpiresAt) > now);
}

/** Tier 1: top_7d / fast_sale. Tier 2: boost_72h / bump. Tier 3: organic (0). */
export function boostTierRank(vehicle: Vehicle, now = Date.now()): number {
  if (!hasActiveBoost(vehicle, now)) return 0;
  const tier = vehicle.boostTier ?? "none";
  if (tier === "top_7d" || tier === "fast_sale") return 2;
  if (tier === "boost_72h" || tier === "bump") return 1;
  return 1;
}

export function boostPriority(vehicle: Vehicle, now: number) {
  return boostTierRank(vehicle, now);
}

type Ranked = { vehicle: Vehicle; valuation: ReturnType<typeof marketValuation>; priority: number; photos: number; listedAt: number };

/**
 * Top rail: paid highlights first (top_7d > boost_72h/bump), then clean organic
 * fill up to 12 cards. Anti-monopoly caps the first four cards at 2 per seller;
 * all remaining highlights still rotate into the rail afterwards.
 */
export function getTopFeaturedListings(vehicles: readonly Vehicle[], now = Date.now()) {
  const rank = (vehicle: Vehicle): Ranked => ({
    vehicle,
    valuation: marketValuation(vehicle),
    priority: boostTierRank(vehicle, now),
    photos: vehicle.photos.length,
    listedAt: Date.parse(vehicle.listedAt ?? "") || 0,
  });
  const paid = vehicles.filter(v => boostTierRank(v, now) > 0).map(rank).sort((a, b) =>
    b.priority - a.priority || b.listedAt - a.listedAt || a.vehicle.id.localeCompare(b.vehicle.id));
  const organic = vehicles.filter(v => boostTierRank(v, now) === 0 && v.photos.length >= 4).map(rank).sort((a, b) =>
    b.listedAt - a.listedAt || b.photos - a.photos || a.vehicle.id.localeCompare(b.vehicle.id));

  const perSeller = new Map<string, number>();
  const head: Ranked[] = [];
  const tail: Ranked[] = [];
  // The same car re-published (or listed twice) must appear once: match on
  // normalised title + mileage, or seller + model + mileage. Paid entries win.
  const seen = new Set<string>();
  const normalise = (text: string) => text.toLocaleLowerCase("hr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  for (const entry of [...paid, ...organic]) {
    const { vehicle } = entry;
    const keys = [
      "title:" + normalise(vehicle.title) + "|" + vehicle.km,
      "seller:" + normalise(vehicle.seller || vehicle.dealershipId || "") + "|" + normalise(vehicle.make + " " + vehicle.model) + "|" + vehicle.km,
    ];
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    const key = entry.vehicle.dealershipId || `seller:${entry.vehicle.seller || entry.vehicle.id}`;
    const used = perSeller.get(key) ?? 0;
    if (head.length < 4 && used < 2) {
      head.push(entry);
      perSeller.set(key, used + 1);
    } else {
      tail.push(entry);
    }
  }
  return [...head, ...tail].slice(0, 12).map(entry => ({
    ...entry,
    bucket: entry.priority > 0 ? (entry.priority === 2 ? 0 : 1) : 2,
  }));
}

const normaliseKey = (text: string) => text.toLocaleLowerCase("hr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Keep the first occurrence of each physical car. A re-published or doubly imported
 * listing matches on normalised title + mileage, or seller + make/model + mileage.
 * Input order is preserved, so call it after sorting.
 */
export function dedupeListings(vehicles: readonly Vehicle[]): Vehicle[] {
  const seen = new Set<string>();
  const unique: Vehicle[] = [];
  for (const vehicle of vehicles) {
    const seller = normaliseKey(vehicle.seller || vehicle.dealershipId || "");
    const keys = [
      "id:" + vehicle.id,
      "title:" + normaliseKey(vehicle.title) + "|" + vehicle.km,
      ...(seller ? ["seller:" + seller + "|" + normaliseKey(vehicle.make + " " + vehicle.model) + "|" + vehicle.km] : []),
    ];
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    unique.push(vehicle);
  }
  return unique;
}
