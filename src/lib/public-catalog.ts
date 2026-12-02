import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { isListingUuid, staticCatalogVehicles } from "./seo";
import { extractVehicleIdFromParam } from "./vehicle-slug";
import { mapListingRow } from "./supabase/listing-row";

function publicDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (process.env.AUTOPLAC_STATIC_EXPORT === "1" || !url || !key) return;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // ISR instead of no-store: the public catalogue query is cached for 60 s
    // (tag "listings"), so `/` and `/rabljena-vozila` render from the edge cache
    // instead of paying a Supabase round trip per request. `revalidateTag("listings")`
    // (publish/delete/import + /api/revalidate-listings) invalidates early; the
    // 6 s abort signal still guards fresh (uncached) fetches — Next drops it on
    // background revalidations.
    global: { fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 60, tags: ["listings"] }, signal: AbortSignal.timeout(6000) }) },
  });
}

async function mapPublicListings(db: SupabaseClient, rows: Record<string, unknown>[]) {
  if (!rows.length) return [];
  const { data, error } = await db.rpc("public_listing_sellers", { listing_ids: rows.map(row => row.id) });
  if (error) console.error("public listing sellers", error.code);
  const sellers = new Map<string, Record<string, unknown>>((data ?? []).map((seller: Record<string, unknown>) => [String(seller.listing_id), seller]));
  return rows.map(row => mapListingRow(row, sellers.get(String(row.id))));
}

export const getPublicListing = cache(async (id: string) => {
  const db = publicDb();
  if (!db) return;
  // The Postgres `id` column is uuid, so an SEO slug (e.g. bmw-serija-3-…-8a6fff46)
  // must never reach `.eq("id", …)` — PostgREST rejects it with 22P02 (invalid
  // uuid syntax). Full UUIDs query exactly; slug prefixes resolve through a
  // native uuid range query (no cast, no RPC), matching exactly one id block.
  const isUuid = isListingUuid(id);
  const prefix = isUuid ? null : extractVehicleIdFromParam(id);
  if (!isUuid && !(prefix && /^[a-f\d]{8}$/.test(prefix))) return;
  try {
    let query = db.from("listings").select("*").eq("status", "active");
    if (isUuid) {
      const single = await query.eq("id", id).maybeSingle();
      if (single.error) {
        console.error("public listing", id, single.error.code);
        return;
      }
      return (await mapPublicListings(db, single.data ? [single.data] : []))[0];
    }
    const range = await query
      .gte("id", `${prefix}-0000-0000-0000-000000000000`)
      .lte("id", `${prefix}-ffff-ffff-ffff-ffffffffffff`)
      .order("created_at", { ascending: false })
      .limit(2);
    if (range.error) {
      console.error("public listing prefix", prefix, range.error.code);
      return;
    }
    return (await mapPublicListings(db, range.data?.slice(0, 1) ?? []))[0];
  } catch (cause) {
    // A transient Supabase/network failure must render a clean 404, never a 500.
    console.error("public listing load failed", id, cause instanceof Error ? cause.message : cause);
    return;
  }
});

export const getPublicCatalog = cache(async () => {
  const seeds = staticCatalogVehicles();
  const db = publicDb();
  if (!db) return seeds;
  const live = [];
  const size = 200;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await db.from("listings").select("*").eq("status", "active")
      .order("created_at", { ascending: false }).order("id").range(offset, offset + size - 1);
    if (error) {
      console.error("public catalog", error.code);
      break;
    }
    live.push(...await mapPublicListings(db, data));
    if (data.length < size) break;
  }
  const combined = new Map([...seeds, ...live].map(vehicle => [vehicle.id, vehicle]));
  return [...combined.values()];
});

export type PublicDealerProfile = {
  userId: string; slug: string; name: string; city: string | null; address: string | null;
  phone: string | null; email: string | null; description: string | null;
  logoUrl: string | null; bannerUrl: string | null; verified: boolean; workingHours: unknown;
};

/** Profiles stay private under RLS; the narrow RPC publishes only showroom fields. */
export const getPublicDealerProfile = cache(async (slug: string): Promise<PublicDealerProfile | undefined> => {
  const db = publicDb();
  if (!db) return undefined;
  try {
    const { data, error } = await db.rpc("public_dealer_by_subdomain", { p_slug: slug });
    if (error || !Array.isArray(data) || !data.length) return undefined;
    const row = data[0] as Record<string, unknown>;
    return {
      userId: String(row.user_id), slug: String(row.slug ?? slug), name: String(row.name ?? "Autokuća"),
      city: row.city ? String(row.city) : null, address: row.address ? String(row.address) : null,
      phone: row.phone ? String(row.phone) : null, email: row.email ? String(row.email) : null,
      description: row.description ? String(row.description) : null,
      logoUrl: row.logo_url ? String(row.logo_url) : null,
      bannerUrl: row.banner_url ? String(row.banner_url) : null,
      verified: row.verified === true, workingHours: row.working_hours,
    };
  } catch {
    return undefined;
  }
});

export const getPublicDealer = cache(async (id: string) => {
  const db = publicDb();
  if (!db) return [];
  let userId = id;
  if (!isListingUuid(id)) {
    const profile = await getPublicDealerProfile(id);
    if (profile) userId = profile.userId;
    else {
      // Backwards compatibility while 019 is not applied: owner-only read may still work.
      try {
        const { data: legacy, error: legacyError } = await db.from("profiles")
          .select("id").eq("subdomain", id).eq("account_type", "dealer").maybeSingle();
        if (legacyError || !legacy) return [];
        userId = String(legacy.id);
      } catch {
        return [];
      }
    }
  }
  try {
    const { data, error } = await db.from("listings").select("*").eq("status", "active")
      .eq("user_id", userId).order("created_at", { ascending: false });
    if (error) {
      console.error("public dealer listings", id, error.code);
      return [];
    }
    return (await mapPublicListings(db, data)).filter(vehicle => vehicle.dealer);
  } catch (cause) {
    console.error("public dealer load failed", id, cause instanceof Error ? cause.message : cause);
    return [];
  }
});

export async function getPublicFacet(column: "make" | "city", value: string) {
  const seeds = staticCatalogVehicles().filter(vehicle => vehicle[column] === value);
  const db = publicDb();
  if (!db) return seeds;
  const { data, error } = await db.from("listings").select("*").eq("status", "active").eq(column, value)
    .order("created_at", { ascending: false }).limit(24);
  if (error) {
    console.error("public catalog facet", error.code);
    return seeds;
  }
  const live = await mapPublicListings(db, data);
  return [...new Map([...seeds, ...live].map(vehicle => [vehicle.id, vehicle])).values()];
}
