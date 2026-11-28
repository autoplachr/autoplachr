// Standalone visual check: headless Chrome screenshots of key routes on the local preview.
// Usage: node scripts/visual-check.mjs  (preview must be running on port 4323)
// Hard-exits after 90 s so it can never hang the terminal on Windows.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";

// playwright-core is not a project dependency; load it from PLAYWRIGHT_CORE_DIR (default: %TEMP%/autoplac-visual).
const require = createRequire(join(process.env.PLAYWRIGHT_CORE_DIR ?? join(tmpdir(), "autoplac-visual"), "noop.js"));
const { chromium } = require("playwright-core");

const watchdog = setTimeout(() => { console.error("visual-check: watchdog timeout"); process.exit(2); }, 90_000);
const base = process.env.VISUAL_BASE ?? "http://localhost:4323";
const executablePath = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const routes = (process.env.VISUAL_ROUTES ?? "home=/,detail=/oglas/skoda-octavia-rs-2-0-tsi-2022-varazdin-octavia,prijava=/prijava,autokuce=/autokuce,racun=/racun")
  .split(",").map(entry => entry.split("="));
const viewports = [["desktop", 1440, 900], ["mobile", 390, 844]];
const fullPage = process.env.VISUAL_FULL !== "0";

// VISUAL_PRINT=1: render the A4 window sheet with print media, assert exactly one A4 page, no <img>, vector QR.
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
  await page.emulateMedia({ media: "print" });
  await page.waitForTimeout(500);
  const stats = await page.evaluate(() => {
    const sheet = document.querySelector(".a4-sheet");
    const box = sheet.getBoundingClientRect();
    const mm = 96 / 25.4;
    return {
      widthMm: +(box.width / mm).toFixed(1), heightMm: +(box.height / mm).toFixed(1),
      overflow: sheet.scrollHeight - sheet.clientHeight,
      images: sheet.querySelectorAll("img, picture, canvas, video").length,
      qrSvg: !!sheet.querySelector("footer svg path"), qrSize: sheet.querySelector("footer svg")?.getBoundingClientRect().width,
    };
  });
  console.log("print stats", JSON.stringify(stats));
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  console.log("pdf pages", pages);
  await writeFile(".tmp-visual-check/a4-sheet.pdf", pdf);
  await page.screenshot({ path: ".tmp-visual-check/a4-sheet-print.png", fullPage: true });
  await context.close();
  if (pages !== 1 || stats.images !== 0 || !stats.qrSvg || stats.overflow > 0 || Math.abs(stats.widthMm - 186) > 0.6 || Math.abs(stats.heightMm - 273) > 0.6) {
    console.error("visual-check: A4 sheet FAILED");
    process.exitCode = 1;
  }
}
await mkdir(".tmp-visual-check", { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-gpu"] });
try {
  if (process.env.VISUAL_PRINT === "1") await printCheck(browser);
  for (const [device, width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    await context.addInitScript(() => {
      try { localStorage.setItem("autoplac_cookie_consent_v1", JSON.stringify({ analytics: false, marketing: false })); } catch {}
    });
    const page = await context.newPage();
    for (const [name, path] of routes) {
      await page.goto(base + path, { waitUntil: "load", timeout: 20_000 });
      await page.waitForTimeout(1500);
      if (process.env.VISUAL_SCROLL) await page.evaluate(selector => document.querySelector(selector)?.scrollIntoView(), process.env.VISUAL_SCROLL);
      const file = `.tmp-visual-check/${name}-${device}.png`;
      await page.screenshot({ path: file, fullPage });
      console.log("saved", file);
    }
    // VISUAL_SHEET=1: open the mobile filter sheet on the homepage and capture it.
    if (process.env.VISUAL_SHEET === "1" && device === "mobile") {
      await page.goto(base + "/", { waitUntil: "load", timeout: 20_000 });
      await page.waitForTimeout(1200);
      await page.getByRole("button", { name: /^Filteri/ }).first().click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: ".tmp-visual-check/sheet-mobile.png" });
      console.log("saved .tmp-visual-check/sheet-mobile.png");
    }
    await context.close();
  }
} finally {
  await browser.close();
  clearTimeout(watchdog);
  process.exit(process.exitCode ?? 0);
}
