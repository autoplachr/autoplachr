// Standalone visual check: headless Chrome screenshots of key routes on the local preview.
// Usage: node scripts/visual-check.mjs  (preview must be running on port 4323)
// Hard-exits after VISUAL_TIMEOUT_MS (default 90 s) so it can never hang the terminal on Windows.
//
// Environment switches (all optional):
//   VISUAL_OUT=<dir>          output folder (default .tmp-visual-check)
//   VISUAL_TIMEOUT_MS=<ms>    watchdog (default 90000)
//   VISUAL_REDUCED=1          contexts with prefers-reduced-motion: reduce (deterministic pixel diffs)
//   VISUAL_THEME=dark         opt-in dark theme through localStorage["autoplac.theme"]
//   VISUAL_DPR=<n>            deviceScaleFactor (default 1)
//   VISUAL_DEVICES=mobile     comma list of devices to run (desktop, mobile)
//   VISUAL_SHEET=1            capture the open mobile filter sheet
//   VISUAL_NET=1              log every request per route (URL, type, size, cache-control) and /api + Supabase counts
//   VISUAL_NET_LABEL=<label>  summary file measurements/network-<label>.json (default "latest")
//   VISUAL_FLOWS=1            scripted workflow steps, PASS/FAIL per step; any FAIL sets exit code 1
//   VISUAL_FLOWS_RECORD=<f>   also write the flow record to this JSON file
//   VISUAL_PRINT=1            A4 window sheet print check
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

// playwright-core is not a project dependency; load it from PLAYWRIGHT_CORE_DIR (default: %TEMP%/autoplac-visual).
const require = createRequire(join(process.env.PLAYWRIGHT_CORE_DIR ?? join(tmpdir(), "autoplac-visual"), "noop.js"));
const { chromium } = require("playwright-core");

const timeoutMs = Number(process.env.VISUAL_TIMEOUT_MS || 90_000);
const watchdog = setTimeout(() => { console.error("visual-check: watchdog timeout"); process.exit(2); }, timeoutMs);
const base = process.env.VISUAL_BASE ?? "http://localhost:4323";
const executablePath = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const routes = (process.env.VISUAL_ROUTES ?? "home=/,detail=/oglas/skoda-octavia-rs-2-0-tsi-2022-octavia,prijava=/prijava,autokuce=/autokuce,racun=/racun")
  .split(",").map(entry => entry.split("="));
const wantedDevices = process.env.VISUAL_DEVICES?.split(",").map(item => item.trim()).filter(Boolean);
const viewports = [["desktop", 1440, 900], ["mobile", 390, 844]].filter(([device]) => !wantedDevices || wantedDevices.includes(device));
const fullPage = process.env.VISUAL_FULL !== "0";
const outDir = process.env.VISUAL_OUT || ".tmp-visual-check";
const reduced = process.env.VISUAL_REDUCED === "1";
const theme = process.env.VISUAL_THEME === "dark" ? "dark" : "light";
const dpr = Number(process.env.VISUAL_DPR || 1);
const net = process.env.VISUAL_NET === "1";
const flows = process.env.VISUAL_FLOWS === "1";
const suffix = (theme === "dark" ? "-dark" : "") + (reduced ? "-reduced" : "") + (dpr !== 1 ? "-dpr" + dpr : "");
const measurements = ".kiro/specs/site-speed-design-audit-fix/measurements";

function contextOptions(width, height) {
  return { viewport: { width, height }, deviceScaleFactor: dpr, ...(reduced ? { reducedMotion: "reduce" } : {}) };
}
async function prepareContext(context) {
  await context.addInitScript(dark => {
    try { localStorage.setItem("autoplac_cookie_consent_v1", JSON.stringify({ analytics: false, marketing: false })); } catch {}
    if (dark) { try { localStorage.setItem("autoplac.theme", "dark"); } catch {} }
  }, theme === "dark");
}

