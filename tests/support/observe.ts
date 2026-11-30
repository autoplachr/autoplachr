// Observation functions for the Property 2 (preservation) tests.
//
// Each function observes the code as it is now and returns plain JSON. On the unfixed code F,
// tests/support/record-preservation.ts wrote these observations to tests/fixtures/preservation/.
// The preservation tests re-run the same functions and require identical output, so any
// behaviour change outside the bug condition shows up as a fixture diff.
//
// Everything that reads the clock runs under tests/support/clock.ts `freezeDate()`.
import "./react-global";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { Account } from "../../app/account-api";
import { cities, fuels, gears, marketValuation, vehicles as seedVehicles, type Photo, type Vehicle } from "../../app/catalog";
import { dedupeListings } from "../../app/listing-boost";
import { collections, matchVehicles, readSearch, searchFilterCount, writeSearch, type Search } from "../../app/search";
import * as session from "../../app/session-sync";
import { CatalogCard, dealPill } from "../../app/vehicle-card";
import { CarImage } from "../../src/components/CarImage";
import { croatianCounties } from "../../src/data/croatia-locations";
import worker from "../../worker/index.mjs";
import { installFakeWindow } from "./fake-window";
import { FIXED_NOW } from "./clock";
import { Gen, account as arbAccount, search as arbSearch, sessionScript, vehicle as arbVehicle, vehicles as arbVehicles } from "./gen";

export const FIXTURES = "tests/fixtures/preservation";
export const fixturePath = (name: string) => join(FIXTURES, name + ".json");
export function readFixture<T>(name: string): T {
  return JSON.parse(readFileSync(fixturePath(name), "utf8")) as T;
}

const ids = (list: Vehicle[]) => list.map(item => item.id);

// ---------------------------------------------------------------------------------------
// Search (3.7, 3.8, 3.9)

/** gen.search plus the remaining rail / Više filtera keys. */
export function richSearch(g: Gen): Search {
  const base = arbSearch(g);
  // A third of the runs are broad (sort plus at most one facet) so result lists stay long.
  if (g.bool(0.35)) {
    const broad: Search = { ...base, upit: "", karoserija: [], cijena: "", km: "", opcije: [], samoPrilike: false, marke: g.bool(0.5) ? base.marke.slice(0, 1) : [] };
    return g.bool(0.3) ? { ...broad, sortiranje: "rating" } : broad;
  }
  return {
    ...base,
    cijenaOd: g.bool(0.2) ? String(g.int(3, 20) * 1000) : "",
    godiste: g.bool(0.2) ? String(g.int(2012, 2022)) : "",
    gorivo: g.bool(0.2) ? g.pick(fuels) : "",
    mjenjac: g.bool(0.2) ? g.pick(gears) : "",
    grad: g.bool(0.15) ? g.pick([...cities, ...croatianCounties]) : "",
    kolekcija: g.bool(0.12) ? g.pick(collections) : "",
    sortiranje: g.bool(0.1) ? "rating" : base.sortiranje,
  };
}

/** Seed catalogue plus generated listings, in a seeded order. */
export function inventory(g: Gen): Vehicle[] {
  const list = [...seedVehicles, ...arbVehicles(g, 0, 25)];
  // Re-published copies (new id, same title + mileage) so dedupeListings has work to do.
  const copies = g.array(index => ({ ...g.pick(list), id: "dup-" + index + "-" + g.int(1, 1e6), price: g.int(30, 900) * 100 }), 0, 4);
  return g.shuffle([...list, ...copies]);
}

/** URL `writeSearch` produces for `s` from a clean `/` (push, not replace). */
export function searchUrl(s: Search, start = "/") {
  const fake = installFakeWindow(start);
  try { writeSearch(s); return fake.current(); } finally { fake.restore(); }
}

