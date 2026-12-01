import { revalidateTag } from "next/cache";
import { checkRateLimit, rateLimitHeaders } from "../../../src/lib/rate-limit";

export const runtime = "nodejs";

// On-demand invalidation for the ISR-cached public catalogue
// (`next: { revalidate: 60, tags: ["listings"] }` in src/lib/public-catalog.ts).
// The browser calls this after it publishes, edits or deletes a listing through
// the Supabase client so the catalogue reflects the change on the next request
// instead of after the 60 s window.
export function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ message: "Neispravan zahtjev." }, { status: 403, headers: { "cache-control": "no-store" } });
  }
  const rate = checkRateLimit("revalidate:global", 30, 60_000);
  if (!rate.allowed) return Response.json({ ok: false }, { status: 429, headers: rateLimitHeaders(rate) });
  revalidateTag("listings");
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
