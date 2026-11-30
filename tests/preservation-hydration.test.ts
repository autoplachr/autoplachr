// Property 2: Preservation - server-rendered catalogue (card ids, order, H1 count) is unchanged.
// **Validates: Requirements 3.2, 3.9**
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { observeSsr, readFixture, SSR_FILES, type SsrObservation } from "./support/observe";
import { stableEqual } from "./support/gen";
import { vehicles } from "../app/catalog";
import { dedupeListings } from "../app/listing-boost";
import { initialSearch, matchVehicles } from "../app/search";
import { staticCatalogVehicles, vehicleSeoSlug } from "../src/lib/seo";

describe("preservation-hydration: SSR catalogue equals the F baseline (3.2, 3.9)", () => {
  test("card slugs, order, H1 and the result count heading are unchanged", () => {
    const fixture = readFixture<{ data: SsrObservation[] }>("ssr").data;
    assert.deepEqual(fixture.map(item => item.file), SSR_FILES);
    for (const expected of fixture) assert.deepEqual(observeSsr(expected.file), expected, expected.file);
  });

  test("the homepage shows `{n} vozila u ponudi` for the full catalogue and the first 24 cards", () => {
    const home = observeSsr("out/index.html");
    const listed = dedupeListings(matchVehicles(staticCatalogVehicles(), initialSearch));
    assert.deepEqual(home.h1, [`${listed.length} vozila u ponudi`]);
    assert.equal(home.cards.length, Math.min(24, listed.length), "first page holds 24 cards");
    assert.deepEqual(home.cards, listed.slice(0, 24).map(vehicleSeoSlug), "SSR order equals the client order");
    const catalogue = observeSsr("out/rabljena-vozila.html");
    assert.equal(catalogue.countHeading, `${listed.length} vozila u ponudi`);
  });

  test("seed guard: server and client seed catalogues are identical", () => {
    assert.ok(stableEqual(staticCatalogVehicles(), vehicles), "staticCatalogVehicles() differs from the bundled app/catalog vehicles");
  });
});