export type SearchObservation = {
  seed: number; url: string; filterCount: number; ids: string[]; listed: string[]; readBack: Search;
};
export const SEARCH_RUNS = 60;
export const SEARCH_SEED = 7100;
export function observeSearch(seed: number): SearchObservation {
  const g = new Gen(seed);
  const s = richSearch(g);
  const list = inventory(g);
  const url = searchUrl(s);
  const matched = matchVehicles(list, s, FIXED_NOW);
  return {
    seed, url, filterCount: searchFilterCount(s), ids: ids(matched), listed: ids(dedupeListings(matched)),
    readBack: readSearch(url.slice(url.indexOf("?") + 1 || url.length)),
  };
}
export const searchObservations = () => Array.from({ length: SEARCH_RUNS }, (_, run) => observeSearch(SEARCH_SEED + run));

/** Legacy and malformed URLs a visitor may still open. */
export const LEGACY_QUERIES = [
  "", "?marka=bmw&model=serija%203", "?q=golf", "?kategorija=elektricna", "?kategorija=hibridi", "?gorivo=Elektri%C4%8Dni",
  "?marka=BMW&opcije=sport", "?kategorija=suv", "?cijena=0&km=abc&godiste=2015", "?marke=vw&marke=%C5%A0koda&marke=nepostojeca",
  "?grad=zagreb", "?grad=splitsko-dalmatinska", "?sortiranje=rating&prikaz=grid", "?samoPrilike=true&opcije=cvh&opcije=nepostojece",
  "?karoserija=karavan&karoserija=xyz", "?upit=" + "a".repeat(250), "?cijenaOd=5000&cijena=20000&sortiranje=lowest",
  "?mjenjac=Automatski&gorivo=Dizel&sjedalaOd=5&vrata=4%2F5", "?tab=oglasi&razgovor=r1&marka=Audi",
];
export type LegacyObservation = { query: string; search: Search; url: string; count: number };
export const legacyObservations = (): LegacyObservation[] => LEGACY_QUERIES.map(query => {
  const search = readSearch(query);
  return { query, search, url: searchUrl(search), count: matchVehicles(seedVehicles, search, FIXED_NOW).length };
});

// ---------------------------------------------------------------------------------------
// Session payloads and guest storage (3.13, 3.20)

type Call = { endpoint: string; data: string | null };
/** Recording backend: same server model as tests/bug-condition.test.ts, every request succeeds unless a tap is marked to fail. */
function recordingBackend(server: Account | null, inventoryList: Vehicle[], failing: Set<number>) {
  const calls: Call[] = [];
  let favoriteCount = 0;
  const api: session.SessionApi = async <T,>(endpoint: string, data?: object): Promise<T> => {
    calls.push({ endpoint, data: data === undefined ? null : JSON.stringify(data) });
    await Promise.resolve();
    if (endpoint === "account") return structuredClone(server) as T;
    if (endpoint === "inventory") return structuredClone(inventoryList) as T;
    if (endpoint === "favorites/merge" && server) {
      const items = (data as { items: { id: string; price: number }[] }).items;
      server.favorites = [...server.favorites, ...items.filter(item => !server.favorites.some(f => f.id === item.id))];
      return { ok: true } as T;
    }
    if (endpoint === "favorite" && server) {
      if (failing.has(favoriteCount++)) throw new Error("Promjena nije spremljena.");
      const { id, saved, price } = data as { id: string; saved: boolean; price: number };
      server.favorites = saved ? [...server.favorites.filter(f => f.id !== id), { id, price }] : server.favorites.filter(f => f.id !== id);
      return { ok: true } as T;
    }
    throw new Error("unexpected endpoint " + endpoint);
  };
  return { api, calls };
}

