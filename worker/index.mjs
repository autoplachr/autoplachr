import { api } from "./api.mjs";

// Next ships inline bootstrap scripts; the enforced policy deliberately allows
// them while keeping the structural restrictions (objects, base, framing).
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'",
].join("; ");
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
  "X-XSS-Protection": "1; mode=block",
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  // Keep the narrow report-only policy alongside the enforced one: injected
  // objects / base tag hijacking / framing still show up in CSP reports.
  "Content-Security-Policy-Report-Only": "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
};
const NOT_FOUND_HTML = '<!doctype html><html lang="hr"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<meta name="robots" content="noindex,nofollow"><title>Oglas nije pronađen — AUTOPLAC.HR</title>' +
  '</head><body><main><h1>Oglas nije pronađen</h1><p>Oglas više nije dostupan ili ne postoji.</p>' +
  '<a href="/">Pogledaj rabljena vozila</a></main></body></html>';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHORT_ID_RE = /-([0-9a-f]{8})$/i;

/** Resolve a full UUID or a readable short-id slug to a live D1 listing. */
async function liveListingForSlug(env, slug) {
  if (!env.DB) return null;
  const match = UUID_RE.test(slug) ? slug : SHORT_ID_RE.exec(slug)?.[1];
  if (!match) return null;
  try {
    const row = UUID_RE.test(match)
      ? await env.DB.prepare("SELECT id, vehicle FROM listing WHERE id=? AND status='active'").bind(match).first()
      : await env.DB.prepare("SELECT id, vehicle FROM listing WHERE id LIKE ? AND status='active' LIMIT 1").bind(match + "%").first();
    return row ?? null;
  } catch {
    return null;
  }
}

async function readableSlug(row, fallback) {
  try {
    const vehicle = JSON.parse(row.vehicle);
    const parts = [vehicle.make, vehicle.model, vehicle.title, String(vehicle.date || "").slice(0, 4)]
      .filter(Boolean).join(" ")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 46).replace(/-[^-]*$/, "");
    return `${parts || "vozilo"}-${row.id.slice(0, 8).toLowerCase()}`;
  } catch { return fallback; }
}

