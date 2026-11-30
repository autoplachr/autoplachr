// Property 2 / Property 8: Preservation - SEO output of the static build is unchanged.
// **Validates: Requirements 3.18**
//
// Compares the SEO snapshot of every HTML file in out/ (title, meta, canonical/icon/manifest
// links, JSON-LD) plus sitemap.xml, robots.txt and manifest.webmanifest with
// measurements/before.json, which scripts/perf-report.mjs recorded on F. Preload <link> tags
// are not part of the snapshot, so later groups may add font and image preloads.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { SEO_FILES, seoSnapshot } from "../scripts/seo-snapshot.mjs";
import { DEMO_INVENTORY_ONLY } from "../src/lib/site-origin";

type Snapshot = ReturnType<typeof seoSnapshot>;
const BEFORE = ".kiro/specs/site-speed-design-audit-fix/measurements/before.json";
const before = JSON.parse(readFileSync(BEFORE, "utf8")) as { seo: Record<string, Snapshot>; seoFiles: Record<string, string | null> };

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? htmlFiles(full) : entry.name.endsWith(".html") ? [full] : [];
  });
}
const current = (): Record<string, Snapshot> => {
  assert.ok(existsSync("out/index.html"), "out/ is missing: run npm run build:site first");
  return Object.fromEntries(htmlFiles("out").map(file => ["/" + relative("out", file).split(sep).join("/"), seoSnapshot(readFileSync(file, "utf8"))]));
};
type Node = Record<string, unknown>;
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== "object") return [];
  const node = value as Node;
  return [node, ...Object.values(node).flatMap(nodes)];
}
const jsonLdNodes = (snapshot: Snapshot) => snapshot.jsonLd.flatMap(body => nodes(JSON.parse(body)));

describe("preservation-seo: static SEO output equals the F baseline (3.18)", () => {
  test("the same HTML files are emitted", () => {
    assert.deepEqual(Object.keys(current()).sort(), Object.keys(before.seo).sort());
  });

  test("title, meta, canonical and JSON-LD of every HTML file are unchanged", () => {
    const now = current();
    const changed = Object.keys(before.seo).filter(file => JSON.stringify(now[file]) !== JSON.stringify(before.seo[file]));
    for (const file of changed.slice(0, 3)) assert.deepEqual(now[file], before.seo[file], file);
    assert.deepEqual(changed, []);
  });

  test("sitemap.xml, robots.txt and manifest.webmanifest are unchanged", () => {
    for (const name of SEO_FILES) {
      const path = join("out", name);
      assert.equal(existsSync(path) ? readFileSync(path, "utf8") : null, before.seoFiles[name], name);
    }
  });

  test("every ItemList declares exactly the entries it emits", () => {
    for (const [file, snapshot] of Object.entries(current())) {
      for (const node of jsonLdNodes(snapshot).filter(item => item["@type"] === "ItemList")) {
        assert.equal(node.numberOfItems, (node.itemListElement as unknown[]).length, `${file}: ItemList count`);
      }
    }
  });

  test("the demo-inventory gate still suppresses listing URLs and offers", () => {
    assert.equal(DEMO_INVENTORY_ONLY, true, "gate flipped: listing SEO output would change");
    const snapshots = current();
    assert.ok(!jsonLdNodes(snapshots["/index.html"]).some(node => node["@type"] === "ItemList"), "homepage emits an ItemList of demo listings");
    assert.ok(!(readFileSync("out/sitemap.xml", "utf8").includes("/oglas/")), "sitemap lists demo listing URLs");
    for (const [file, snapshot] of Object.entries(snapshots)) {
      for (const node of jsonLdNodes(snapshot)) {
        if (node["@type"] === "Car" || node["@type"] === "Vehicle") assert.equal(node.offers, undefined, `${file}: listing offer emitted`);
      }
      if (file.startsWith("/oglas/")) {
        const robots = snapshot.meta.find(tag => tag.includes('name="robots"')) ?? "";
        assert.match(robots, /noindex/, `${file} must stay noindex`);
      }
    }
  });
});