export type SessionObservation = {
  seed: number; signedIn: boolean;
  /** `favorites/merge` and `favorite` requests in order, payload as sent (JSON text). */
  payloads: Call[];
  /** Endpoints that were called with a payload although they take none (must stay empty). */
  unexpectedPayloads: string[];
  /** Guest heart: the exact `localStorage["autoplac.saved"]` value written after every tap. */
  guestWrites: string[];
  notices: string[];
  finalFavorites: string[];
};
export const SESSION_RUNS = 50;
export const SESSION_SEED = 8100;
export async function observeSession(seed: number, options: { storageFails?: boolean } = {}): Promise<SessionObservation> {
  const g = new Gen(seed);
  const script = sessionScript(g);
  const server = script.signedIn ? arbAccount(g, script.accountFavorites) : null;
  const failing = new Set<number>();
  script.taps.forEach((tap, index) => { if (tap.fail) failing.add(index); });
  const { api, calls } = recordingBackend(server, script.inventory, failing);
  let accountState: Account | null | undefined;
  let remote: Vehicle[] = [];
  let guest = [...script.guestIds];
  const notices: string[] = [];
  const guestWrites: string[] = [];
  const setAccount = (next: Account | null | undefined | ((p: Account | null | undefined) => Account | null | undefined)) => {
    accountState = typeof next === "function" ? next(accountState) : next;
  };
  const refreshDeps: session.RefreshDeps = {
    api,
    readGuestIds: () => [...guest],
    clearGuestIds: () => { guest = []; },
    knownVehicles: () => [...remote, ...script.inventory],
    setAccount,
    setRemote: next => { remote = typeof next === "function" ? next(remote) : next; },
    setLoadedInventory: () => {}, setAccountError: () => {},
  };
  await session.refreshSession(refreshDeps);
  let saved = script.signedIn ? [] : [...script.guestIds];
  for (const tap of script.taps) {
    const current = accountState;
    const savedIds = current ? current.favorites.map(item => item.id) : saved;
    await session.toggleSavedVehicle({
      api, account: current, savedIds, saved,
      priceOf: id => script.inventory.find(v => v.id === id)?.price ?? 0,
      refresh: () => session.refreshSession(refreshDeps),
      setAccount, setSaved: next => { saved = next; },
      writeGuestIds: next => {
        if (options.storageFails) throw new Error("QuotaExceededError");
        // Same serialization as app/marketplace.tsx: localStorage.setItem(storageKeys.saved, JSON.stringify(ids)).
        guestWrites.push(JSON.stringify(next));
      },
      setNotice: message => notices.push(message),
    }, tap.id);
  }
  return {
    seed, signedIn: script.signedIn,
    payloads: calls.filter(call => call.endpoint === "favorites/merge" || call.endpoint === "favorite"),
    unexpectedPayloads: calls.filter(call => (call.endpoint === "account" || call.endpoint === "inventory") && call.data !== null).map(call => call.endpoint),
    guestWrites, notices,
    finalFavorites: accountState ? accountState.favorites.map(item => item.id) : saved,
  };
}
export async function sessionObservations() {
  const out: SessionObservation[] = [];
  for (let run = 0; run < SESSION_RUNS; run++) out.push(await observeSession(SESSION_SEED + run));
  for (let run = 0; run < 10; run++) out.push(await observeSession(SESSION_SEED + 500 + run, { storageFails: true }));
  return out;
}

const SOURCE_ROOTS = ["app", "src"];
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|mjs|js)$/.test(entry.name) ? [full] : [];
  });
}
/** Every `autoplac.*` / `autoplac_*` string literal on a line that names a storage or key, per file. */
export function storageKeyLiterals() {
  const found: Record<string, string[]> = {};
  for (const file of SOURCE_ROOTS.flatMap(sourceFiles)) {
    const keys = new Set<string>();
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      if (!/storage|key/i.test(line)) continue;
      for (const [, key] of line.matchAll(/["'`](autoplac[._][A-Za-z0-9._-]*)["'`]/g)) keys.add(key);
    }
    if (keys.size) found[relative(".", file).split(sep).join("/")] = [...keys].sort();
  }
  return Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));
}

// ---------------------------------------------------------------------------------------
// Badges and photos (3.10, 3.11)

const REGISTRATIONS = [undefined, "", "2027-05", "2027-05-31", "5/2027", "05.2027.", "11.2026", "uskoro", "2027"];
export type BadgeObservation = { id: string; price: number; showPriceBadge: unknown; registrationUntil: string | null; flags: string[];
  deal: ReturnType<typeof dealPill>; renderedDeal: string | null; renderedTag: string | null };