// VISUAL_PRINT=1: render the A4 showroom sheet with print media and assert exactly one A4
// page with a loaded cover photo, six facts, two equipment columns, real contact and vector QR.
async function printCheck(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    try { localStorage.setItem("autoplac_cookie_consent_v1", JSON.stringify({ analytics: false, marketing: false })); } catch {}
    window.print = () => {};
  });
  const page = await context.newPage();
  const slug = (routes.find(([name]) => name === "detail") ?? routes[0])[1];
  await page.goto(base + slug + "?a4=1", { waitUntil: "load", timeout: 20_000 });
  await page.waitForSelector(".a4-sheet", { timeout: 10_000 });
  await page.waitForFunction(() => {
    const img = document.querySelector(".a4-photo img");
    return !img || (img.complete && img.naturalWidth > 0);
  }, null, { timeout: 15_000 }).catch(() => {});
  await page.emulateMedia({ media: "print" });
  await page.waitForTimeout(500);
  const stats = await page.evaluate(() => {
    const sheet = document.querySelector(".a4-sheet");
    const box = sheet.getBoundingClientRect();
    const photo = sheet.querySelector(".a4-photo img");
    const photoStyle = photo && getComputedStyle(photo);
    const equipment = sheet.querySelector(".a4-equipment ul");
    const mm = 96 / 25.4;
    return {
      widthMm: +(box.width / mm).toFixed(1), heightMm: +(box.height / mm).toFixed(1),
      overflow: sheet.scrollHeight - sheet.clientHeight,
      facts: sheet.querySelectorAll(".a4-facts > div").length,
      equipmentItems: sheet.querySelectorAll(".a4-equipment li").length,
      equipColumns: equipment ? getComputedStyle(equipment).gridTemplateColumns.trim().split(/\s+/).length : 0,
      photo: photo ? 1 : 0,
      photoLoaded: photo ? photo.complete && photo.naturalWidth > 0 : false,
      photoFit: photoStyle?.objectFit ?? "", photoMaxHeight: photoStyle?.maxHeight ?? "",
      contact: sheet.querySelector(".a4-contact")?.textContent.trim().slice(0, 90) ?? "",
      realPhone: /^\+385/.test(sheet.querySelector(".a4-contact b")?.textContent.trim() ?? ""),
      qrSvg: !!sheet.querySelector("footer svg path"),
      qrTarget: sheet.querySelector("footer svg")?.getAttribute("aria-label") ?? "",
      qrSize: sheet.querySelector("footer svg")?.getBoundingClientRect().width,
      chromeVisible: [...document.querySelectorAll(".skip-link, header, .cookie-banner, .ap-heart, .thumbnails, .inquiry, .detail-utility")]
        .filter(element => !element.closest(".a4-sheet") && element.getClientRects().length > 0)
        .map(element => element.className || element.tagName),
    };
  });
  console.log("print stats", JSON.stringify(stats));
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pdfText = pdf.toString("latin1");
  const pages = (pdfText.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  // A DOM box of 190×277 mm means nothing if Chrome emits US Letter. Assert the real MediaBox.
  const media = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(pdfText);
  const mediaBox = media ? media.slice(1).map(Number) : [];
  const a4Page = mediaBox.length === 4 && Math.abs(mediaBox[2] - 595.28) < 2 && Math.abs(mediaBox[3] - 841.89) < 2;
  console.log("pdf pages", pages, "mediaBox", JSON.stringify(mediaBox), "a4", a4Page);
  await writeFile(join(outDir, "a4-sheet.pdf"), pdf);
  await page.screenshot({ path: join(outDir, "a4-sheet-print.png"), fullPage: true });
  await context.close();
  if (pages !== 1 || !a4Page || stats.facts !== 6 || stats.photo !== 1 ||
      (stats.equipmentItems > 0 && stats.equipColumns !== 2) ||
      !stats.photoLoaded || stats.photoFit !== "cover" || stats.photoMaxHeight !== "220px" ||
      !stats.qrSvg || !/^QR kod: https:\/\//.test(stats.qrTarget) || /555/.test(stats.contact) ||
      stats.overflow > 0 || stats.chromeVisible.length > 0 ||
      Math.abs(stats.widthMm - 190) > 0.6 || Math.abs(stats.heightMm - 277) > 0.6) {
    console.error("visual-check: A4 sheet FAILED");
    process.exitCode = 1;
  }
}

