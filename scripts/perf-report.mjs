// Report-only build measurement for the site-speed spec. Reads .next/ and out/, never changes them.
// Usage: node scripts/perf-report.mjs <label>            -> measurements/<label>.json
//        node scripts/perf-report.mjs --modules <label>  -> measurements/<label>.json (needs an AUTOPLAC_ANALYZE=1 build)
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join, posix, relative, sep } from "node:path";
import { tsImport } from "tsx/esm/api";
import { SEO_FILES, seoSnapshot } from "./seo-snapshot.mjs";

const args = process.argv.slice(2);
const modulesMode = args.includes("--modules");
const label = args.find(arg => !arg.startsWith("--")) ?? (modulesMode ? "modules" : "report");
const outDir = "out";
const measurements = ".kiro/specs/site-speed-design-audit-fix/measurements";
const KB = bytes => +(bytes / 1024).toFixed(1);

if (!existsSync(outDir) || !existsSync(".next/app-build-manifest.json")) {
  console.error("perf-report: run `npm run build:site` first (out/ and .next/ are required)");
  process.exit(1);
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  }));
  return files.flat();
}
const toUrl = file => "/" + relative(outDir, file).split(sep).join("/");
const fileSize = async url => {
  try { return (await stat(join(outDir, decodeURIComponent(url.split("?")[0])))).size; } catch { return null; }
};
const attr = (tag, name) => {
  const match = new RegExp("\\s" + name + "=(\"([^\"]*)\"|'([^']*)')", "i").exec(tag);
  return match ? (match[2] ?? match[3]).replace(/&amp;/g, "&") : undefined;
};

const appManifest = JSON.parse(await readFile(".next/app-build-manifest.json", "utf8")).pages;
const buildManifest = JSON.parse(await readFile(".next/build-manifest.json", "utf8"));
const rootMain = buildManifest.rootMainFiles ?? [];
const polyfills = buildManifest.polyfillFiles ?? [];

async function jsSet(files) {
  const unique = [...new Set(files.filter(file => file.endsWith(".js")))];
  let raw = 0, gzip = 0;
  const list = [];
  for (const file of unique) {
    const path = join(".next", file);
    const body = existsSync(path) ? await readFile(path) : await readFile(join(outDir, "_next", file)).catch(() => null);
    if (!body) { list.push({ file, raw: null }); continue; }
    const z = gzipSync(body, { level: 9 }).length;
    raw += body.length; gzip += z;
    list.push({ file, raw: body.length, gzip: z });
  }
  list.sort((a, b) => (b.raw ?? 0) - (a.raw ?? 0));
  return { rawBytes: raw, gzipBytes: gzip, rawKB: KB(raw), gzipKB: KB(gzip), files: list };
}

// Representative HTML file -> app-router page key.
const allFiles = await walk(outDir);
const htmlFiles = allFiles.filter(file => file.endsWith(".html"));
const firstMatch = pattern => htmlFiles.map(toUrl).find(url => pattern.test(url));
const routes = [
  ["/", "/index.html", "/page"],
  ["/oglas/<slug>", process.env.PERF_DETAIL_HTML ?? (htmlFiles.map(toUrl).includes("/oglas/skoda-octavia-rs-2-0-tsi-2022-varazdin-octavia.html") ? "/oglas/skoda-octavia-rs-2-0-tsi-2022-varazdin-octavia.html" : firstMatch(/^\/oglas\/[^/]+\.html$/)), "/oglas/[slug]/page"],
  ["/racun", "/racun.html", "/[section]/page"],
  ["/prijava", "/prijava.html", "/[section]/page"],
  ["/autokuce", "/autokuce.html", "/autokuce/page"],
  ["/procjena-cijene", "/procjena-cijene.html", "/[section]/page"],
  ["/ppmv-kalkulator", "/ppmv-kalkulator.html", "/[section]/page"],
  ["/rabljena-vozila", "/rabljena-vozila.html", "/rabljena-vozila/page"],
  ["/rabljena-vozila/<slug>", firstMatch(/^\/rabljena-vozila\/[^/]+\.html$/), "/rabljena-vozila/[slug]/page"],
  ["/grad/<slug>", firstMatch(/^\/grad\/[^/]+\.html$/), "/grad/[citySlug]/page"],
].filter(([, html]) => html && existsSync(join(outDir, html)));

