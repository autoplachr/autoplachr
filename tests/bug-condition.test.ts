// Property 1: Bug Condition - faster loading, correct data flow, design compliance and scoped motion.
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 2.24, 2.25**
//
// This file encodes expectedBehavior(X) for inputs where isBugCondition(X) holds (design.md).
// On the unfixed code F every sub-check is EXPECTED TO FAIL; the failure messages are the
// counterexamples. After G1-G10 the same file must pass unchanged (task 13.3).
//
// RouteLoad checks read the newest perf report (scripts/perf-report.mjs) and the newest
// VISUAL_NET summary in measurements/. Runtime motion checks read the newest VISUAL_FLOWS record.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import type { Account } from "../app/account-api";
import type { Vehicle } from "../app/catalog";
import * as session from "../app/session-sync";
import { account as arbAccount, forAll, mutate, sessionScript, type Gen, type SessionScript } from "./support/gen";

const SPEC = ".kiro/specs/site-speed-design-audit-fix";
const MEASUREMENTS = join(SPEC, "measurements");
const KB = 1024;
const BASELINE_JS = 1264 * KB;

type RouteReport = {
  route: string; htmlBytes: number; inlineStyleBytes: number; rscPayloadBytes: number; seedIdsInPayload: number; seedIdSample: string[];
  firstLoadJs: { manifest: { rawBytes: number; gzipBytes: number } };
  imagePreloads: { href?: string; imagesrcset?: string; imagesizes?: string }[];
  preloadedImageBytes: Record<string, { bytes: number }>;
  fontPreloads: string[];
};
type PerfReport = { kind: string; label: string; createdAt: string; routes: RouteReport[] };

function readJson<T>(file: string): T { return JSON.parse(readFileSync(file, "utf8")) as T; }
function newest<T extends object>(prefix: RegExp, kind?: string): (T & { file: string }) | undefined {
  if (!existsSync(MEASUREMENTS)) return undefined;
  return readdirSync(MEASUREMENTS).filter(file => prefix.test(file) && file.endsWith(".json"))
    .map(file => ({ ...readJson<T & { kind?: string; createdAt?: string; updatedAt?: string }>(join(MEASUREMENTS, file)), file }))
    .filter(item => !kind || item.kind === kind)
    .sort((a, b) => String(b.updatedAt ?? b.createdAt).localeCompare(String(a.updatedAt ?? a.createdAt)))[0];
}
const latestPerf = () => newest<PerfReport>(/^(?!network-|flows-|workflows)/, "perf-report");
const baselinePerf = () => existsSync(join(MEASUREMENTS, "before.json")) ? readJson<PerfReport>(join(MEASUREMENTS, "before.json")) : undefined;
const route = (report: PerfReport, name: string) => {
  const found = report.routes.find(item => item.route === name);
  assert.ok(found, `route ${name} missing from ${report.label}`);
  return found;
};

