import type { MetadataRoute } from "next";
import { DEMO_INVENTORY_ONLY, SITE_URL } from "../src/lib/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const disallow = ["/racun", "/api/", "/auth/"];

  if (DEMO_INVENTORY_ONLY) {
    // Per-page noindex is applied on listing/dealer/brand/city pages. robots.txt also
    // blocks the filterable catalogue and facet query URLs, whose metadata file is not
    // part of this lane, so no demo-dependent entry point can be discovered.
    disallow.push(
      "/oglas",
      "/autokuce",
      "/grad",
      "/rabljena-vozila",
      "/?*",
    );
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