// ---- VISUAL_NET -------------------------------------------------------------------------
function assetClass(url) {
  const { pathname, hostname } = new URL(url);
  if (/supabase\.co$/.test(hostname)) return "supabase";
  if (pathname.startsWith("/api/")) return "api";
  if (pathname.startsWith("/_next/static/media/") && /\.woff2?$/.test(pathname)) return "font-next-media";
  if (pathname.startsWith("/_next/static/")) return "next-static";
  if (pathname.startsWith("/fonts/")) return "fonts";
  if (pathname.startsWith("/cars/_w/")) return "cars-variant";
  if (pathname.startsWith("/cars/")) return "cars-original";
  if (pathname.startsWith("/brands/") || pathname.startsWith("/images/")) return "static-image";
  return "other";
}
function recordNetwork(page) {
  const entries = [];
  const pending = [];
  page.on("requestfinished", request => pending.push((async () => {
    const response = await request.response().catch(() => null);
    const sizes = await request.sizes().catch(() => null);
    const headers = response ? await response.allHeaders().catch(() => ({})) : {};
    entries.push({ url: request.url(), type: request.resourceType(), status: response?.status() ?? null,
      bytes: sizes?.responseBodySize ?? null, cacheControl: headers["cache-control"] ?? null, assetClass: assetClass(request.url()) });
  })()));
  return { entries, settle: () => Promise.all(pending) };
}
const netSummary = { routes: {} };

// ---- VISUAL_FLOWS -----------------------------------------------------------------------
const flowResults = [];
function step(name, status, detail) {
  flowResults.push({ step: name, status, detail, reducedMotion: reduced, theme });
  console.log(`${status.padEnd(7)} ${name}${detail ? "  " + JSON.stringify(detail) : ""}`);
  if (status === "FAIL") process.exitCode = 1;
}
async function attempt(name, fn) {
  try { await fn(); } catch (error) { step(name, "FAIL", { error: String(error?.message ?? error).split("\n")[0] }); }
}
const IOS = "cubic-bezier(0.22, 1, 0.36, 1)";
// Records every <img> that ever receives data-pending, so the photo fade check sees short-lived states.
const pendingObserver = () => {
  window.__apPendingSeen = 0;
  new MutationObserver(records => {
    for (const record of records) if (record.attributeName === "data-pending" && record.target.hasAttribute("data-pending")) window.__apPendingSeen++;
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-pending"] });
};

async function openSheet(page) {
  await page.goto(base + "/", { waitUntil: "load", timeout: 20_000 });
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: /^Filteri/ }).first().click();
  await page.waitForTimeout(600);
}

