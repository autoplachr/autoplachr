// Property 2: Preservation - search, filters, URL sync and listing de-duplication are unchanged.
// **Validates: Requirements 3.7, 3.8, 3.9**
//
// Fixtures were recorded on the unfixed code F (tests/support/record-preservation.ts).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { freezeDate, FIXED_NOW } from "./support/clock";
import {
  LEGACY_QUERIES, SEARCH_RUNS, SEARCH_SEED, inventory, legacyObservations, observeSearch, readFixture, richSearch, searchUrl,
  type LegacyObservation, type SearchObservation,
} from "./support/observe";
import { installFakeWindow } from "./support/fake-window";
import { forAll } from "./support/gen";
import { initialSearch, matchVehicles, readSearch, writeSearch } from "../app/search";
import { dedupeListings } from "../app/listing-boost";

freezeDate();
const URL_KEYS = new Set([...Object.keys(initialSearch), "tab", "razgovor", "tip", "salon", "oglas"]);

describe("preservation-search: matching, sorting, counts and de-duplication (3.7, 3.9)", () => {
  test("seeded searches over seed + generated inventories give the recorded results", () => {
    const fixture = readFixture<{ data: SearchObservation[] }>("search").data;
    assert.equal(fixture.length, SEARCH_RUNS);
    for (const [run, expected] of fixture.entries()) {
      const actual = observeSearch(SEARCH_SEED + run);
      assert.deepEqual(actual, expected, `seed ${expected.seed}: search observation differs from F`);
    }
  });

  test("results on deep-cloned vehicle copies equal results on the original objects", async () => {
    await forAll(SEARCH_RUNS, SEARCH_SEED, g => {
      const s = richSearch(g);
      const list = inventory(g);
      const original = matchVehicles(list, s, FIXED_NOW).map(v => v.id);
      const clones = structuredClone(list);
      const cloned = matchVehicles(clones, s, FIXED_NOW).map(v => v.id);
      assert.deepEqual(cloned, original, "matchVehicles depends on object identity");
      assert.deepEqual(dedupeListings(matchVehicles(clones, s, FIXED_NOW)).map(v => v.id), dedupeListings(matchVehicles(list, s, FIXED_NOW)).map(v => v.id));
    });
  });
});

describe("preservation-search: URL keys and history semantics (3.7, 3.8)", () => {
  test("legacy and malformed URLs restore the recorded search state", () => {
    const fixture = readFixture<{ data: LegacyObservation[] }>("search-legacy").data;
    assert.deepEqual(fixture.map(item => item.query), LEGACY_QUERIES);
    assert.deepEqual(legacyObservations(), fixture);
  });

  test("a URL read back from the address bar is a fixed point of writeSearch(readSearch(url)) with known keys only", async () => {
    // readSearch canonicalises (e.g. karoserija in rail order), so the fixed point is the URL
    // after one read/write round, which is what a reload or a shared link reproduces.
    const query = (url: string) => (url.includes("?") ? url.slice(url.indexOf("?")) : "");
    await forAll(SEARCH_RUNS, SEARCH_SEED, g => {
      const canonical = searchUrl(readSearch(query(searchUrl(richSearch(g)))));
      assert.equal(searchUrl(readSearch(query(canonical))), canonical, "URL is not a fixed point of read/write");
      for (const key of new URLSearchParams(query(canonical)).keys()) assert.ok(URL_KEYS.has(key), `unexpected URL key ${key}`);
    });
  });

  test("drags use replaceState, discrete clicks use pushState, unchanged state writes nothing", async () => {
    await forAll(40, 7400, g => {
      const fake = installFakeWindow("/?tab=oglasi&razgovor=r1&foo=1#rezultati");
      try {
        const first = { ...richSearch(g), upit: "golf" };
        writeSearch(first, true);
        assert.deepEqual(fake.ops.map(op => op.method), ["replaceState"], "drag/typing write");
        writeSearch(first, true);
        writeSearch(first);
        assert.equal(fake.ops.length, 1, "an unchanged state must not touch history");
        const second = { ...first, upit: "octavia" };
        writeSearch(second);
        assert.deepEqual(fake.ops.map(op => op.method), ["replaceState", "pushState"], "discrete click write");
        const params = new URL(fake.current(), "https://autoplac.hr").searchParams;
        assert.equal(params.get("tab"), "oglasi");
        assert.equal(params.get("razgovor"), "r1");
        assert.equal(params.get("foo"), null, "unknown keys are dropped");
        assert.ok(fake.current().endsWith("#rezultati"), "hash is kept");
        assert.equal(params.get("upit"), "octavia");
      } finally { fake.restore(); }
    });
  });

  test("a default search writes no query string", () => {
    assert.equal(searchUrl(initialSearch), "/");
    assert.equal(searchUrl({ ...initialSearch, sortiranje: "lowest", marke: ["BMW"], karoserija: ["suv"] }), "/?marke=BMW&sortiranje=lowest&karoserija=suv");
  });
});
