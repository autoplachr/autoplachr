import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchClassifieds } from "../../../src/lib/classifieds-fetch";
import { getServerEnv } from "../../../src/lib/env";
import { getSupabaseServerClient } from "../../../src/lib/supabase/server";

if (typeof window !== "undefined") {
  throw new Error("Server-only module: /api/listing-photos cannot run in browser bundles.");
}

const MAX_PHOTOS = 20;
const OWN_STORAGE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/vehicle-images\//i;
const WRAPPER_PARAMS = ["url", "imageUrl", "image_url", "src", "target", "u"];

function classifiedsHost(hostname: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host === "njuskalo.hr" || host.endsWith(".njuskalo.hr");
}

/** Imported galleries may carry a CORS-proxy wrapper (…?url=<original>). Unwrap at most twice. */
function unwrapSource(src: string): string {
  let value = src;
  for (let pass = 0; pass < 2; pass++) {
    try {
      const url = new URL(value);
      const wrapped = WRAPPER_PARAMS.map(key => url.searchParams.get(key)).find(Boolean);
      if (!wrapped) break;
      // Any proxy wrapper is accepted here: parseSource validates the inner URL before any fetch.
      value = wrapped;
    } catch {
      break;
    }
  }
  return value;
}

type Source = { kind: "stored"; url: string } | { kind: "data"; type: string; bytes: Uint8Array } | { kind: "remote"; url: string };

function parseSource(src: string): Source | string {
  const value = unwrapSource(src);
  if (OWN_STORAGE.test(value) || /^\/uploads\/imported\//.test(value)) return { kind: "stored", url: value };
  const data = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(value);
  if (data) {
    const bytes = Buffer.from(data[2], "base64");
    return bytes.length ? { kind: "data", type: data[1], bytes } : "podatkovni URL slike je prazan";
  }
  if (/^blob:/i.test(value)) return "blob URL mora biti pretvoren u podatkovni URL prije slanja";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && classifiedsHost(url.hostname)) {
      return { kind: "remote", url: value };
    }
  } catch { /* Reported below. */ }
  return "fotografija nije s dopuštenog izvora";
}

/** The importer's own proxy endpoint is the fallback when a datacentar IP is blocked. */
async function viaImporterProxy(url: string): Promise<{ url: string; status: number; type: string; body: Buffer } | null> {
  const origin = process.env.CLASSIFIEDS_IMPORT_ORIGIN?.trim().replace(/\/+$/, "");
  if (!origin) return null;
  try {
    const response = await fetch(origin + "/api/import-url", {
      method: "POST",
      headers: { "content-type": "application/json", origin: new URL(origin).origin },
      body: JSON.stringify({ url }),
      redirect: "error",
      signal: AbortSignal.timeout(65_000),
    });
    const json = await response.json().catch(() => null) as { photos?: Array<{ src?: string }> } | null;
    const stored = json?.photos?.find(photo => typeof photo?.src === "string" && OWN_STORAGE.test(photo.src))?.src;
    if (!stored) return null;
    const image = await fetch(stored, { signal: AbortSignal.timeout(30_000) });
    if (!image.ok) return { url, status: image.status, type: "", body: Buffer.alloc(0) };
    return { url, status: 200, type: image.headers.get("content-type") || "image/jpeg", body: Buffer.from(await image.arrayBuffer()) };
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const ownOrigin = new URL(request.url).origin;
  if (origin && origin !== ownOrigin) {
    return Response.json({ error: "Neispravan zahtjev." }, { status: 403 });
  }
  const supabase = await getSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return Response.json({ error: "Prijavite se kako biste nastavili." }, { status: 401 });

  const body = await request.json().catch(() => null) as { urls?: unknown } | null;
  const raw = Array.isArray(body?.urls) ? body.urls.filter((item): item is string => typeof item === "string").slice(0, MAX_PHOTOS) : [];
  if (!raw.length || raw.length !== (Array.isArray(body?.urls) ? body.urls.length : 0)) {
    return Response.json({ error: "Nema valjanih fotografija za spremanje. Oglas nije objavljen." }, { status: 400 });
  }
  const sources = raw.map(src => parseSource(src));
  const firstInvalid = sources.findIndex(source => typeof source === "string");
  if (firstInvalid >= 0) {
    return Response.json({ error: `Fotografija ${firstInvalid + 1}/${raw.length}: ${sources[firstInvalid]}. Oglas nije objavljen.` }, { status: 422 });
  }

  // Service role bypasses the owner-folder Storage RLS check; the authenticated client is the fallback.
  const serviceKey = getServerEnv().SUPABASE_SERVICE_ROLE_KEY;
  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const storageClient = serviceKey && projectUrl
    ? createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
    : supabase;
  const bucket = storageClient.storage.from("vehicle-images");
  const stored: string[] = [];
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index] as Source;
    if (source.kind === "stored") {
      stored.push(source.url);
      continue;
    }
    let bytes: Uint8Array;
    let type = "image/jpeg";
    if (source.kind === "data") {
      type = source.type;
      bytes = source.bytes;
    } else {
      // fetchClassifieds sends a Chrome User-Agent and Referer: https://www.njuskalo.hr/.
      let downloaded = await fetchClassifieds(source.url, 12 * 1024 * 1024, AbortSignal.timeout(25_000), true).catch(() => null);
      if (downloaded && [403, 429].includes(downloaded.status)) {
        downloaded = await viaImporterProxy(source.url);
      }
      if (!downloaded || downloaded.status !== 200 || !downloaded.body.length) {
        const status = downloaded?.status ?? "network error";
        return Response.json({ error: `Fotografija ${index + 1}/${raw.length}: preuzimanje nije uspjelo (HTTP ${status}). Oglas nije objavljen.` }, { status: 502 });
      }
      type = downloaded.type.split(";")[0] || type;
      bytes = downloaded.body;
    }
    if (!/^image\//i.test(type)) {
      return Response.json({ error: `Fotografija ${index + 1}/${raw.length}: neočekivani tip sadržaja (${type}). Oglas nije objavljen.` }, { status: 422 });
    }
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 24);
    const path = user.id + "/imported/" + hash + ".webp";
    const { error } = await bucket.upload(path, bytes, { contentType: type, upsert: true });
    if (error) {
      return Response.json({ error: `Fotografija ${index + 1}/${raw.length}: Storage upload nije uspjelo (${error.message}). Oglas nije objavljen.` }, { status: 502 });
    }
    const publicUrl = bucket.getPublicUrl(path).data.publicUrl;
    if (!OWN_STORAGE.test(publicUrl)) {
      return Response.json({ error: `Fotografija ${index + 1}/${raw.length}: javni URL nije dostupan. Oglas nije objavljen.` }, { status: 502 });
    }
    stored.push(publicUrl);
  }
  return Response.json({ urls: stored });
}
