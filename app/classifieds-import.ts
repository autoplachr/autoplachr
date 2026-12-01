import type { Photo, Vehicle } from "./catalog";
import { equipmentFor, equipmentId } from "../src/data/equipment-catalog";
import type { normalizeImportedVehicle } from "./search";
import type { ImportedSellerMeta } from "../src/lib/classifieds-parse";
import type { FeedDealer, FeedVehicle } from "../src/lib/dealership-feed";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "../src/lib/supabase/client";

export type ImportedFacts = ReturnType<typeof normalizeImportedVehicle>;
type ImportResult = {
  vehicle?: ImportedFacts;
  sellerMeta?: ImportedSellerMeta;
  photos?: Photo[];
  requestedPhotos?: number;
  storageMisses?: number;
  blocked?: boolean;
  bannerOnFirst?: boolean;
  bestCoverIndex?: number;
  message?: string;
  content?: string;
  source?: string;
  /** Tier 3 safety net: only the URL slug was parsed, no ad content was fetched. */
  slugOnly?: boolean;
};

/** Supabase-js wraps every non-2xx as this generic string; the real message is in error.context. */
const GENERIC_EDGE_ERROR = /edge function returned a non-2xx status code/i;

export async function readImportError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    try {
      const body = await context.clone().json() as { message?: string; error?: string } | null;
      if (body?.message) return body.message;
      if (body?.error) return body.error;
    } catch { /* A plain-text or empty body is handled below. */ }
    const text = await context.clone().text().catch(() => "");
    if (text && !GENERIC_EDGE_ERROR.test(text)) return text.slice(0, 300);
  }
  const message = error instanceof Error ? error.message : "";
  return message && !GENERIC_EDGE_ERROR.test(message) ? message : "Uvoz trenutno nije dostupan.";
}

/** A URL import must yield a usable title and photos; pasted text yields no photos by design. */
export function isUsableImport(result: ImportResult, payload: { url?: string; rawContent?: string; feed?: boolean }): boolean {
  if (result.blocked) return false;
  if (payload.feed) return typeof result.content === "string" && result.content.length > 0;
  const vehicle = result.vehicle as unknown as Record<string, unknown> | undefined;
  const identified = Boolean(vehicle?.title || vehicle?.make || vehicle?.model);
  if (!identified) return false;
  return Boolean(payload.rawContent) || (Array.isArray(result.photos) && result.photos.length > 0);
}

async function postImportUrl(payload: { url: string; feed?: boolean } | { rawContent: string }): Promise<ImportResult> {
  const response = await fetch("/api/import-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(70000),
  });
  const result = await response.json().catch(() => ({})) as ImportResult;
  if (!response.ok) throw new Error(result.message || "Uvoz trenutno nije dostupan.");
  return result;
}

/* ── Tier 2: browser-side reader fallback ──────────────────────────────────
 * Njuškalo sits behind Imperva/Radware (validate.perfdrive.com): server
 * fetches — Edge Function, Vercel, any datacenter IP — get a 302 to a JS
 * challenge and the parser sees an empty page. These public CORS readers
 * fetch from their own residential-grade infrastructure and are tried from
 * the visitor's browser, in order, before giving up. */

const CHALLENGE_PAGE = /perfdrive|incapsula|just a moment|attention required|captcha|__uzm[a-z]/i;

async function readViaJina(url: string): Promise<string> {
  const response = await fetch(`https://r.jina.ai/${url}`, {
    headers: { "x-return-format": "html" },
    signal: AbortSignal.timeout(60_000),
  });
  return response.ok ? await response.text() : "";
}

async function readViaAllorigins(url: string): Promise<string> {
  const response = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`, {
    signal: AbortSignal.timeout(60_000),
  });
  return response.ok ? await response.text() : "";
}

const READERS: Array<(url: string) => Promise<string>> = [readViaJina, readViaAllorigins];

/** Njuškalo serves several size variants of the same shot; they share `slika-<id>`. */
function imageKey(url: string): string {
  return (url.match(/slika-(\d+)/i) ?? url.match(/\/([^/?#]+)\.[a-z]+$/i))?.[1]?.toLowerCase() ?? url;
}

/** Public CORS image proxies, tried in order. The plain `?url=` form serves the
 * original bytes with no transcode, so the only re-encode happens once in
 * prepareListingPhoto — no double compression. */
const IMAGE_PROXIES: Array<(url: string) => string> = [
  url => `https://images.weserv.nl/?url=${encodeURIComponent(url.replace(/^https?:\/\//, ""))}`,
  url => `https://wsrv.nl/?url=${encodeURIComponent(url.replace(/^https?:\/\//, ""))}`,
  url => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
];

/** Thumbnails and icons must never reach the gallery: the parser upgrades URLs
 * to the full-size variant, but any image still narrower than 640 px is a
 * low-resolution copy and is dropped instead of upscaled. */
const MIN_GALLERY_WIDTH = 640;
const MIN_GALLERY_HEIGHT = 420;

