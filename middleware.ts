import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Keep the Next runtime aligned with the static-export Worker policy. Inline
// Next bootstrap scripts stay allowed; framing, objects and base hijacking do not.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https: wss:",
  "media-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'",
].join("; ");

function secure(response: NextResponse): NextResponse {
  response.headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname, searchParams, search } = request.nextUrl;
  // Vanity showroom domain: <slug>.autoplac.hr serves the same page as /autokuce/<slug>.
  // Only the showroom root rewrites; every other path (assets, /_next, /api, deep
  // links) must resolve on its own so logos and static files never break.
  const host = (request.headers.get("host") || request.nextUrl.hostname).split(":")[0].toLowerCase();
  if (host.endsWith(".autoplac.hr") && host !== "www.autoplac.hr" && host !== "autoplac.hr") {
    const slug = host.slice(0, -".autoplac.hr".length);
    // Legacy slugs kept the legal form: 308 to the clean showroom subdomain.
    const legacyMatch = /^([a-z0-9-]{2,48})-(?:d-o-o|j-d-o-o|obrt|vl)$/.exec(slug);
    if (legacyMatch) {
      const clean = new URL(request.url);
      clean.hostname = `${legacyMatch[1]}.autoplac.hr`;
      return secure(NextResponse.redirect(clean, 308));
    }
    if (/^[a-z0-9-]{2,48}$/.test(slug) && (pathname === "/" || pathname === "")) {
      const target = new URL(`/autokuce/${slug}${search}`, request.url);
      return secure(NextResponse.rewrite(target));
    }
    return secure(NextResponse.next());
  }
  const legacy = pathname === "/" ? searchParams.get("oglas") : null;
  if (legacy && /^[a-z\d][a-z\d-]{0,299}$/i.test(legacy)) {
    const target = new URL("/api/legacy-listing", request.url);
    target.searchParams.set("id", legacy);
    return secure(NextResponse.rewrite(target));
  }
  // Legacy showroom paths kept the legal form in the slug (/autokuce/axial-grupa-d-o-o).
  const legacyShowroom = /^\/autokuce\/([a-z0-9-]{2,48})-(?:d-o-o|j-d-o-o|obrt|vl)\/?$/i.exec(pathname);
  if (legacyShowroom) {
    return secure(NextResponse.redirect(new URL(`/autokuce/${legacyShowroom[1]}${search}`, request.url), 301));
  }
  // Permanent redirects for legal and outreach/navigation slugs that never had
  // their own page. Mirrored in worker/index.mjs for the static-export deployment.
  const permanent: Record<string, string> = {
    "/uvjeti-koristenja": "/opci-uvjeti",
    "/privatnost": "/politika-privatnosti",
    "/rabljeni-auti": "/rabljena-vozila",
    "/uvjeti-poslovanja": "/opci-uvjeti",
    "/kontakt": "/autokuce",
  };
  if (permanent[pathname]) {
    return secure(NextResponse.redirect(new URL(permanent[pathname] + search, request.url), 301));
  }
  if (pathname.startsWith("/oglasi/")) {
    return secure(NextResponse.redirect(new URL(pathname.replace("/oglasi/", "/oglas/") + search, request.url), 301));
  }
  if (pathname.startsWith("/rabljena-vozila/grad/")) {
    return secure(NextResponse.redirect(new URL(pathname.replace("/rabljena-vozila/grad/", "/grad/") + search, request.url), 301));
  }
  if (pathname !== "/racun" && pathname !== "/predaj-oglas") return secure(NextResponse.next());

  const login = new URL("/prijava", request.url);
  login.searchParams.set("next", pathname + search);
  const redirect = secure(NextResponse.redirect(login, 307));
  let response = secure(NextResponse.next());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return redirect;
  const auth = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = secure(NextResponse.next({ request }));
        for (const { name, value, options } of cookies) {
          response.cookies.set(name, value, options);
          redirect.cookies.set(name, value, options);
        }
      },
    },
  });
  try {
    const { data, error } = await auth.auth.getUser();
    return !error && data.user ? response : redirect;
  } catch {
    return redirect;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|api/).*)"],
};