async function mobileFlows(browser) {
  const context = await browser.newContext(contextOptions(390, 844));
  await prepareContext(context);
  const page = await context.newPage();

  await attempt("sheet-open-motion", async () => {
    await openSheet(page);
    const style = await page.evaluate(() => {
      const sheet = document.querySelector("#filter-sheet");
      if (!sheet) return null;
      const css = getComputedStyle(sheet);
      return { name: css.animationName, duration: css.animationDuration, easing: css.animationTimingFunction };
    });
    const ok = reduced ? (!style || style.name === "none") : style?.duration === "0.28s" && style?.easing === IOS;
    step("sheet-open-motion", ok ? "PASS" : "FAIL", { expected: reduced ? "no animation" : "0.28s " + IOS, actual: style });
  });

  for (const [name, trigger] of [["sheet-exit-cta", "cta"], ["sheet-exit-escape", "escape"], ["sheet-exit-close-button", "x"]]) {
    await attempt(name, async () => {
      await openSheet(page);
      const sample = await page.evaluate(async how => {
        const sheet = document.querySelector("#filter-sheet");
        if (!sheet) return { error: "sheet not open" };
        if (how === "cta") [...sheet.querySelectorAll("button")].find(button => /^Prikaži/.test(button.textContent.trim()))?.click();
        if (how === "x") [...sheet.querySelectorAll("button")].find(button => /zatvori/i.test(button.getAttribute("aria-label") ?? ""))?.click();
        if (how === "escape") sheet.dispatchEvent(new Event("cancel", { cancelable: true }));
        await new Promise(resolve => setTimeout(resolve, 50));
        const at50 = document.querySelector("#filter-sheet");
        const result = { presentAt50ms: !!at50, closingAt50ms: !!at50?.hasAttribute("data-closing") };
        await new Promise(resolve => setTimeout(resolve, 450));
        result.presentAt500ms = !!document.querySelector("#filter-sheet");
        const active = document.activeElement;
        result.focus = !active || active === document.body ? "body" : active.tagName.toLowerCase() + ":" + (active.getAttribute("aria-label") ?? active.textContent ?? "").trim().slice(0, 30);
        return result;
      }, trigger);
      const ok = !sample.error && !sample.presentAt500ms && (reduced ? !sample.presentAt50ms : sample.presentAt50ms);
      step(name, ok ? "PASS" : "FAIL", { expected: reduced ? "removed immediately" : "present at 50 ms, removed by 500 ms", actual: sample });
    });
  }

  await attempt("drawer-exit", async () => {
    await page.goto(base + "/", { waitUntil: "load", timeout: 20_000 });
    await page.waitForTimeout(1000);
    await page.getByRole("button", { name: "Otvori izbornik" }).click();
    await page.waitForTimeout(400);
    const sample = await page.evaluate(async () => {
      const nav = document.getElementById("site-mobile-nav");
      const css = getComputedStyle(nav);
      const open = { name: css.animationName, duration: css.animationDuration, easing: css.animationTimingFunction };
      document.querySelector('[aria-controls="site-mobile-nav"]').click();
      await new Promise(resolve => setTimeout(resolve, 50));
      const visibleAt50ms = !nav.hidden;
      await new Promise(resolve => setTimeout(resolve, 450));
      return { open, visibleAt50ms, hiddenAt500ms: nav.hidden, siteMobileNavClassMatches: document.querySelectorAll(".site-mobile-nav").length };
    });
    step("info-site-mobile-nav-class", "INFO", { elementsWithClass: sample.siteMobileNavClassMatches });
    const openOk = reduced ? sample.open.name === "none" : sample.open.duration === "0.28s" && sample.open.easing === IOS;
    const ok = openOk && sample.hiddenAt500ms && (reduced ? !sample.visibleAt50ms : sample.visibleAt50ms);
    step("drawer-exit", ok ? "PASS" : "FAIL", { expected: reduced ? "no animation, hidden immediately" : "0.28s ios open, visible at 50 ms, hidden by 500 ms", actual: sample });
  });
  await context.close();
}