async function fetchProxyImage(urls: string[]): Promise<Blob | undefined> {
  for (const url of urls) {
    for (const proxy of IMAGE_PROXIES) {
      try {
        const response = await fetch(proxy(url), { signal: AbortSignal.timeout(30_000) });
        if (!response.ok) continue;
        const blob = await response.blob();
        if (!blob.type.startsWith("image/") || blob.size < 5000) continue;
        const bitmap = await createImageBitmap(blob);
        try {
          if (bitmap.width >= MIN_GALLERY_WIDTH && bitmap.height >= MIN_GALLERY_HEIGHT) return blob;
        } finally {
          bitmap.close();
        }
      } catch { /* Try the next proxy. */ }
    }
  }
  return undefined;
}

/** Pull gallery images through CORS image proxies and convert them to webp data
 * URLs, so saveListing persists them to Supabase Storage like manual uploads.
 * Each photo tries the upgraded full-size URL first, then the original variant
 * (some photos have no `image-xlsize` render). */
async function proxyPhotos(images: { url: string; fallback?: string }[], limit = 12): Promise<Photo[]> {
  const { prepareListingPhoto } = await import("./listing-analysis");
  const unique = [...new Map(images.map(image => [imageKey(image.url), image])).values()].slice(0, limit);
  const prepared = await Promise.all(unique.map(async image => {
    try {
      const blob = await fetchProxyImage([image.url, image.fallback].filter(Boolean) as string[]);
      if (!blob) return undefined;
      const file = new File([blob], "njuskalo " + imageKey(image.url) + ".jpg", { type: blob.type || "image/jpeg" });
      const result = await prepareListingPhoto(file);
      return result.photo.src.startsWith("data:image/webp") ? result.photo : undefined;
    } catch {
      return undefined;
    }
  }));
  return prepared.filter((photo): photo is Photo => Boolean(photo));
}

async function proxyImport(url: string): Promise<ImportResult> {
  const { parseClassifieds } = await import("../src/lib/classifieds-parse");
  for (const read of READERS) {
    const content = await read(url).catch(() => "");
    if (!content || content.length < 2000 || CHALLENGE_PAGE.test(content.slice(0, 4000))) continue;
    const parsed = parseClassifieds(content, url);
    if (!parsed.vehicle.make || !parsed.vehicle.model) continue;
    const photos = await proxyPhotos(parsed.images);
    return {
      vehicle: parsed.vehicle,
      sellerMeta: parsed.sellerMeta,
      photos,
      requestedPhotos: Math.min(12, parsed.images.length),
      source: url,
      message: "Njuškalo je blokirao izravno preuzimanje; podaci su dohvaćeni putem javnog proxyja. Provjerite ih prije objave."
        + (photos.length ? "" : " Fotografije nisu preuzete — dodajte ih ručno."),
    };
  }
  throw new Error("Nisu pronađeni podaci o vozilu.");
}

/* ── Tier 3: URL slug pre-fill ─────────────────────────────────────────────
 * Every external fetch can be blocked, but the slug still carries the make,
 * model, drivetrain and equipment terms. Pre-fill what it yields and prompt
 * the user to paste the ad text or upload photos. */

export function slugPrefill(url: string): { text: string } | undefined {
  let slug = "";
  try {
    slug = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "");
  } catch {
    return undefined;
  }
  const text = slug
    .replace(/[-_]\s*(?:oglas|ad)\s*[-_]?\d+.*$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b(?:oglas|ad|pdv|om|novo|rabljeno|kategorija)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.replace(/\s/g, "").length >= 6 ? { text } : undefined;
}

async function slugPrefillImport(url: string): Promise<ImportResult | undefined> {
  const prefill = slugPrefill(url);
  if (!prefill) return undefined;
  const { parseClassifieds } = await import("../src/lib/classifieds-parse");
  const parsed = parseClassifieds(prefill.text);
  if (!parsed.vehicle.make || !parsed.vehicle.model) return undefined;
  return {
    vehicle: parsed.vehicle,
    photos: [],
    requestedPhotos: 0,
    source: url,
    slugOnly: true,
    message: "Njuškalo je ograničio preuzimanje oglasa. Iz poveznice su popunjeni marka, model i dio opreme — zalijepite tekst oglasa ili dodajte fotografije za potpune podatke.",
  };
}

/** Parsed text is parsed by the same shared code on the server; if both server
 * tiers are down the browser can still parse the pasted ad locally. */
async function localPasteImport(rawContent: string): Promise<ImportResult> {
  const { parseClassifieds } = await import("../src/lib/classifieds-parse");
  const parsed = parseClassifieds(rawContent.slice(0, 500_000));
  return { vehicle: parsed.vehicle, sellerMeta: parsed.sellerMeta, photos: [], requestedPhotos: 0 };
}