// ---------------------------------------------------------------------------------------
describe("RouteLoad (1.1-1.7)", () => {
  test("1.1 first-load JS of / and /oglas/<slug> is at most 0.8 x 1,264 KB raw", () => {
    const report = latestPerf();
    assert.ok(report, "no perf report in measurements/ (run scripts/perf-report.mjs)");
    for (const name of ["/", "/oglas/<slug>"]) {
      const raw = route(report, name).firstLoadJs.manifest.rawBytes;
      assert.ok(raw <= 0.8 * BASELINE_JS, `${report.label}: ${name} first-load JS ${(raw / KB).toFixed(1)} KB > ${(0.8 * 1264).toFixed(1)} KB`);
    }
  });

  test("1.2 homepage HTML is below the 637 KB baseline and the RSC payload carries no unchanged seed", () => {
    const report = latestPerf();
    assert.ok(report, "no perf report");
    const home = route(report, "/");
    const baseline = baselinePerf() ? route(baselinePerf()!, "/").htmlBytes : 637 * KB;
    assert.ok(home.htmlBytes < Math.min(637 * KB, baseline), `${report.label}: homepage HTML ${(home.htmlBytes / KB).toFixed(1)} KB (baseline ${(baseline / KB).toFixed(1)} KB)`);
    assert.equal(home.seedIdsInPayload, 0, `${report.label}: ${home.seedIdsInPayload} seed ids serialized in the homepage RSC payload (e.g. ${home.seedIdSample.join(", ")})`);
  });

  test("1.3 inline CSS is below the 173 KB baseline on every route", () => {
    const report = latestPerf();
    assert.ok(report, "no perf report");
    const baseline = baselinePerf();
    for (const item of report.routes) {
      const limit = Math.min(173 * KB, baseline?.routes.find(b => b.route === item.route)?.inlineStyleBytes ?? 173 * KB);
      assert.ok(item.inlineStyleBytes < limit, `${report.label}: ${item.route} inlines ${(item.inlineStyleBytes / KB).toFixed(1)} KB CSS (limit < ${(limit / KB).toFixed(1)} KB)`);
    }
  });

  test("1.4 homepage image preloads use imagesrcset and preload < 717 KB at 390 px DPR 1", () => {
    const report = latestPerf();
    assert.ok(report, "no perf report");
    const home = route(report, "/");
    assert.ok(home.imagePreloads.length >= 1, "homepage has no image preloads (first three cards must stay priority)");
    const plain = home.imagePreloads.filter(preload => !preload.imagesrcset);
    assert.equal(plain.length, 0, `${report.label}: preloads without imagesrcset: ${plain.map(p => p.href).join(", ")}`);
    const baseline = baselinePerf() ? route(baselinePerf()!, "/").preloadedImageBytes["390@1"].bytes : 717 * KB;
    const bytes = home.preloadedImageBytes["390@1"].bytes;
    assert.ok(bytes < Math.min(717 * KB, baseline), `${report.label}: ${(bytes / KB).toFixed(1)} KB preloaded at 390 px DPR 1`);
  });

  test("1.6 content-addressed assets are served with public, max-age=31536000, immutable", () => {
    const net = newest<{ routes: Record<string, { classes: Record<string, { cacheControl: string[] }> }> }>(/^network-/);
    assert.ok(net, "no VISUAL_NET summary in measurements/ (run VISUAL_NET=1 node scripts/visual-check.mjs)");
    const seen: Record<string, Set<string>> = {};
    for (const entry of Object.values(net.routes)) {
      for (const [name, bucket] of Object.entries(entry.classes)) for (const value of bucket.cacheControl) (seen[name] ??= new Set()).add(value);
    }
    const immutable = "public, max-age=31536000, immutable";
    const problems = ["next-static", "fonts", "cars-variant"].flatMap(name => !seen[name]
      ? [`${name}: no requests (expected versioned assets of this class)`]
      : [...seen[name]].filter(value => value !== immutable).map(value => `${name}: cache-control ${value}`));
    assert.deepEqual(problems, [], `${net.file}: ${problems.join("; ")}`);
  });

  test("1.7 Inter Latin and Latin Extended are preloaded", () => {
    const report = latestPerf();
    assert.ok(report, "no perf report");
    const fonts = route(report, "/").fontPreloads;
    assert.ok(fonts.some(href => /inter-latin-wght-normal\.woff2$/.test(href)), `${report.label}: no latin preload (font preloads: ${JSON.stringify(fonts)})`);
    assert.ok(fonts.some(href => /inter-latin-ext-wght-normal\.woff2$/.test(href)), `${report.label}: no latin-ext preload (font preloads: ${JSON.stringify(fonts)})`);
  });
});

// ---------------------------------------------------------------------------------------
type Call = { endpoint: string; data?: object };
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function cell<T>(initial: T) {
  let value = initial;
  const writes: T[] = [];
  return {
    get: () => value,
    set: (next: T | ((previous: T) => T)) => { value = typeof next === "function" ? (next as (p: T) => T)(value) : next; writes.push(value); },
    writes,
  };
}
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve)); };