export const BADGE_RUNS = 120;
export const BADGE_SEED = 9900;
/** A vehicle with its price placed around its own market median, so both badge thresholds are exercised. */
export function badgeVehicle(g: Gen): Vehicle {
  const base = arbVehicle(g, "badge-" + g.int(1, 1e9));
  const median = marketValuation(base).medianMarketPrice;
  const factor = g.pick([0.8, 0.85, 0.89, 0.9, 0.91, 0.94, 0.95, 0.96, 1, 1.1]);
  const registrationUntil = g.pick(REGISTRATIONS);
  return {
    ...base,
    price: g.bool(0.05) ? 0 : Math.round(median * factor),
    showPriceBadge: g.pick([true, false, undefined]) as boolean,
    ...(registrationUntil === undefined ? {} : { registrationUntil }),
  };
}
export function renderCard(vehicle: Vehicle, eager = false) {
  return renderToStaticMarkup(createElement(CatalogCard, { vehicle, saved: false, onOpen: () => {}, onSave: () => {}, eager }));
}
export function observeBadge(vehicle: Vehicle): BadgeObservation {
  const html = renderCard(vehicle);
  return {
    id: vehicle.id, price: vehicle.price, showPriceBadge: vehicle.showPriceBadge ?? null, registrationUntil: vehicle.registrationUntil ?? null,
    flags: vehicle.flags, deal: dealPill(vehicle),
    renderedDeal: />(Odlična cijena|Dobra cijena)</.exec(html)?.[1] ?? null,
    renderedTag: />(Reg\. [^<]+|PDV \(R1\))</.exec(html)?.[1] ?? null,
  };
}
export function badgeObservations() {
  const g = new Gen(BADGE_SEED);
  const generated = Array.from({ length: BADGE_RUNS }, () => badgeVehicle(g));
  return [...seedVehicles, ...generated].map(observeBadge);
}

/** The original image URL a rendered <img>/<link rel=preload> asks for, independent of the next/image loader. */
export function originalSource(url: string) {
  const decoded = url.replace(/&amp;/g, "&");
  const optimized = /\/_next\/image\?url=([^&]+)/.exec(decoded);
  return optimized ? decodeURIComponent(optimized[1]) : decoded;
}
export type PhotoObservation = { name: string; imgSrc: string | null; placeholder: boolean; lazy: boolean; asyncDecoding: boolean; preload: boolean; shimmer: boolean };
export const PHOTO_CASES: [string, Photo | undefined, boolean][] = [
  ["backup+remote", { src: "https://upload.wikimedia.org/a.jpg", backup: "/cars/commons/a.webp" } as Photo, false],
  ["backup+remote eager", { src: "https://upload.wikimedia.org/a.jpg", backup: "/cars/commons/a.webp" } as Photo, true],
  ["remote only", { src: "https://upload.wikimedia.org/b.jpg" } as Photo, false],
  ["local only", { src: "/cars/framed/c.webp" } as Photo, false],
  ["backup equals src", { src: "/cars/commons/d.webp", backup: "/cars/commons/d.webp" } as Photo, false],
  ["no photo", undefined, false],
];
export function photoObservations(): PhotoObservation[] {
  return PHOTO_CASES.map(([name, photo, eager]) => {
    const html = renderToStaticMarkup(createElement(CarImage, { photo, alt: "Test", eager }));
    const img = /<img\s[^>]*>/.exec(html)?.[0] ?? null;
    const src = img ? /\ssrc="([^"]+)"/.exec(img)?.[1] ?? null : null;
    return {
      name, imgSrc: src ? originalSource(src) : null,
      placeholder: html.includes('aria-label="Fotografija nije dostupna"'),
      lazy: !!img && /\sloading="lazy"/.test(img), asyncDecoding: !!img && /\sdecoding="async"/.test(img),
      preload: /<link rel="preload" as="image"/.test(html), shimmer: html.includes("car-image-shimmer"),
    };
  });
}

// ---------------------------------------------------------------------------------------
// Hydration (3.2, 3.9)