async function fallbackTiers(url: string): Promise<ImportResult> {
  try {
    return await proxyImport(url);
  } catch { /* Tier 3 is the safety net. */ }
  const prefill = await slugPrefillImport(url);
  if (prefill) return prefill;
  throw new Error("Podaci o vozilu nisu pronađeni. Zalijepite tekst oglasa.");
}

export async function importClassifieds(payload: { url: string; feed?: boolean } | { rawContent: string }): Promise<ImportResult> {
  const isPaste = "rawContent" in payload;
  if (isSupabaseConfigured) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new Error("Prijavite se za uvoz oglasa.");
    let lastMessage = "Uvoz trenutno nije dostupan.";
    try {
      const { data, error } = await supabase.functions.invoke("import-listing", { body: payload });
      const result = (data ?? {}) as ImportResult;
      if (!error && isUsableImport(result, payload)) return result;
      lastMessage = error ? await readImportError(error) : result.blocked ? result.message ?? lastMessage : "Nisu pronađeni podaci o vozilu.";
    } catch (problem) {
      lastMessage = problem instanceof Error ? problem.message : lastMessage;
    }
    // Any Edge failure (auth, HTTP, transport, bot-block, empty data) falls back
    // to the Vercel route before the browser tiers run.
    try {
      const fallback = await postImportUrl(payload);
      if (isUsableImport(fallback, payload)) return fallback;
      if (fallback.blocked) lastMessage = fallback.message ?? lastMessage;
    } catch (problem) {
      if (problem instanceof Error && problem.message && !/dostupan/i.test(problem.message)) lastMessage = problem.message;
    }
    if (isPaste) {
      try {
        return await localPasteImport(payload.rawContent);
      } catch {
        throw new Error(lastMessage);
      }
    }
    if (!payload.feed) return await fallbackTiers(payload.url.trim());
    throw new Error(lastMessage);
  }
  // Demo/local mode without Supabase: server route first, then browser tiers.
  try {
    const result = await postImportUrl(payload);
    if (isUsableImport(result, payload)) return result;
    if (result.blocked) {
      if (isPaste) return await localPasteImport(payload.rawContent);
      if (!payload.feed) return await fallbackTiers(payload.url.trim());
    }
  } catch { /* Continue with the browser tiers. */ }
  if (isPaste) return await localPasteImport(payload.rawContent);
  if (!payload.feed) return await fallbackTiers(payload.url.trim());
  throw new Error("Uvoz trenutno nije dostupan. Zalijepite tekst oglasa.");
}

export async function importedDealerVehicle(result: ImportResult, source: string, dealer: FeedDealer): Promise<FeedVehicle> {
  const data = result.vehicle;
  if (!data?.make || !data.model || !data.year || !data.price || !data.kw || data.km === undefined || !data.fuel || !data.gear) {
    throw new Error(result.message || "Nedostaju podaci za objavu (marka, model, godište, cijena, kW, km, gorivo i mjenjač).");
  }
  const normalized = new URL(source);
  normalized.hash = "";
  normalized.searchParams.sort();
  const externalId = normalized.href;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dealer.id + "\n" + externalId))).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const token = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  const id = [token.slice(0, 8), token.slice(8, 12), token.slice(12, 16), token.slice(16, 20), token.slice(20)].join("-");
  const fuel: Vehicle["fuel"] = /plug.in|hibrid/i.test(data.fuel) ? "Hibrid" : data.fuel === "Električni" ? "Struja" : data.fuel as Vehicle["fuel"];
  const date = data.firstRegistration ?? data.year + "-01";
  const catalogIds = new Set(equipmentFor({ make: data.make, model: data.model, generation: data.generation, variant: data.variant, date, fuel }).map(item => item.id));
  const parsedIds = data.equipment.map(equipmentId);
  return {
    id, externalId, make: data.make, model: data.model, generation: data.generation, variant: data.variant, trim: data.variant ?? "",
    bodyType: data.bodyType, color: data.color, title: (data.title || [data.make, data.model, data.variant].filter(Boolean).join(" ")).slice(0, 100),
    date, price: data.price, kw: data.kw, km: data.km, cc: data.cc ?? 0, co2: 0, cylinders: data.cylinders,
    registrationUntil: data.registrationUntil, gear: data.gear, fuel, drive: data.drive ?? "",
    vin: data.vin && /^[A-HJ-NPR-Z0-9]{17}$/i.test(data.vin) ? data.vin.toUpperCase() : "",
    city: dealer.city, county: dealer.county, seller: dealer.name, phone: dealer.phone, sellerAddress: dealer.address,
    dealer: true, dealershipId: dealer.id, verified: false, flags: [], photos: result.photos ?? [],
    sellerNote: data.description || undefined, catalogEquipment: parsedIds.filter(id => catalogIds.has(id)),
    equipment: { Sigurnost: [], Udobnost: [], Multimedija: [], Eksterijer: data.equipment.filter((_, index) => !catalogIds.has(parsedIds[index])).slice(0, 40) },
  };
}