/** Counting fake backend for one session script. */
function fakeBackend(script: SessionScript, g: Gen, options: { inventory?: Vehicle[]; holdInventory?: boolean } = {}) {
  const calls: Call[] = [];
  const server: Account | null = script.signedIn ? arbAccount(g, script.accountFavorites) : null;
  const held = deferred<Vehicle[]>();
  const failing = new Set<number>();
  let favoriteCount = 0;
  const api = async <T,>(endpoint: string, data?: object): Promise<T> => {
    calls.push({ endpoint, data });
    await Promise.resolve();
    if (endpoint === "account") return structuredClone(server) as T;
    if (endpoint === "inventory") {
      const body = structuredClone(options.inventory ?? script.inventory);
      return (options.holdInventory ? held.promise.then(() => body) : body) as T;
    }
    if (endpoint === "favorites/merge" && server) {
      const items = (data as { items: { id: string; price: number }[] }).items;
      server.favorites = [...server.favorites, ...items.filter(item => !server!.favorites.some(f => f.id === item.id))];
      return { ok: true } as T;
    }
    if (endpoint === "favorite" && server) {
      const index = favoriteCount++;
      if (failing.has(index)) throw new Error("Promjena nije spremljena.");
      const { id, saved, price } = data as { id: string; saved: boolean; price: number };
      server.favorites = saved ? [...server.favorites.filter(f => f.id !== id), { id, price }] : server.favorites.filter(f => f.id !== id);
      return { ok: true } as T;
    }
    throw new Error("unexpected endpoint " + endpoint);
  };
  return { api, calls, held, failing, server: () => server };
}

function sessionDeps(api: session.SessionApi, script: SessionScript, initialRemote: Vehicle[] = []) {
  const account = cell<Account | null | undefined>(undefined);
  const remote = cell<Vehicle[]>(initialRemote);
  const loaded = cell(false);
  const error = cell("");
  let guest = [...script.guestIds];
  const deps: session.RefreshDeps = {
    api,
    readGuestIds: () => [...guest],
    clearGuestIds: () => { guest = []; },
    knownVehicles: () => [...remote.get(), ...script.inventory],
    setAccount: account.set, setRemote: remote.set, setLoadedInventory: loaded.set, setAccountError: error.set,
  };
  return { deps, account, remote, loaded, error, guest: () => guest };
}