export type SsrObservation = { file: string; h1: string[]; countHeading: string | null; cards: string[] };
const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
export function observeSsr(file: string): SsrObservation {
  const html = readFileSync(file, "utf8");
  const body = html.slice(html.indexOf("<body"));
  return {
    file,
    h1: [...body.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map(([, inner]) => text(inner)),
    countHeading: [...body.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map(([, inner]) => text(inner)).find(value => /^\d+ vozil[oa] u ponudi$/.test(value)) ?? null,
    cards: [...body.matchAll(/<article class="ap-card[^"]*"[^>]*>[\s\S]*?href="\/oglas\/([^"]+)"/g)].map(([, slug]) => slug),
  };
}
export const SSR_FILES = ["out/index.html", "out/rabljena-vozila.html"];
export const ssrObservations = () => SSR_FILES.map(observeSsr);

// ---------------------------------------------------------------------------------------
// Worker (3.8, 3.19)

const SHELL_HTML = '<!doctype html><html lang="hr"><head><title>AUTOPLAC.HR</title></head><body><main id="glavni-sadrzaj">shell</main></body></html>';
const DETAIL_HTML = '<!doctype html><html lang="hr"><head><title>Detalj</title></head><body>oglas</body></html>';
const LIVE_UUID = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
/** Fake Workers Static Assets binding: `/` and one prerendered listing; everything else 404. */
function fakeAssets() {
  const files: Record<string, { body: string; type: string }> = {
    "/": { body: SHELL_HTML, type: "text/html; charset=utf-8" },
    "/index.html": { body: SHELL_HTML, type: "text/html; charset=utf-8" },
    "/oglas/poznati-oglas.html": { body: DETAIL_HTML, type: "text/html; charset=utf-8" },
    "/oglas/poznati-oglas": { body: DETAIL_HTML, type: "text/html; charset=utf-8" },
    "/cars/commons/bmw-g20-1.webp": { body: "RIFF", type: "image/webp" },
  };
  return {
    async fetch(request: Request) {
      const file = files[new URL(request.url).pathname];
      return file
        ? new Response(request.method === "HEAD" ? null : file.body, { status: 200, headers: { "content-type": file.type } })
        : new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
    },
  };
}
/** D1 stand-in that knows exactly one active listing UUID. */
const fakeDb = {
  prepare: () => ({ bind: (id: string) => ({ first: async () => (id === LIVE_UUID ? { id } : null) }) }),
};
export const WORKER_REQUESTS: [string, string, boolean][] = [
  ["GET", "/?oglas=bmw-320d-g20-m-sport-xdrive-2021-zagreb-g20", false],
  ["GET", "/?oglas=los%20slug!", false],
  ["GET", "/oglasi/audi-a4?izvor=stari", false],
  ["GET", "/oglasi/", false],
  ["GET", "/rabljena-vozila/grad/zagreb?sortiranje=lowest", false],
  ["GET", "/uvjeti-koristenja", false],
  ["GET", "/privatnost?ref=footer", false],
  ["GET", "/oglas/nepostojeci-oglas", false],
  ["HEAD", "/oglas/nepostojeci-oglas", false],
  ["GET", "/oglas/poznati-oglas", false],
  ["GET", "/oglas/", false],
  ["GET", "/oglas/" + LIVE_UUID, false],
  ["GET", "/oglas/" + LIVE_UUID, true],
  ["GET", "/racun", false],
  ["GET", "/autokuce/auto-centar-horvat", false],
  ["GET", "/auth/callback", false],
  ["GET", "/nepostojeca-stranica", false],
  ["POST", "/oglas/poznati-oglas", false],
  ["GET", "/cars/commons/bmw-g20-1.webp", false],
];
export type WorkerObservation = { request: string; status: number; headers: [string, string][]; bodySha256: string | null; noindex: boolean };
export async function workerObservations(): Promise<WorkerObservation[]> {
  const out: WorkerObservation[] = [];
  for (const [method, path, withDb] of WORKER_REQUESTS) {
    const env = { ASSETS: fakeAssets(), ...(withDb ? { DB: fakeDb } : {}) };
    const response: Response = await worker.fetch(new Request("https://autoplac.hr" + path, { method }), env);
    const body = response.body ? await response.text() : null;
    out.push({
      request: `${method} ${path}${withDb ? " (DB)" : ""}`,
      status: response.status,
      headers: [...response.headers.entries()].sort(([a], [b]) => a.localeCompare(b)),
      bodySha256: body === null ? null : createHash("sha256").update(body).digest("hex"),
      noindex: !!body && /<meta name="robots" content="noindex/.test(body),
    });
  }
  return out;
}