function sizesSlot(sizes, viewportWidth) {
  if (!sizes) return viewportWidth;
  for (const part of sizes.split(",").map(item => item.trim())) {
    const media = /^\(max-width:\s*(\d+)px\)\s+(.+)$/.exec(part);
    const length = media ? media[2] : part;
    if (media && viewportWidth > Number(media[1])) continue;
    const vw = /^(\d+(?:\.\d+)?)vw$/.exec(length);
    const px = /^(\d+(?:\.\d+)?)px$/.exec(length);
    if (vw) return viewportWidth * Number(vw[1]) / 100;
    if (px) return Number(px[1]);
  }
  return viewportWidth;
}
const viewports = [["390@1", 390, 1], ["390@2", 390, 2], ["390@3", 390, 3], ["1440@1", 1440, 1], ["1440@2", 1440, 2]];
async function pickedBytes(preloads) {
  const result = {};
  for (const [key, width, dpr] of viewports) {
    let total = 0;
    const picks = [];
    for (const preload of preloads) {
      let url = preload.href;
      if (preload.imagesrcset) {
        const candidates = preload.imagesrcset.split(/,\s+/).map(item => {
          const [candidate, descriptor = "1x"] = item.trim().split(/\s+/);
          return { url: candidate, w: descriptor.endsWith("w") ? Number(descriptor.slice(0, -1)) : null, x: descriptor.endsWith("x") ? Number(descriptor.slice(0, -1)) : null };
        });
        const needed = sizesSlot(preload.imagesizes, width) * dpr;
        const byWidth = candidates.filter(c => c.w).sort((a, b) => a.w - b.w);
        if (byWidth.length) url = (byWidth.find(c => c.w >= needed) ?? byWidth.at(-1)).url;
        else url = (candidates.sort((a, b) => a.x - b.x).find(c => c.x >= dpr) ?? candidates.at(-1)).url;
      }
      const bytes = url?.startsWith("/") ? await fileSize(url) : null;
      total += bytes ?? 0;
      picks.push({ url, bytes });
    }
    result[key] = { bytes: total, KB: KB(total), picks };
  }
  return result;
}

let seedIds = [];
try {
  const catalog = await tsImport("../app/catalog.ts", import.meta.url);
  seedIds = catalog.vehicles.map(vehicle => vehicle.id);
} catch (error) {
  console.warn("perf-report: seed catalogue not loadable:", error.message);
}

