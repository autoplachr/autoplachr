import { analyzeListing, type AnalysisInput } from "../_shared/analyze.ts";
import { error, isPreflight, json, preflight } from "../_shared/cors.ts";

const MAX_IMAGES = 6;
const MAX_RAW_TEXT = 20_000;
const MAX_JSON_BYTES = 6 * 1024 * 1024;

async function authenticatedToken(request: Request): Promise<string | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const url = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!token || !url || !anonKey) return null;
  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? token : null;
  } catch {
    return null;
  }
}

type QuotaResult = { allowed: true } | { allowed: false; status: number; message: string };

// Durable quota from migration 016. In-memory counters reset on every deploy and
// do not work across Edge Function instances; the RPC is per authenticated user.
async function checkVisionQuota(token: string): Promise<QuotaResult> {
  const url = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!url || !anonKey) return { allowed: false, status: 503, message: "Provjera kvote trenutačno nije dostupna." };
  try {
    const response = await fetch(`${url}/rest/v1/rpc/record_vision_usage`, {
      method: "POST",
      headers: { apikey: anonKey, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return { allowed: false, status: 503, message: "Provjera kvote trenutačno nije dostupna." };
    const result = await response.json() as { allowed?: boolean; scope?: string };
    if (result.allowed !== true) {
      return {
        allowed: false,
        status: 429,
        message: result.scope === "minute"
          ? "Previše analiza u minuti. Pokušajte kasnije."
          : "Dostignuto je dnevno ograničenje analiza.",
      };
    }
    return { allowed: true };
  } catch {
    return { allowed: false, status: 503, message: "Provjera kvote trenutačno nije dostupna." };
  }
}

Deno.serve(async request => {
  if (isPreflight(request)) return preflight();
  if (request.method !== "POST") return error("Koristite POST.", 405);

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_JSON_BYTES) return error("Zahtjev je prevelik.", 413);
  const token = await authenticatedToken(request);
  if (!token) return error("Prijavite se za analizu oglasa.", 401);
  const quota = await checkVisionQuota(token);
  if (!quota.allowed) return error(quota.message, quota.status);

  let body: AnalysisInput & { photos?: Array<{ src?: unknown; name?: unknown }> };
  try {
    const text = await request.text();
    if (text.length > MAX_JSON_BYTES) return error("Zahtjev je prevelik.", 413);
    body = JSON.parse(text);
  } catch {
    return error("Neispravan zahtjev.", 400);
  }
  if (!body || typeof body !== "object") return error("Neispravan zahtjev.", 400);

  const imageUrls = Array.isArray(body.imageUrls)
    ? body.imageUrls.filter((url): url is string => typeof url === "string" && /^https:\/\//.test(url)).slice(0, MAX_IMAGES)
    : [];
  const photos = Array.isArray(body.photos)
    ? body.photos.filter(photo => photo && typeof photo === "object" && typeof photo.src === "string" &&
        (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo.src) || /^https:\/\//.test(photo.src)))
      .slice(0, MAX_IMAGES).map(photo => ({ src: photo.src as string, name: typeof photo.name === "string" ? photo.name : "" }))
    : [];
  if (!imageUrls.length && !photos.length) return json(await analyzeListing({ rawText: String(body.rawText ?? body.description ?? "").slice(0, MAX_RAW_TEXT) }, Deno.env.toObject()));

  const result = await analyzeListing({
    imageUrls,
    photos,
    rawText: String(body.rawText ?? body.description ?? "").slice(0, MAX_RAW_TEXT),
    hint: body.hint && typeof body.hint === "object" ? body.hint : undefined,
  }, Deno.env.toObject());
  return json(result);
});
