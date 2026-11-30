/**
 * Human-readable listing slugs shared by SSR, client navigation, importer and print QR.
 * Format: make-model-variant-year-<first8-of-id>, e.g. bmw-serija-5-520d-2024-06f436d3.
 */
export type VehicleSlugInput = {
  id: string;
  title?: string;
  make?: string;
  model?: string;
  year?: number | string;
  date?: string;
};

const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const SHORT_ID = /^[a-f\d]{8}$/i;

/** Lowercase ASCII slug: transliterate Croatian diacritics, collapse punctuation. */
export function slugifyVehiclePart(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/** Strip noisy uppercase dealer tags from imported titles when make+model are known. */
function cleanTitle(raw: string, hasIdentity: boolean): string {
  let title = raw.trim();
  if (hasIdentity) {
    // e.g. "49TKM,SERV.,NAVI 520d xDrive" -> "520d xDrive"
    title = title.replace(/^[A-Z0-9.,\s/+\-]{4,}(?=[A-Za-zÀ-ž0-9])/, "");
  }
  return title
    .replace(/[„"“”'’`]/g, " ")
    .replace(/[()[\]{}]/g, " ")
    .replace(/[.,;:!?/\\|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildVehicleSlug(vehicle: VehicleSlugInput): string {
  const suffix = vehicle.id.replace(/-/g, "").slice(0, 8).toLowerCase();
  const year = String(vehicle.year ?? vehicle.date?.slice(0, 4) ?? "").trim();
  const make = slugifyVehiclePart(vehicle.make ?? "");
  const model = slugifyVehiclePart(vehicle.model ?? "");
  const hasIdentity = Boolean(make && model);
  const title = slugifyVehiclePart(cleanTitle(vehicle.title ?? "", hasIdentity));
  const titleParts = title.split("-").filter(Boolean);

  // Drop tokens already conveyed by make/model (case-insensitive after slugification).
  const identity = new Set([...make.split("-"), ...model.split("-")].filter(Boolean));
  const uniqueTitle = titleParts.filter(part => !identity.has(part)).join("-");

  const words = [make, model, uniqueTitle, slugifyVehiclePart(year)]
    .filter(Boolean)
    .join("-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");

  const maxWords = 55 - suffix.length - 1;
  const trimmed = words.length > maxWords
    ? words.slice(0, maxWords).replace(/-[^-]*$/, "")
    : words;
  return `${trimmed || "vozilo"}-${suffix}`.replace(/^-|-$/g, "");
}

/**
 * Resolve an /oglas/<param> reference to a lookup id.
 * Full UUIDs pass through; readable slugs yield the trailing 8-hex short id.
 */
export function extractVehicleIdFromParam(param: string): string | null {
  const value = decodeURIComponent(param).trim();
  if (UUID.test(value)) return value.toLowerCase();
  if (SHORT_ID.test(value)) return value.toLowerCase();
  const match = /-([a-f\d]{8})$/i.exec(value);
  return match ? match[1].toLowerCase() : null;
}

/** True when a stored id matches a short-id slug reference. */
export function isShortIdMatch(id: string, shortId: string): boolean {
  return id.replace(/-/g, "").toLowerCase().startsWith(shortId.toLowerCase());
}