async function routeReport([route, htmlUrl, pageKey]) {
  const html = await readFile(join(outDir, htmlUrl), "utf8");
  const styles = [...html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g)].map(([, css]) => css);
  const rsc = [...html.matchAll(/<script>(self\.__next_f\.push\([\s\S]*?)<\/script>/g)].map(([, body]) => body);
  const rscText = rsc.join("");
  const scriptTags = [...html.matchAll(/<script\s[^>]*src="([^"]+)"[^>]*>/g)];
  const htmlScripts = scriptTags.map(([tag, src]) => ({ src, noModule: /\snomodule/i.test(tag) }));
  const linkTags = [...html.matchAll(/<link\s[^>]*>/gi)].map(([tag]) => tag);
  const imagePreloads = linkTags.filter(tag => /rel="preload"/.test(tag) && /as="image"/.test(tag)).map(tag => ({
    href: attr(tag, "href"), imagesrcset: attr(tag, "imageSrcSet") ?? attr(tag, "imagesrcset"), imagesizes: attr(tag, "imageSizes") ?? attr(tag, "imagesizes"), fetchpriority: attr(tag, "fetchPriority") ?? attr(tag, "fetchpriority"),
  }));
  const fontPreloads = linkTags.filter(tag => /rel="preload"/.test(tag) && /as="font"/.test(tag)).map(tag => attr(tag, "href"));
  const manifestFiles = [...polyfills, ...rootMain, ...(appManifest["/layout"] ?? []), ...(pageKey ? appManifest[pageKey] ?? [] : [])];
  const fromManifest = await jsSet(manifestFiles);
  const fromHtml = await jsSet(htmlScripts.map(s => s.src.replace(/^\/_next\//, "")));
  const fromHtmlModern = await jsSet(htmlScripts.filter(s => !s.noModule).map(s => s.src.replace(/^\/_next\//, "")));
  // Match `"id":"<seed id>"` inside the flight payload (quotes are backslash-escaped there),
  // so short ids such as `a4` do not match CSS or copy text.
  const seedHits = seedIds.filter(id => new RegExp('\\\\*"id\\\\*":\\\\*"' + id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '\\\\*"').test(rscText));
  return {
    route, html: htmlUrl, pageKey,
    htmlBytes: Buffer.byteLength(html), htmlKB: KB(Buffer.byteLength(html)),
    inlineStyleBytes: styles.reduce((sum, css) => sum + Buffer.byteLength(css), 0),
    inlineStyleKB: KB(styles.reduce((sum, css) => sum + Buffer.byteLength(css), 0)),
    rscPayloadBytes: Buffer.byteLength(rscText), rscPayloadKB: KB(Buffer.byteLength(rscText)),
    seedIdsInPayload: seedHits.length, seedCount: seedIds.length, seedIdSample: seedHits.slice(0, 5),
    firstLoadJs: {
      manifest: { rawKB: fromManifest.rawKB, gzipKB: fromManifest.gzipKB, rawBytes: fromManifest.rawBytes, gzipBytes: fromManifest.gzipBytes, files: fromManifest.files },
      html: { rawKB: fromHtml.rawKB, gzipKB: fromHtml.gzipKB, rawBytes: fromHtml.rawBytes, gzipBytes: fromHtml.gzipBytes },
      htmlModernOnly: { rawKB: fromHtmlModern.rawKB, gzipKB: fromHtmlModern.gzipKB, rawBytes: fromHtmlModern.rawBytes, gzipBytes: fromHtmlModern.gzipBytes },
      htmlScripts,
      onlyInHtml: htmlScripts.map(s => s.src.replace(/^\/_next\//, "")).filter(file => !manifestFiles.includes(file)),
      onlyInManifest: manifestFiles.filter(file => file.endsWith(".js") && !htmlScripts.some(s => s.src.endsWith(file))),
    },
    imagePreloads, preloadedImageBytes: await pickedBytes(imagePreloads), fontPreloads,
  };
}

async function modulesReport() {
  const home = await routeReport(routes[0]);
  const chunks = [];
  for (const { file, raw } of home.firstLoadJs.manifest.files) {
    const mapPath = join(".next", file + ".map");
    if (!existsSync(mapPath)) { chunks.push({ file, raw, map: false }); continue; }
    const map = JSON.parse(await readFile(mapPath, "utf8"));
    const perSource = new Map();
    (map.sources ?? []).forEach((source, index) => {
      const clean = source.replace(/^webpack:\/\/(_N_E\/)?/, "").replace(/^\.\//, "").replace(/\?.*$/, "");
      const length = map.sourcesContent?.[index]?.length ?? 0;
      perSource.set(clean, (perSource.get(clean) ?? 0) + length);
    });
    const sources = [...perSource].map(([source, chars]) => ({ source, chars })).sort((a, b) => b.chars - a.chars);
    const packages = new Map();
    for (const { source, chars } of sources) {
      const pkg = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(source)?.[1] ?? (source.startsWith("app/") || source.startsWith("src/") ? posix.dirname(source) : "other");
      packages.set(pkg, (packages.get(pkg) ?? 0) + chars);
    }
    chunks.push({ file, raw, map: true, sourceCount: sources.length,
      groups: [...packages].map(([group, chars]) => ({ group, chars })).sort((a, b) => b.chars - a.chars),
      sources: sources.slice(0, 120) });
  }
  return { kind: "perf-modules", label, createdAt: new Date().toISOString(), route: "/", chunks };
}

async function fullReport() {
  const perRoute = [];
  for (const route of routes) perRoute.push(await routeReport(route));
  const seo = {};
  for (const file of htmlFiles) seo[toUrl(file)] = seoSnapshot(await readFile(file, "utf8"));
  const extra = {};
  for (const name of SEO_FILES) {
    extra[name] = existsSync(join(outDir, name)) ? await readFile(join(outDir, name), "utf8") : null;
  }
  return {
    kind: "perf-report", label, createdAt: new Date().toISOString(),
    totals: { htmlFiles: htmlFiles.length, rootMainFiles: rootMain, polyfillFiles: polyfills },
    routes: perRoute, seo, seoFiles: extra,
  };
}

const report = modulesMode ? await modulesReport() : await fullReport();
await mkdir(measurements, { recursive: true });
const target = join(measurements, label + ".json");
await writeFile(target, JSON.stringify(report, null, 1) + "\n");
if (modulesMode) {
  for (const chunk of report.chunks) {
    console.log(`${chunk.file}  ${KB(chunk.raw ?? 0)} KB`);
    for (const group of (chunk.groups ?? []).slice(0, 12)) console.log(`   ${group.group}: ${KB(group.chars)} K chars`);
  }
} else {
  for (const r of report.routes) {
    console.log(`${r.route.padEnd(24)} JS ${String(r.firstLoadJs.manifest.rawKB).padStart(7)} KB raw / ${String(r.firstLoadJs.manifest.gzipKB).padStart(6)} KB gz | HTML ${r.htmlKB} KB | CSS ${r.inlineStyleKB} KB | RSC ${r.rscPayloadKB} KB | seeds ${r.seedIdsInPayload} | img preloads ${r.imagePreloads.length} (${r.preloadedImageBytes["390@1"].KB} KB @390x1) | fonts ${r.fontPreloads.length}`);
  }
}
console.log("perf-report: wrote", target);
