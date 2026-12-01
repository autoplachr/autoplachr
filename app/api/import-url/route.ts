import { revalidateTag } from "next/cache";
import { importClassifieds } from "../../../src/lib/classifieds-import";
import { analyzeListing } from "../../../worker/analyze-listing.mjs";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const env = process.env;
  const response = await importClassifieds(request, env, photos => analyzeListing({ photos }, env));
  // A successful import changed the live catalogue: drop the 60 s ISR window
  // immediately (same tag as src/lib/public-catalog.ts).
  if (response.ok) revalidateTag("listings");
  return response;
}