async function isLiveListing(env, slug) {
  return Boolean(await liveListingForSlug(env, slug));
}

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [key, val] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) headers.set(key, val);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function dealershipFeed(url, env) {
  const sources = (env.DEALERSHIP_FEED_HOSTS ?? "").toLowerCase().split(",").map(host => host.trim()).filter(Boolean);
  let feed;
  try { feed = new URL(url.searchParams.get("url") ?? ""); }
  catch { return new Response(null, { status: 400 }); }
  if (feed.protocol !== "https:" || feed.port || feed.username || feed.password || !sources.includes(feed.hostname)) {
    return new Response(null, { status: 403 });
  }
  try {
    const response = await fetch(feed, { redirect: "error", signal: AbortSignal.timeout(12000) });
    const limit = 8 * 1024 * 1024;
    if (!response.ok || !response.body) return new Response(null, { status: 502 });
    if (Number(response.headers.get("content-length")) > limit) return new Response(null, { status: 413 });
    let bytes = 0;
    const capped = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > limit) controller.error(new Error("Feed exceeds 8 MB."));
        else controller.enqueue(chunk);
      },
    }));
    return new Response(capped, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
async function proxyClassifieds(request, env, pathname) {
  const absent = () => Response.json({ message: "Uvoz oglasa trenutno nije dostupan." }, { status: 503 });
  if (!env.CLASSIFIEDS_IMPORT_ORIGIN) return absent();
  const isImport = pathname === "/api/import-url";
  if (isImport && (request.method !== "POST" || request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json"))) {
    return Response.json({ message: "Neispravan zahtjev." }, { status: 403 });
  }
  try {
    const destination = new URL(pathname, env.CLASSIFIEDS_IMPORT_ORIGIN);
    if (destination.protocol !== "https:" || destination.origin === new URL(request.url).origin) return absent();
    return await fetch(destination, {
      method: request.method,
      body: isImport ? request.body : undefined,
      headers: isImport ? { "content-type": "application/json", origin: destination.origin } : {},
      redirect: "error",
      signal: AbortSignal.timeout(65000),
    });
  } catch { return absent(); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Legacy URLs must keep working in the static-export deployment, where Next
    // middleware is not executed. Mirror middleware.ts with real 301 responses.
    const legacyListing = url.pathname === "/" ? url.searchParams.get("oglas") : null;
    if (legacyListing && /^[a-z\d][a-z\d-]{0,299}$/i.test(legacyListing)) {
      const match = await (async () => {
        if (!env.DB) return null;
        try {
          return await env.DB.prepare("SELECT id, vehicle FROM listing WHERE status='active' AND (id LIKE ? OR lower(json_extract(vehicle,'$.title')) LIKE ?) LIMIT 1")
            .bind(legacyListing + "%", "%" + legacyListing.toLowerCase() + "%").first();
        } catch { return null; }
      })();
      const readable = match ? await readableSlug(match, legacyListing) : legacyListing;
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: { Location: `/oglas/${encodeURIComponent(readable)}` },
      }));
    }
    if (url.pathname.startsWith("/oglasi/")) {
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: { Location: `/oglas/${url.pathname.slice("/oglasi/".length)}` + url.search },
      }));
    }
    if (url.pathname.startsWith("/rabljena-vozila/grad/")) {
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: { Location: `/grad/${url.pathname.slice("/rabljena-vozila/grad/".length)}` + url.search },
      }));
    }
    // Permanent redirects for legal and outreach/navigation slugs. Mirrors
    // middleware.ts, which the static-export deployment does not execute.
    const permanentRedirects = {
      "/uvjeti-koristenja": "/opci-uvjeti",
      "/privatnost": "/politika-privatnosti",
      "/rabljeni-auti": "/rabljena-vozila",
      "/uvjeti-poslovanja": "/opci-uvjeti",
      "/kontakt": "/autokuce",
    };
    if (permanentRedirects[url.pathname]) {
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: { Location: permanentRedirects[url.pathname] + url.search },
      }));
    }
    // Legacy showroom paths kept the legal form in the slug (/autokuce/axial-grupa-d-o-o).
    const legacyShowroom = /^\/autokuce\/([a-z0-9-]{2,48})-(?:d-o-o|j-d-o-o|obrt|vl)\/?$/i.exec(url.pathname);
    if (legacyShowroom) {
      return withSecurityHeaders(new Response(null, {
        status: 301,
        headers: { Location: `/autokuce/${legacyShowroom[1]}` + url.search },
      }));
    }
    const importedImage = /^\/uploads\/imported\/[a-z0-9-]+\/[a-f0-9]{24}\.webp$/.test(url.pathname);
    if (url.pathname === "/api/import-url" || (env.CLASSIFIEDS_IMPORT_ORIGIN && importedImage && ["GET", "HEAD"].includes(request.method))) {
      return withSecurityHeaders(await proxyClassifieds(request, env, url.pathname));
    }
    if (url.pathname === "/api/dealership-feed" && request.method === "GET") return withSecurityHeaders(await dealershipFeed(url, env));
    if (url.pathname.startsWith("/api/")) {
      return withSecurityHeaders(await api(request, env));
    }
    // Unknown detail slugs must not inherit the homepage identity. Only a
    // prerendered /oglas/<slug>.html or a live D1 UUID may reach the SPA shell.
    const detailSlug = /^\/oglas\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (detailSlug && ["GET", "HEAD"].includes(request.method)) {
      const slug = decodeURIComponent(detailSlug);
      if (/^[a-z0-9-]{1,120}$/i.test(slug)) {
        const prerendered = await env.ASSETS.fetch(new Request(
          new URL("/oglas/" + encodeURIComponent(slug) + ".html", url), request,
        ));
        const hasHtml = prerendered.ok && prerendered.headers.get("content-type")?.includes("text/html");
        await prerendered.body?.cancel();
        const live = !hasHtml ? await liveListingForSlug(env, slug) : null;
        if (!hasHtml && !live) {
          return withSecurityHeaders(new Response(request.method === "HEAD" ? null : NOT_FOUND_HTML, {
            status: 404,
            headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
          }));
        }
        // Canonicalise raw UUID URLs to the readable slug for live D1 listings.
        if (live && UUID_RE.test(slug)) {
          let vehicle;
          try { vehicle = JSON.parse(live.vehicle); } catch { /* keep raw URL */ }
          if (vehicle) {
            const parts = [vehicle.make, vehicle.model, vehicle.title, String(vehicle.date || "").slice(0, 4)]
              .filter(Boolean).join(" ")
              .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d")
              .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 46).replace(/-[^-]*$/, "");
            const readable = `${parts || "vozilo"}-${live.id.slice(0, 8).toLowerCase()}`;
            return withSecurityHeaders(new Response(null, {
              status: 301,
              headers: { Location: `/oglas/${readable}` + url.search },
            }));
          }
        }
      }
    }
    // Vanity subdomain: <slug>.autoplac.hr -> the dealer showroom. Only the root
    // rewrites; assets, /_next, /api and deep links resolve on their own so the
    // logo and static files never break on a showroom host.
    const host = url.hostname.toLowerCase();
    if (host.endsWith(".autoplac.hr") && host !== "www.autoplac.hr" && host !== "autoplac.hr"
        && ["GET","HEAD"].includes(request.method)) {
      const slug = host.slice(0, -".autoplac.hr".length);
      // Legacy slugs kept the slugified legal form: permanent redirect to the clean host.
      const legacy = /^([a-z0-9-]{2,48})-(?:d-o-o|j-d-o-o|obrt|vl)$/.exec(slug);
      if (legacy) {
        const clean = new URL(url.toString());
        clean.hostname = `${legacy[1]}.autoplac.hr`;
        return withSecurityHeaders(new Response(null, { status: 308, headers: { Location: clean.toString() } }));
      }
      if (/^[a-z0-9-]{2,48}$/.test(slug) && (url.pathname === "/" || url.pathname === "")) {
        const target = new URL(`/autokuce/${slug}` + url.search, url);
        const showroom = await env.ASSETS.fetch(new Request(target, request));
        if (showroom.status !== 404) return withSecurityHeaders(showroom);
        // No prerendered showroom page: the SPA shell hydrates and routes the
        // subdomain to the live salon client-side (or renders "Salon nije pronađen").
        return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL("/", url), request)));
      }
    }
    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404 || !["GET","HEAD"].includes(request.method)) {
      return withSecurityHeaders(response);
    }
    const shell = /^\/(?:racun|prijava|registracija|predaj-oglas|procjena-cijene|ppmv-kalkulator|autokuce(?:\/[a-z0-9-]+)?|oglas(?:\/[a-z0-9-]+)?|opci-uvjeti|politika-privatnosti|kolacici|dsa-prijava|auth\/callback)\/?$/;
    if (!shell.test(url.pathname)) return withSecurityHeaders(response);
    const finalResponse = await env.ASSETS.fetch(new Request(new URL("/", url), request));
    // A detail slug with no prerendered HTML is served the SPA shell so a live
    // listing can still hydrate, but it must not be indexed as the homepage.
    if (url.pathname.startsWith("/oglas/") && request.method === "GET"
        && finalResponse.headers.get("content-type")?.includes("text/html")) {
      const html = (await finalResponse.text()).replace(
        "</head>", '<meta name="robots" content="noindex, nofollow"></head>',
      );
      return withSecurityHeaders(new Response(html, { status: 200, headers: finalResponse.headers }));
    }
    return withSecurityHeaders(finalResponse);
  },
};