describe("SessionEvent (1.8-1.12)", () => {
  test("1.9 mount requests account once, twice only after a guest merge", async () => {
    await forAll(60, 9100, async g => {
      const script = sessionScript(g);
      const backend = fakeBackend(script, g);
      const { deps } = sessionDeps(backend.api, script);
      await session.refreshSession(deps);
      const sequence = backend.calls.map(call => call.endpoint);
      const accountCalls = sequence.filter(endpoint => endpoint === "account").length;
      const expected = script.signedIn && script.guestIds.length ? 2 : 1;
      assert.equal(accountCalls, expected, `signedIn=${script.signedIn} guestFavourites=${script.guestIds.length}: api sequence ${JSON.stringify(sequence)}`);
      if (expected === 2) assert.ok(sequence.lastIndexOf("account") > sequence.indexOf("favorites/merge"), `second account call must follow favorites/merge: ${JSON.stringify(sequence)}`);
    });
  });

  test("1.10 the account is exposed before inventory resolves", async () => {
    await forAll(30, 9200, async g => {
      const script = { ...sessionScript(g), signedIn: true };
      const backend = fakeBackend(script, g, { holdInventory: true });
      const { deps, account } = sessionDeps(backend.api, script);
      const done = session.refreshSession(deps);
      await flush();
      const exposed = account.get();
      backend.held.resolve([]);
      await done;
      assert.ok(exposed, `account state while inventory is pending: ${JSON.stringify(exposed)} (api so far: ${JSON.stringify(backend.calls.map(c => c.endpoint))})`);
    });
  });

  test("1.11 a signed-in heart tap flips synchronously, sends favorite + account only, reverts on failure", async () => {
    await forAll(40, 9300, async g => {
      const script = { ...sessionScript(g), signedIn: true, guestIds: [] };
      const backend = fakeBackend(script, g);
      script.taps.forEach((tap, index) => { if (tap.fail) backend.failing.add(index); });
      const { deps: refreshDeps, account } = sessionDeps(backend.api, script);
      await session.refreshSession(refreshDeps);
      let saved: string[] = [];
      for (const tap of script.taps) {
        const current = account.get()!;
        const savedIds = current.favorites.map(item => item.id);
        const wasSaved = savedIds.includes(tap.id);
        const notices: string[] = [];
        const before = backend.calls.length;
        const pending = session.toggleSavedVehicle({
          api: backend.api, account: current, savedIds, saved,
          priceOf: id => script.inventory.find(v => v.id === id)?.price ?? 0,
          refresh: () => session.refreshSession(refreshDeps),
          setAccount: account.set, setSaved: ids => { saved = ids; }, writeGuestIds: () => {}, setNotice: message => notices.push(message),
        }, tap.id);
        const flipped = account.get()?.favorites.some(item => item.id === tap.id);
        await pending;
        const sequence = backend.calls.slice(before).map(call => call.endpoint);
        assert.equal(flipped, !wasSaved, `heart for ${tap.id} did not flip synchronously (saved before: ${wasSaved}); api sequence for the tap: ${JSON.stringify(sequence)}`);
        assert.deepEqual(sequence, tap.fail ? ["favorite"] : ["favorite", "account"], `api sequence for one tap (fail=${tap.fail})`);
        if (tap.fail) {
          assert.equal(account.get()?.favorites.some(item => item.id === tap.id), wasSaved, "failed tap must revert the heart");
          assert.deepEqual(notices, ["Promjena nije spremljena."], "failed tap shows the existing Croatian toast");
        }
      }
      assert.deepEqual(account.get()!.favorites.map(f => f.id).sort(), backend.server()!.favorites.map(f => f.id).sort(), "final favourites equal the server state");
    });
  });

  test("1.8 vehicles whose data is unchanged keep object identity after the mount merge", async () => {
    await forAll(40, 9400, async g => {
      const script = sessionScript(g);
      const previous = script.inventory;
      const { next, changed } = mutate(g, previous);
      const backend = fakeBackend(script, g, { inventory: next });
      const { deps, remote } = sessionDeps(backend.api, script, previous);
      await session.refreshSession(deps);
      const merged = remote.get();
      assert.deepEqual(merged.map(v => v.id), next.map(v => v.id), "merged order equals the server order");
      const lost = previous.filter((item, index) => !changed.has(item.id) && merged[index] !== item).map(item => item.id);
      assert.deepEqual(lost, [], `${lost.length} of ${previous.length - changed.size} unchanged vehicles got new objects`);
    });
  });

  test("1.12 saved IDs keep identity across a re-render with unchanged favourites", async () => {
    const helper = (session as Record<string, unknown>).nextSavedIds as ((previous: string[] | undefined, favorites: Account["favorites"] | undefined, saved: string[]) => string[]) | undefined;
    assert.equal(typeof helper, "function",
      "counterexample: app/session-sync.ts has no nextSavedIds(previous, favorites, saved); marketplace.tsx derives `account ? account.favorites.map(item => item.id) : saved` inline, a new array on every render");
    await forAll(40, 9500, g => {
      const script = sessionScript(g);
      const favorites = arbAccount(g, script.accountFavorites).favorites;
      const first = helper!(undefined, favorites, []);
      assert.equal(helper!(first, structuredClone(favorites), []), first, "same favourites must return the previous array");
      const changed = [...favorites, { id: "new-" + g.int(1, 1e6), price: 1 }];
      const second = helper!(first, changed, []);
      assert.notEqual(second, first);
      assert.deepEqual(second, changed.map(f => f.id));
    });
  });
});