async function desktopFlows(browser) {
  const context = await browser.newContext(contextOptions(1440, 900));
  await prepareContext(context);
  await context.addInitScript(pendingObserver);
  const page = await context.newPage();
  const home = async () => { await page.goto(base + "/", { waitUntil: "load", timeout: 20_000 }); await page.waitForTimeout(1200); };

  await attempt("grid-fade", async () => {
    await home();
    const sample = await page.evaluate(async () => {
      const grid = () => document.querySelector("article.ap-card")?.parentElement;
      const pill = [...document.querySelectorAll('[role="group"][aria-label="Karoserija"] button')].find(button => button.textContent.trim() === "Limuzina" && button.offsetParent);
      if (!pill || !grid()) return { error: "pill or grid missing" };
      pill.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const target = grid();
      const animations = target ? target.getAnimations().map(animation => ({ keys: animation.effect.getKeyframes().flatMap(frame => Object.keys(frame).filter(key => !["offset", "easing", "composite", "computedOffset"].includes(key))), duration: animation.effect.getTiming().duration, easing: animation.effect.getTiming().easing })) : [];
      return { url: location.search, animations };
    });
    const opacity = (sample.animations ?? []).filter(animation => animation.keys.includes("opacity"));
    const ok = !sample.error && (reduced ? sample.animations.length === 0 : opacity.length === 1 && opacity[0].duration <= 200 && opacity[0].keys.every(key => key === "opacity"));
    step("grid-fade", ok ? "PASS" : "FAIL", { expected: reduced ? "no animation" : "one opacity animation <= 200 ms", actual: sample });
  });

  await attempt("card-enter", async () => {
    await home();
    const sample = await page.evaluate(async () => {
      const cards = () => [...document.querySelectorAll("article.ap-card")];
      const initial = cards().length;
      const initialEnter = cards().filter(card => card.hasAttribute("data-enter")).length;
      const more = [...document.querySelectorAll("button")].find(button => /^Prikaži još vozila/.test(button.textContent.trim()));
      if (!more) return { error: "no Prikaži još vozila button", initial };
      more.click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const all = cards();
      return { initial, initialEnter, after: all.length,
        enterOnFirst: all.slice(0, initial).filter(card => card.hasAttribute("data-enter")).length,
        enterOnAppended: all.slice(initial).filter(card => card.hasAttribute("data-enter")).length,
        animatingAppended: all.slice(initial).filter(card => card.getAnimations().length > 0).length };
    });
    const appended = (sample.after ?? 0) - (sample.initial ?? 0);
    const ok = !sample.error && appended > 0 && sample.enterOnFirst === 0 && sample.initialEnter === 0
      && (reduced ? sample.animatingAppended === 0 : sample.enterOnAppended === appended && sample.animatingAppended > 0);
    step("card-enter", ok ? "PASS" : "FAIL", { expected: reduced ? "no animation on appended cards" : "data-enter + animation only on appended cards", actual: sample });
  });

  await attempt("photo-fade", async () => {
    await home();
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(resolve => setTimeout(resolve, 80)); }
    });
    await page.waitForTimeout(1500);
    const sample = await page.evaluate(() => {
      const lazy = [...document.querySelectorAll('article.ap-card img[loading="lazy"]')];
      const css = lazy[0] ? getComputedStyle(lazy[0]) : null;
      return { lazyCount: lazy.length, pendingSeen: window.__apPendingSeen ?? 0,
        transition: css ? { property: css.transitionProperty, duration: css.transitionDuration, easing: css.transitionTimingFunction } : null,
        notOpaque: lazy.filter(img => img.complete && getComputedStyle(img).opacity !== "1").length };
    });
    const props = sample.transition?.property.split(",").map(item => item.trim()) ?? [];
    const index = props.indexOf("opacity");
    const duration = index >= 0 ? sample.transition.duration.split(",").map(item => item.trim())[index] : null;
    const easing = index >= 0 ? sample.transition.easing.split(/,\s*(?![^()]*\))/).map(item => item.trim())[index] : null;
    const seconds = duration ? parseFloat(duration) : 0;
    const ok = sample.lazyCount > 0 && sample.notOpaque === 0
      && (reduced ? true : sample.pendingSeen > 0 && seconds >= 0.2 && seconds <= 0.3 && easing === IOS);
    step("photo-fade", ok ? "PASS" : "FAIL", { expected: reduced ? "final state immediately" : "data-pending fade, 200-300 ms ios opacity", actual: { ...sample, opacityDuration: duration, opacityEasing: easing } });
  });

  await attempt("screen-fade", async () => {
    await home();
    const sample = await page.evaluate(async () => {
      const link = [...document.querySelectorAll('nav[aria-label="Glavna navigacija"] a')].find(a => a.getAttribute("href") === "/autokuce");
      if (!link) return { error: "nav link missing" };
      link.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const main = document.getElementById("glavni-sadrzaj");
      return { path: location.pathname, animations: main.getAnimations().length };
    });
    const ok = !sample.error && sample.path === "/autokuce" && (reduced ? sample.animations === 0 : sample.animations === 1);
    step("screen-fade", ok ? "PASS" : "FAIL", { expected: reduced ? "no animation" : "one animation on #glavni-sadrzaj", actual: sample });
  });

  await attempt("guest-save", async () => {
    await home();
    const sample = await page.evaluate(async () => {
      localStorage.removeItem("autoplac.saved");
      const heart = document.querySelector("article.ap-card button[aria-pressed]");
      const before = heart.getAttribute("aria-pressed");
      heart.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const after = heart.getAttribute("aria-pressed");
      const stored = JSON.parse(localStorage.getItem("autoplac.saved") ?? "[]");
      heart.click();
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      return { before, afterOneFrame: after, stored: stored.length, restored: heart.getAttribute("aria-pressed") };
    });
    const ok = sample.before === "false" && sample.afterOneFrame === "true" && sample.stored === 1 && sample.restored === "false";
    step("guest-save", ok ? "PASS" : "FAIL", { actual: sample });
  });

  // CarImage fallback (preservation 3.11): local copy fails -> remote source, both fail -> placeholder.
  // Requests are intercepted, so the remote host is never contacted.
  await attempt("photo-fallback", async () => {
    const photo = JSON.parse(await readFile("app/photos.json", "utf8"))["bmw-g20"][0];
    const local = await readFile(join("public", photo.backup));
    const isLocalCopy = url => { const { origin, pathname } = new URL(url); return origin === new URL(base).origin && pathname.startsWith("/cars/") && /bmw-g20-1\.[a-z]+$/i.test(pathname); };
    const isRemote = url => url === photo.src;
    const sample = async () => page.evaluate(() => {
      const card = [...document.querySelectorAll("article.ap-card")].find(item => item.querySelector('a[href$="-g20"]'));
      const img = card?.querySelector(".vehicle-photo img");
      return { card: !!card, src: img?.getAttribute("src") ?? null, rendered: !!img && img.complete && img.naturalWidth > 0,
        placeholder: !!card?.querySelector('[aria-label="Fotografija nije dostupna"]') };
    });
    await page.route(url => isLocalCopy(url.href), route => route.abort());
    await page.route(url => isRemote(url.href), route => route.fulfill({ status: 200, contentType: "image/webp", body: local }));
    await home();
    await page.waitForTimeout(800);
    const remote = await sample();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route(url => isLocalCopy(url.href) || isRemote(url.href), route => route.abort());
    await home();
    await page.waitForTimeout(800);
    const none = await sample();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const ok = remote.card && remote.src === photo.src && remote.rendered && !remote.placeholder && none.card && none.placeholder && !none.src;
    step("photo-fallback", ok ? "PASS" : "FAIL", { expected: "local fails -> remote rendered; both fail -> placeholder", actual: { remote, none } });
  });

  await attempt("predaj-oglas-guest", async () => {
    await home();
    await page.getByRole("button", { name: "Predaj oglas, 0 eura" }).first().click();
    await page.waitForTimeout(800);
    const url = new URL(page.url());
    const ok = url.pathname === "/prijava" && url.searchParams.get("next") === "/predaj-oglas";
    step("predaj-oglas-guest", ok ? "PASS" : "FAIL", { actual: url.pathname + url.search });
  });
  await context.close();

  const why = process.env.VISUAL_TEST_EMAIL && process.env.VISUAL_TEST_PASSWORD ? "signed-in steps are scripted in G10 (task 13.2)" : "no VISUAL_TEST_EMAIL / VISUAL_TEST_PASSWORD supplied";
  for (const name of ["signed-in-account-tabs", "signed-in-heart-requests", "signed-in-draft"]) step(name, "NOT_RUN", { reason: why });
}

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
// A failure must never be swallowed by the final process.exit(): record and re-report it.
let failure;
try {
  if (process.env.VISUAL_PRINT === "1") await printCheck(browser).catch(error => { failure = error; });
  if (flows) {
    if (viewports.some(([device]) => device === "mobile")) await mobileFlows(browser);
    if (viewports.some(([device]) => device === "desktop")) await desktopFlows(browser);
    const record = { kind: "visual-flows", createdAt: new Date().toISOString(), base, reducedMotion: reduced, theme, steps: flowResults };
    await writeFile(join(outDir, "flows" + suffix + ".json"), JSON.stringify(record, null, 1) + "\n");
    if (process.env.VISUAL_FLOWS_RECORD) {
      await mkdir(dirname(process.env.VISUAL_FLOWS_RECORD), { recursive: true });
      await writeFile(process.env.VISUAL_FLOWS_RECORD, JSON.stringify(record, null, 1) + "\n");
    }
  } else {
    for (const [device, width, height] of viewports) {
      const context = await browser.newContext(contextOptions(width, height));
      await prepareContext(context);
      const page = await context.newPage();
      for (const [name, path] of routes) {
        const log = net ? recordNetwork(page) : null;
        await page.goto(base + path, { waitUntil: "load", timeout: 20_000 });
        await page.waitForTimeout(1500);
        if (process.env.VISUAL_SCROLL) await page.evaluate(selector => document.querySelector(selector)?.scrollIntoView(), process.env.VISUAL_SCROLL);
        const file = join(outDir, `${name}-${device}${suffix}.png`);
        await page.screenshot({ path: file, fullPage });
        console.log("saved", file);
        if (log) {
          await log.settle();
          page.removeAllListeners("requestfinished");
          const key = `${name}-${device}@${dpr}`;
          await writeFile(join(outDir, `network-${name}-${device}${suffix}.json`), JSON.stringify(log.entries, null, 1) + "\n");
          const classes = {};
          for (const entry of log.entries) {
            const bucket = classes[entry.assetClass] ??= { requests: 0, bytes: 0, cacheControl: [] };
            bucket.requests++; bucket.bytes += entry.bytes ?? 0;
            if (!bucket.cacheControl.includes(String(entry.cacheControl))) bucket.cacheControl.push(String(entry.cacheControl));
          }
          const images = log.entries.filter(entry => entry.type === "image");
          netSummary.routes[key] = { route: path, device, width, height, dpr, requests: log.entries.length,
            apiRequests: log.entries.filter(entry => entry.assetClass === "api").map(entry => new URL(entry.url).pathname),
            supabaseRequests: log.entries.filter(entry => entry.assetClass === "supabase").length,
            imageBytes: images.reduce((sum, entry) => sum + (entry.bytes ?? 0), 0), imageRequests: images.length,
            document: log.entries.find(entry => entry.type === "document")?.cacheControl ?? null, classes };
          console.log(`net ${key}: ${log.entries.length} requests, api ${netSummary.routes[key].apiRequests.length}, images ${netSummary.routes[key].imageBytes} B`);
        }
      }
      // VISUAL_SHEET=1: open the mobile filter sheet on the homepage and capture it.
      if (process.env.VISUAL_SHEET === "1" && device === "mobile") {
        await page.goto(base + "/", { waitUntil: "load", timeout: 20_000 });
        await page.waitForTimeout(1200);
        await page.getByRole("button", { name: /^Filteri/ }).first().click();
        await page.waitForTimeout(600);
        const file = join(outDir, `sheet-mobile${suffix}.png`);
        await page.screenshot({ path: file });
        console.log("saved", file);
      }
      await context.close();
    }
    if (net) {
      const label = process.env.VISUAL_NET_LABEL || "latest";
      const target = join(measurements, `network-${label}.json`);
      await mkdir(measurements, { recursive: true });
      const previous = existsSync(target) ? JSON.parse(await readFile(target, "utf8")) : { kind: "visual-net", label, routes: {} };
      Object.assign(previous.routes, netSummary.routes);
      previous.updatedAt = new Date().toISOString();
      await writeFile(target, JSON.stringify(previous, null, 1) + "\n");
      console.log("visual-check: wrote", target);
    }
  }
} finally {
  await browser.close();
  clearTimeout(watchdog);
  if (failure) {
    console.error("visual-check: print check FAILED", String(failure?.message ?? failure).split("\n")[0]);
    process.exit(1);
  }
  process.exit(process.exitCode ?? 0);
}
