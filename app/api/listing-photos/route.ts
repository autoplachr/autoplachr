import { createHash } from "node:crypto";
import { fetchClassifieds } from "../../../src/lib/classifieds-fetch";
import { getSupabaseServerClient } from "../../../src/lib/supabase/server";

if (typeof window !== "undefined") {
  throw new Error("Server-only module: /api/listing-photos cannot run in browser bundles.");
}

const MAX_PHOTOS = 20;
const OWN_STORAGE = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/vehicle-images\//i;

function allowedSource(src: string) {
  if (OWN_STORAGE.test(src) || /^\/uploads\/imported\//.test(src)) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && !url.username && !url.password && /(?:^|\.)njuskalo\.hr$/i.test(url.hostname);
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ error: "Neispravan zahtjev." }, { status: 403 });
  }
  const supabase = await getSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return Response.json({ error: "Prijavite se kako biste nastavili." }, { status: 401 });

  const body = await request.json().catch(() => null) as { urls?: unknown } | null;
  const urls = Array.isArray(body?.urls) ? body.urls.filter((item): item is string => typeof item === "string").slice(0, MAX_PHOTOS) : [];
  if (!urls.length || urls.length !== (Array.isArray(body?.urls) ? body.urls.length : 0)) {
    return Response.json({ error: "Nema valjanih fotografija za spremanje. Oglas nije objavljen." }, { status: 400 });
  }
  if (urls.some(src => !allowedSource(src) && !src.startsWith("data:image/"))) {
    return Response.json({ error: "Fotografija nije s dopuštenog izvora. Oglas nije objavljen." }, { status: 422 });
  }

  const bucket = supabase.storage.from("vehicle-images");
  const stored: string[] = [];
  for (const src of urls) {
    if (OWN_STORAGE.test(src) || /^\/uploads\/imported\//.test(src)) {
      stored.push(src);
      continue;
    }
    let bytes: Uint8Array;
    let type = "image/jpeg";
    if (src.startsWith("data:image/")) {
      const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(src);
      if (!match) return Response.json({ error: "Fotografija nije valjana. Oglas nije objavljen." }, { status: 422 });
      type = match[1];
      bytes = Uint8Array.from(Buffer.from(match[2], "base64"));
    } else {
      const downloaded = await fetchClassifieds(src, 12 * 1024 * 1024, AbortSignal.timeout(25_000), true);
      if (downloaded.status !== 200 || !downloaded.body.length) {
        return Response.json({ error: "Preuzimanje uvezenih fotografija nije uspjelo. Oglas nije objavljen." }, { status: 502 });
      }
      type = downloaded.type.split(";")[0] || type;
      bytes = downloaded.body;
    }
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 24);
    const path = user.id + "/imported/" + hash + ".webp";
    const { error } = await bucket.upload(path, bytes, { contentType: type, upsert: true });
    if (error) return Response.json({ error: "Spremanje fotografija u Storage nije uspjelo. Oglas nije objavljen." }, { status: 502 });
    const publicUrl = bucket.getPublicUrl(path).data.publicUrl;
    if (!OWN_STORAGE.test(publicUrl)) return Response.json({ error: "Spremanje fotografija u Storage nije uspjelo. Oglas nije objavljen." }, { status: 502 });
    stored.push(publicUrl);
  }
  return Response.json({ urls: stored });
}