// ---------------------------------------------------------------------------------------
describe("PhotoLoad (1.4, 1.5)", () => {
  test("static-export loader maps a /cars/ source to an existing variant no wider than the source", async () => {
    const file = join(process.cwd(), "src/lib/image-loader.ts");
    assert.ok(existsSync(file), "counterexample: src/lib/image-loader.ts does not exist; images.unoptimized serves /cars/commons/bmw-g20-1.webp (1280 px) to a ~358 px card");
    const loader = (await import(pathToFileURL(file).href)).default as (input: { src: string; width: number; quality?: number }) => string;
    for (const src of ["/cars/commons/bmw-g20-1.webp", "/cars/commons/audi-a4-1.webp"]) {
      const source = await sharp(join("public", src)).metadata();
      for (const width of [256, 384, 640, 828, 1080, 1280]) {
        const url = loader({ src, width, quality: 90 });
        assert.notEqual(url, src, `${src} @${width} is not mapped to a variant`);
        const target = join("out", decodeURIComponent(url.split("?")[0]));
        assert.ok(existsSync(target), `${url} missing from out/`);
        const variant = await sharp(target).metadata();
        assert.ok(variant.width! <= source.width!, `${url} is ${variant.width}px, wider than its ${source.width}px source`);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------
describe("DesignRender (1.13, 1.16)", () => {
  test("design-lint reports no in-scope coloured shadows or colour literals", () => {
    const run = spawnSync(process.execPath, ["scripts/design-lint.mjs", "--json", "--in-scope"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const findings = (JSON.parse(run.stdout) as { findings: { file: string; line: number; rule: string; value?: string }[] }).findings
      .filter(finding => ["coloured-shadow", "hex-literal", "tailwind-palette", "raw-white"].includes(finding.rule));
    assert.deepEqual(findings.map(f => `${f.file}:${f.line} ${f.rule} ${f.value ?? ""}`.trim()), []);
  });
});

// ---------------------------------------------------------------------------------------
function ruleBodies(css: string, selector: string) {
  const bodies: string[] = [];
  let index = css.indexOf(selector);
  while (index !== -1) {
    const open = css.indexOf("{", index);
    const between = css.slice(index + selector.length, open);
    if (/^[\s,]*$/.test(between) || /^\s*(,|\{)/.test(between)) bodies.push(css.slice(open + 1, css.indexOf("}", open)));
    index = css.indexOf(selector, index + selector.length);
  }
  return bodies;
}
describe("MotionEvent (1.14, 1.15, 1.18-1.21)", () => {
  const css = readFileSync("app/globals.css", "utf8");
  for (const [selector, ms] of [[".ap-sheet[open]", 280], [".ap-menu:not([hidden])", 280], [".dialog[open]", 200]] as const) {
    test(`1.14 ${selector} animates ${ms}ms var(--ease-ios)`, () => {
      const animations = ruleBodies(css, selector).map(body => /animation\s*:\s*([^;]+)/.exec(body)?.[1]?.trim()).filter((value): value is string => !!value && value !== "none !important" && value !== "none");
      assert.ok(animations.length, `no animation rule for ${selector}`);
      for (const value of animations) assert.match(value, new RegExp(`\\b${ms}ms\\s+var\\(--ease-ios\\)`), `${selector} { animation: ${value} }`);
    });
  }
  test("1.15 sheets, drawer and dialogs have [data-closing] exit rules", () => {
    for (const selector of [".ap-sheet[data-closing]", ".ap-menu[data-closing]", ".dialog[data-closing]"]) {
      assert.ok(css.includes(selector), `no ${selector} rule in app/globals.css`);
    }
  });
  test("1.15 / 1.18-1.21 runtime motion steps pass in the newest VISUAL_FLOWS record", () => {
    const record = newest<{ steps: { step: string; status: string; detail?: unknown }[] }>(/^(flows-|workflows)/);
    assert.ok(record, "no VISUAL_FLOWS record in measurements/ (VISUAL_FLOWS=1 VISUAL_FLOWS_RECORD=... node scripts/visual-check.mjs)");
    const wanted = ["sheet-open-motion", "sheet-exit-cta", "sheet-exit-escape", "sheet-exit-close-button", "drawer-exit", "grid-fade", "card-enter", "photo-fade", "screen-fade"];
    const failing = wanted.map(name => record.steps.find(step => step.step === name) ?? { step: name, status: "MISSING" })
      .filter(step => step.status !== "PASS").map(step => `${step.step}: ${step.status} ${JSON.stringify((step as { detail?: unknown }).detail ?? "")}`);
    assert.deepEqual(failing, [], `${record.file}`);
  });
});

// ---------------------------------------------------------------------------------------
describe("ProcessEvent (1.22, 1.23)", () => {
  test("1.22 a workflow record exists", () => {
    assert.ok(existsSync(join(MEASUREMENTS, "workflows.json")), `missing ${MEASUREMENTS}/workflows.json`);
  });
  test("1.23 the report exists", () => {
    assert.ok(existsSync(join(SPEC, "report.md")), `missing ${SPEC}/report.md`);
  });
});
