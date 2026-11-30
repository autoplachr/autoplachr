# Site Speed, Design and Workflow Audit Bugfix Design

## Overview

AUTOPLAC.HR is slow on every route for structural reasons (bugfix.md 1.1–1.12). It also deviates from `DESIGN.md` / `SKILL.md` in a few places (1.13–1.17), lacks motion that helps orientation (1.18–1.21), and has no record of a full workflow check or a report (1.22–1.23).

The fix is a sequence of small, isolated, reversible change groups. Each group touches as few files as possible, is measured before and after, and ends with the AGENTS.md verification gate passing. Groups are ordered so the lowest-risk, highest-impact changes come first and the build stays green after every group:

| Group | Change | Clauses | Risk |
| --- | --- | --- | --- |
| G0 | Baseline measurements, test harness, tooling (no product change) | 2.25 | none |
| G1 | Long-lived cache headers for content-addressed assets | 2.6 | very low |
| G2 | Self-hosted Inter with a stable URL and preload | 2.7 | low |
| G3 | Data loading: single account fetch, account not blocked by inventory, identity-preserving inventory merge, optimistic heart, stable saved IDs, memoised cards | 2.8–2.12 | medium |
| G4 | Catalogue delivered once (seed diff instead of full serialized catalogue) | 2.2 | medium |
| G5 | Route-level code splitting with `next/dynamic`, intent preloading, lazy Supabase client | 2.1 | medium |
| G6 | Pre-generated responsive photo variants + custom static-export image loader | 2.4, 2.5 | medium |
| G7 | Design-system fixes: neutral shadows, `--ease-ios` timings, exit motion, `--ap-*` tokens | 2.13–2.16 | low |
| G8 | New motion: grid fade, new-card entrance, photo fade-in, screen fade | 2.18–2.23 | low |
| G9 | Inline CSS pruning of provably unused rules | 2.3 | medium |
| G10 | Screen-by-screen audit, scripted workflow check, final report | 2.17, 2.24, 2.25 | none |

G9 runs after G7 and G8 because those groups add and change CSS. G4 runs after G3 because G3 adds the identity-preserving merge that G4 relies on.

Binding constraints for every group: read `DESIGN.md` and `SKILL.md` in full before editing; Light-First Editorial only; no gradients, glows, coloured shadows, violet/indigo/teal, emoji icons, fake ratings or leasing estimates; no new runtime dependency (and no animation library); Playwright MCP and interactive browser tools are forbidden, so `scripts/visual-check.mjs` stays the only browser check.

## Glossary

- **Bug_Condition (C)**: The set of inputs (route loads, session events, photo loads, rendered design elements, motion events, verification/report events) for which the current system shows a defect from bugfix.md 1.1–1.23.
- **Property (P)**: The corrected behaviour required by bugfix.md 2.1–2.25 for every input in C.
- **Preservation**: The behaviour in bugfix.md 3.1–3.21 that must be identical before and after the fix for every input not in C (and for the unaffected aspects of inputs in C).
- **F / F'**: The unfixed code (current `HEAD` at the start of G0) and the fixed code.
- **Baseline**: Measurements, screenshots and SEO snapshots produced from F in G0 and stored under the spec folder.
- **First-load JS**: Sum of the JavaScript files a route loads before hydration, read from `.next/app-build-manifest.json` (route entry) plus `.next/build-manifest.json` (`rootMainFiles`, `polyfillFiles`), cross-checked against the `<script src>` tags in `out/<route>.html`. Reported raw and gzip. Baseline: ~1,264 KB raw.
- **Seed catalogue**: `vehicles` in `app/catalog.ts` (= `buildMockVehicles(modelPhotos)` + `data/imported-listings.json`), bundled into client JS. `staticCatalogVehicles()` in `src/lib/seo.ts` builds the same list on the server.
- **Catalogue diff**: The entries of the server catalogue (`getPublicCatalog()`) that are not deep-equal to the seed with the same `id`, in catalogue order. Empty in the static export (no Supabase on the build server path).
- **`refresh()`**: The function in `app/marketplace.tsx` that loads account and inventory. Today: `Promise.all([account, inventory])`, then a second `account` call for every signed-in user, then `setAccount` and `setRemote` together.
- **`api()`**: `app/account-api.ts` entry point that routes to Supabase (`supabaseApi`), local demo (`localApi`) or `/api/*`. Request counts in this spec are counted at `api()` call level, so they are backend-independent.
- **`toggleSaved(id)`**: Heart handler in `app/marketplace.tsx`. Signed-in path today: `favorite` → `refresh()` (= `account` + `inventory` + `account`), heart flips only after all four resolve.
- **`savedIds`**: `account ? account.favorites.map(item => item.id) : saved`, recomputed as a new array on every render.
- **`CarImage`**: `src/components/CarImage.tsx`, the only `next/image` user. Source order `photo.backup` (local `/cars/...`) → `photo.src` (remote) → placeholder.
- **Variant**: A pre-generated WebP resize of a local `/cars/**` source at one of the fixed widths, written to `/cars/_w/<version>/<width>/<path>`; never wider than the source.
- **Variant version**: Short hash of all source photo bytes plus the width list and encoder settings, exposed to the client as `NEXT_PUBLIC_IMAGE_VARIANT_VERSION`.
- **Presence / exit motion**: Keeping a dialog, sheet or drawer mounted with `data-closing` for the exit animation before it is removed.
- **Intent preload**: Starting a lazy chunk download on `pointerenter`, `focus` or `pointerdown` of the control that opens it, or immediately when the current route needs it.
- **Gate**: AGENTS.md verification rule: `npm run typecheck`; `node scripts/verify-vehicle-coverage.mjs`; `npm run build:site`; restart `node scripts/preview-site.mjs` on port 4323 and confirm HTTP 200; `node scripts/visual-check.mjs` (desktop 1440×900, mobile 390×844 of `/`, `/oglas/<live-slug>`, `/prijava`, `/autokuce`, `/racun`, plus `VISUAL_SHEET=1`); inspect; delete `.tmp-visual-check/`.

## Bug Details

### Bug Condition

The defect set is a union of six categories. Each category was verified in code during the design phase:

- **Load (1.1–1.7)**: `app/marketplace.tsx` (`"use client"`) statically imports `AccountPage`/`AuthPage`, `PublishForm`, `ValuationPage`, `TaxCalculator`, `DealershipDirectoryView`, `LegalPage`/`ReportDialog`/`CookieConsent`, `Detail` and their data modules, so one shared chunk (`583-*.js`, 608 KB) ships on every route. `app/page.tsx` and `app/rabljena-vozila/page.tsx` pass the full `getPublicCatalog()` result as `initialVehicles`, which is serialized into the RSC payload although the same seeds are bundled in `app/catalog.ts`. `next.config.ts` sets `images.unoptimized` for the static export, so the three `priority` photos preload as plain `href` (no `imagesrcset`) at 1280 px. There is no `_headers` file and `worker/index.mjs` / `scripts/preview-site.mjs` add no `Cache-Control` to assets. `app/layout.tsx` imports `@fontsource-variable/inter` (hashed URLs under `/_next/static/media/`) with no preload.
- **Data (1.8–1.12)**: `refresh()` and `toggleSaved()` as described in the Glossary; `setRemote(inventory)` replaces every object; `savedIds` and inline card callbacks change identity on every render; `CatalogCard` is not memoised.
- **Image (1.5)**: every card and gallery photo is served at the source size.
- **Design (1.13–1.17)**: `app/filter-rail.tsx:147` thumb shadow `rgba(29,78,216,0.28)`; `:486` CTA shadow `rgba(29,78,216,0.28)`; `globals.css` `.ap-sheet[open]` 320 ms; `.ap-menu` 260 ms (the `.site-mobile-nav` 160 ms `ease-out` rule at `globals.css:244` matches no element, because the drawer has `id="site-mobile-nav"`, not that class); `.dialog[open]` 170 ms custom curve; `FilterSheet` and `Dialog` call `close()` in the unmount cleanup and the Navbar drawer uses `hidden={!open}`, so none has exit motion; hex literals in `app/account.tsx` (~1248–1559, including `bg-blue-500/10`), `app/autokuce-directory.tsx:134,173,177`, `app/faq-accordion.tsx:13,25`, `app/detail.tsx:312,351`.
- **Motion (1.18–1.21)**: grid, appended cards, lazy photos and in-app screen changes swap with no transition.
- **Process (1.22–1.23)**: no workflow record, no report.

**Formal Specification:**
```
TYPE Input =
    RouteLoad   { route, viewport: {width, dpr}, returningVisitor: boolean }
  | SessionEvent{ kind IN [mount, openAccount, heartTap, rerender], signedIn, guestFavorites, filtersChanged, favoritesChanged }
  | PhotoLoad   { surface IN [card, rail, similar, gallery, thumb], source, renderedWidth, dpr, priority }
  | DesignRender{ element, mode IN [light, dark] }
  | MotionEvent { kind IN [openOverlay, closeOverlay, resultChange, appendCards, photoLoaded, screenChange], overlay?, reducedMotion }
  | ProcessEvent{ kind IN [verifyWorkflows, finishWork] }

FUNCTION isBugCondition(X)
  INPUT: X of type Input
  OUTPUT: boolean

  MATCH X
    RouteLoad:
      RETURN firstLoadJS(X.route) contains modules not needed by X.route's first screen      // 1.1
          OR (X.route IN ['/', '/rabljena-vozila'] AND payloadContainsSeedCatalogue(X.route)) // 1.2
          OR inlineCssContainsUnusedRules(X.route)                                           // 1.3
          OR (X.route = '/' AND preloadedImageWidth(X.viewport) = sourceWidth
                             AND sourceWidth > neededWidth(X.viewport))                      // 1.4
          OR (X.returningVisitor AND EXISTS asset IN contentAddressedAssets(X.route)
                             WHERE NOT immutableCached(asset))                               // 1.6
          OR NOT fontPreloaded('Inter Variable', subsets = [latin, latin-ext])               // 1.7
    SessionEvent:
      RETURN (X.kind = mount AND replacesUnchangedVehicleObjects())                          // 1.8
          OR (X.kind = mount AND X.signedIn AND NOT X.guestFavorites
                             AND count(api('account')) > 1)                                  // 1.9
          OR (X.kind = openAccount AND X.signedIn AND accountRenderWaitsFor('inventory'))    // 1.10
          OR (X.kind = heartTap AND X.signedIn
                             AND (heartUpdatesAfterNetwork() OR count(api calls) > 2
                                  OR fetches('inventory')))                                  // 1.11
          OR (X.kind = rerender AND NOT X.filtersChanged AND NOT X.favoritesChanged
                             AND (savedIdsIdentityChanged() OR matchVehiclesReRuns()))       // 1.12
    PhotoLoad:
      RETURN X.source startsWith '/cars/' AND servedWidth(X) = sourceWidth(X.source)
             AND sourceWidth(X.source) > X.renderedWidth * X.dpr                             // 1.5
    DesignRender:
      RETURN hasColouredShadow(X.element)                                                    // 1.13
          OR (X.element IN tokenScope AND usesHexLiteralInsteadOfToken(X.element))           // 1.16
          OR violatesDesignMd(X.element, X.mode)                                             // 1.17
    MotionEvent:
      RETURN (X.kind = openOverlay AND NOT X.reducedMotion
                 AND (easing(X.overlay) != '--ease-ios' OR duration(X.overlay) != spec(X.overlay))) // 1.14
          OR (X.kind = closeOverlay AND NOT X.reducedMotion AND removedWithoutExitMotion(X.overlay)) // 1.15
          OR (X.kind IN [resultChange, appendCards, photoLoaded, screenChange]
                 AND NOT X.reducedMotion AND noTransition(X))                                 // 1.18–1.21
    ProcessEvent:
      RETURN (X.kind = verifyWorkflows AND NOT workflowRecordExists())                       // 1.22
          OR (X.kind = finishWork AND NOT reportExists())                                    // 1.23
END FUNCTION

spec(sheet) = spec(drawer) = 280ms ; spec(dialog) = spec(menu) = 200ms
tokenScope = { account messaging view, dealer directory, FAQ accordion, detail mark wrappers }
```

### Examples

- `/` on a 390×844 phone at DPR 1: HTML is 637 KB; JS is ~1,264 KB raw including the account console; the three `<link rel="preload" as="image" href="/cars/commons/...">` fetch ~717 KB of 1280 px files for a card that renders ~358 px wide. Expected: smaller HTML (no serialized seed catalogue), ≥ 20 % less first-load JS, and preloads of the 640 w variant through `imagesrcset`.
- Second visit to `/oglas/<slug>`: `/_next/static/chunks/*.js` and `/cars/...` come back without `Cache-Control: immutable`. Expected: `public, max-age=31536000, immutable` on `/_next/static/*`, `/fonts/inter-5.3.0/*` and `/cars/_w/*`; HTML and `/api/*` unchanged.
- Signed-in user with no guest favourites opens `/racun`: `api('account')` ×2 plus `api('inventory')`; `Učitavanje računa…` stays until all three resolve. Expected: one `account` call; the account view renders when it resolves.
- Signed-in user taps a heart: `favorite` → `account` → `inventory` → `account`; the heart flips after the fourth response. Expected: heart and `Spremljeno` count flip in the same frame; `favorite` then `account` (2 calls); revert plus the existing Croatian toast on failure.
- Toast appears for a signed-in user: `savedIds` is a new array, `inventory` memo recomputes, `matchVehicles` re-runs, all 24 cards re-render. Expected: no recomputation, no card re-render.
- Mobile filter sheet: opens in 320 ms; tapping `Prikaži 40 vozila` removes it in the same frame; CTA has a cobalt glow. Expected: 280 ms `--ease-ios` entry, matching exit before unmount, neutral shadow.
- Edge case: `prefers-reduced-motion: reduce` with any of the above overlays or new motion. Expected: no animation at all, final state immediately, close still works (no waiting on an `animationend` that never fires).
- Edge case: a variant file is missing or fails to decode. Expected: `onError` falls through to `photo.src` and then to the placeholder exactly as today.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Light mode default and opt-in dark mode via `localStorage["autoplac.theme"]` applied by the inline script before paint (3.1).
- Homepage anatomy: left rail, catalogue header (eyebrow, H1 `{n} vozila u ponudi`, pill search, `Sortiraj`), 1/2/3 column grid, no banner above the grid (3.2); tokens, geometry, `tabular-nums`, `BrandMark` < 24 px, Lucide icons, no §5 bans (3.3).
- Mobile sub-bar, full-height sheet, one column, no horizontal overflow at 390 px (3.4); split-screen auth (3.5); existing motion: `.ap-press`, 500 ms 1.025 photo zoom, card shadow lift, spring heart/switch, sliding indicators, focus rings (3.6).
- Every filter control, matching, sorting, histogram and brand counts, URL keys, 120 ms debounced `replaceState` for drags and `pushState` for discrete clicks (3.7); URL restore and the 301 redirects (3.8); de-duplication, seed-duplicate skipping, pagination in steps of 24, empty state (3.9); deal pill and warm tag gating (3.10).
- Photo fallback local → remote → placeholder, 16/10 frame, first three priority and the rest lazy + async, photo credits and licence data (3.11).
- Listing detail features and scroll restoration (3.12); guest saving in `localStorage["autoplac.saved"]` and merge after login (3.13); `Predaj oglas` redirect, publish, draft, 7-day boost and messages (3.14); auth flows and landing routes (3.15); all `/racun` tabs, `?tab=` / `?razgovor=`, listing actions, messaging, feed import, real-counter analytics (3.16); `/autokuce*`, `/procjena-cijene`, `/ppmv-kalkulator`, legal pages and cookie dialog content (3.17).
- Metadata, canonical URLs, robots, Open Graph, sitemap, robots.txt, manifest and JSON-LD, including ItemList count and the demo-inventory gate (3.18); prerendered slugs, noindex 404, SPA shell routes, security headers and CSP (3.19); `localStorage` keys, `/api/*` contracts, Supabase/D1 data (3.20); the gate (3.21).

**Scope:**
All inputs where `isBugCondition` is false must be completely unaffected by this fix. This includes:
- Every filter, sort, search, location and pagination interaction, and every URL the app reads or writes.
- Guest saving, auth, publish, account, messaging, dealer and analytics flows (only their request timing changes where 2.9–2.11 require it).
- Server-rendered markup of the first paint on every route (only the payload, preload tags, font preload and `srcset` attributes change), SEO output, worker routing and security headers.
- Dev mode (`npm run dev`, non-export): the custom image loader, `_headers` and seed-diff only take effect where stated; the default Next image optimizer keeps working in server mode.

## Hypothesized Root Cause

1. **No route-level code splitting**: `app/marketplace.tsx` is a single client component that statically imports every screen. Webpack merges them into one shared chunk that every route's entry depends on. The only lazy import is `dealership-feed` in `app/account.tsx:760`. A second contributor is probably the Supabase client (`@supabase/supabase-js`), which `account-api.ts` imports statically although it is first used inside the async `api()` call. Data modules used only by the publish form and the `Više filtera` dialog (`src/data/car-catalog`, `equipment-catalog`, `make-equipment`) may also be in the shared chunk. G0 confirms the split with source maps before G5 changes anything.

2. **Catalogue serialized and bundled**: `app/page.tsx` passes `catalog` (all seeds in the static export, because `publicDb()` returns `undefined` when `AUTOPLAC_STATIC_EXPORT=1`) as a client prop. Next serializes client props into the RSC payload, so the seeds appear twice. Side effect: initial `allVehicles` holds the RSC-deserialized objects, and after the mount fetch the seeds come from the bundled `vehicles`, so every object identity changes and `marketValuation`'s `WeakMap` cache is lost (part of 1.8).

3. **Images unoptimized by configuration**: `images.unoptimized: staticExport` disables `srcset`. Static export cannot use the Next optimizer, and no build step generates sizes. Sources are 1280 px (`commons`), 1080 px (`cars`), 804–960 px (`framed`, some `commons`).

4. **No asset caching policy**: there is no `public/_headers` for Cloudflare Workers Static Assets, which serves `/_next/static/*` and `/cars/*` directly (they are not in `run_worker_first`). The preview `ASSETS` shim sets only `content-type`.

5. **Font discovered late**: fontsource emits hashed URLs, so `layout.tsx` cannot reference them in a preload link, and nothing else preloads them.

6. **Coupled data loading**: `refresh()` couples account and inventory in one `Promise.all` and sets both states together; it always re-fetches the account; `toggleSaved` reuses `refresh()`; `savedIds` is derived inline; card callbacks are inline arrows and `CatalogCard` is not memoised.

7. **Overlay lifecycle**: `FilterSheet` and `Dialog` call `showModal()` on mount and `close()` on unmount; parents unmount them on close (`{sheet && <FilterSheet/>}`, `{panel === ... && <Dialog/>}`), so there is no frame in which an exit animation could run. Durations and curves predate the iOS motion rule.

8. **Token drift**: those components were written before `--ap-*` tokens existed and used Tailwind hex literals.

## Correctness Properties

Property 1: Bug Condition - Faster loading, correct data flow, design compliance and scoped motion

_For any_ input X where isBugCondition(X) is true, the fixed system SHALL satisfy expectedBehavior(X): first-load JS for `/` and `/oglas/<slug>` at least 20 % below the 1,264 KB baseline with only first-screen code eager; the seed catalogue delivered once and homepage HTML below 637 KB with an unchanged H1 count at hydration; inline CSS below 173 KB; responsive `srcset` variants, never upscaled, for priority and lazy `/cars/` photos; immutable caching for content-addressed assets; preloaded Inter Latin and Latin Extended subsets; one account request on mount without guest favourites; account rendering without waiting for inventory; an optimistic heart with two requests and revert on failure; referentially stable saved IDs and vehicle objects; neutral shadows; `--ease-ios` entry and exit motion at 280 ms (sheets, drawers) and 200 ms (dialogs, menus); `--ap-*` tokens in the listed components; the scoped grid, card, photo and screen motion; a workflow record; and a written report.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 2.24, 2.25**

Property 2: Preservation - Everything outside the bug condition is unchanged

_For any_ input X where isBugCondition(X) is false, the fixed system SHALL produce the same result as the original system: the same rendered pixels in light and dark mode (apart from the listed intended differences), the same search results and URL behaviour, the same SEO output, worker responses, security headers, `localStorage` keys, `/api/*` contracts and data, and the same workflow outcomes.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21**

Property 3: Bug Condition - Catalogue diff round-trip

_For any_ seed list S and live list L (including live rows that override a seed id, live rows deep-equal to a seed, and new ids), `rebuildCatalog(S, diffCatalog(S, mergeCatalog(S, L)))` SHALL deep-equal `mergeCatalog(S, L)` in content and order, and `diffCatalog` SHALL return an empty list when L adds nothing new, so the homepage count and order at hydration are unchanged while seeds are not serialized.

**Validates: Requirements 2.2, 3.2, 3.9**

Property 4: Bug Condition - Identity-preserving inventory merge

_For any_ previous vehicle list P and incoming list N, `mergeByIdentity(P, N)` SHALL deep-equal N in content and order, SHALL reuse the object from P for every vehicle whose content is unchanged, and SHALL return P itself when every entry is reused in the same order; `matchVehicles(merged, s)` SHALL equal `matchVehicles(N, s)` for any search state s.

**Validates: Requirements 2.8, 2.12, 3.7, 3.9**

Property 5: Bug Condition - Session request counts and optimistic heart

_For any_ session (signed-in or guest, with or without guest favourites, with any favourite list) and any sequence of heart taps where each `favorite` request may succeed or fail, the fixed session logic SHALL issue exactly one `account` call on mount without guest favourites (two with them, the second after `favorites/merge`), SHALL expose the account before inventory resolves, SHALL flip the heart and count synchronously, SHALL issue exactly `favorite` + `account` per signed-in tap with no `inventory` call, and SHALL end with a favourite set equal to the server's final state (failed taps reverted, with the existing Croatian error toast).

**Validates: Requirements 2.9, 2.10, 2.11, 3.13, 3.20**

Property 6: Bug Condition - Responsive variants never upscale

_For any_ local `/cars/**` source of width w0 and any configured width w, the generated variant SHALL have width `min(w, w0)` and the custom loader SHALL return a URL that exists in the build output, while for any non-`/cars/` source the loader and `CarImage` SHALL keep today's unoptimized `src`.

**Validates: Requirements 2.4, 2.5, 3.11**

Property 7: Bug Condition - Reduced motion and transform/opacity only

_For any_ motion event (overlay open/close, result change, card insertion, photo load, screen change) with `prefers-reduced-motion: reduce`, the fixed system SHALL run no animation and SHALL reach the final state (including overlay removal and focus return) without waiting for `animationend`; without reduced motion, every new animation SHALL animate only `transform` and `opacity` with `--ease-ios` within the durations of 2.14–2.21, and no card present at the initial server render SHALL start hidden.

**Validates: Requirements 2.14, 2.15, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 3.6**

Property 8: Preservation - SEO and worker output

_For any_ HTML file under `out/` and any request path handled by `worker/index.mjs`, the fixed build SHALL emit the same `<title>`, meta tags, canonical link, robots, Open Graph data and JSON-LD (including ItemList count), the same sitemap, robots.txt and manifest, and the same worker status code, redirect location, security headers and CSP as the baseline build.

**Validates: Requirements 3.8, 3.18, 3.19**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct (G0 confirms or refutes each item before the matching group starts):

**G0 — Baseline and tooling (no product change)**

**Files**: `scripts/perf-report.mjs` (new), `scripts/visual-diff.mjs` (new), `scripts/visual-check.mjs` (extend), `scripts/design-lint.mjs` (new), `tests/**` (new), `package.json` (add `"test"` script only), `next.config.ts` (env-gated source maps only).

1. **`scripts/perf-report.mjs <label>`**: reads `.next/app-build-manifest.json`, `.next/build-manifest.json` and `out/**/*.html`. Per route it writes raw and gzip bytes of first-load JS, HTML size, inline `<style>` bytes, RSC payload bytes (`self.__next_f.push` script bodies), every `<link rel="preload" as="image">` with its `href`/`imagesrcset`/`imagesizes`, and the bytes the browser would pick at 390×844 DPR 1/2/3 and 1440×900 DPR 1/2 (evaluating the known `sizes` media queries). It also writes an SEO snapshot per HTML file (`<title>`, meta, canonical, robots, OG, every `application/ld+json` block) plus `sitemap.xml`, `robots.txt` and `manifest.webmanifest`. Output: `.kiro/specs/site-speed-design-audit-fix/measurements/<label>.json`.
2. **Source-map analysis**: `next.config.ts` sets `productionBrowserSourceMaps: true` only when `AUTOPLAC_ANALYZE=1`. `perf-report.mjs --modules` sums `sourcesContent` length per source path for each shared chunk, so the report can list which modules sit in `583-*.js`. Normal builds are unaffected.
3. **`scripts/visual-check.mjs` extensions** (same file, same watchdog and `await browser.close(); process.exit(...)` exit path, so it stays the only browser check):
   - `/prijava` is already in the default route list; keep it. Add `VISUAL_TIMEOUT_MS` (default 90 000) for longer flow runs.
   - `VISUAL_REDUCED=1` creates contexts with `reducedMotion: "reduce"` so screenshots are deterministic for pixel diffs.
   - `VISUAL_THEME=dark` sets `localStorage["autoplac.theme"]="dark"` in the init script (for 2.16/2.17 dark checks).
   - `VISUAL_DPR` overrides `deviceScaleFactor` (to measure preloaded bytes at DPR 2/3).
   - `VISUAL_NET=1` logs each request (URL, type, transfer size, `cache-control`) per route to `.tmp-visual-check/network-<route>-<device>.json`, and counts `/api/*` and Supabase requests on mount.
   - `VISUAL_FLOWS=1` runs the scripted workflow list from the Testing Strategy and prints `PASS`/`FAIL` per step; any `FAIL` sets `process.exitCode = 1`.
   - `VISUAL_OUT` sets the output folder so a baseline can go to `.tmp-visual-baseline/`.
4. **`scripts/visual-diff.mjs <baselineDir> <currentDir>`**: compares PNGs pixel by pixel with `sharp` (already a devDependency) and prints the changed-pixel ratio and a bounding box per file. It writes a diff PNG for any file above 0.1 %.
5. **`scripts/design-lint.mjs`**: static scan of `app/**`, `src/**` and `app/globals.css` for coloured shadows (`rgba(29,78,216`, `rgba(37,99,235`), hex literals and Tailwind palette colours (`blue-500` and similar) outside the token definitions and the documented exceptions, transitions or animations that use curves other than `--ease-ios`/`--ease-spring`, `transition-all`, and animated layout properties (`width`, `height`, `top`, `left`, `margin`). It prints `file:line rule`. It is a report tool, and the gate does not depend on it.
6. **Test harness**: `node --import tsx --test "tests/**/*.test.ts"` (Node 24 and `tsx` are already present), wired as `"test"` in `package.json`. Property tests use a small seeded generator in `tests/support/gen.ts` (mulberry32 plus arbitraries for vehicles, search states and session scripts), so no new dependency is needed. If the user prefers `fast-check`, it can replace the helper as a devDependency after explicit approval.
7. **Baseline capture** on F: `npm run build:site`, `perf-report.mjs before`, `AUTOPLAC_ANALYZE=1` build with `perf-report.mjs before-modules`, preview restart, then `visual-check.mjs` with `VISUAL_OUT=.tmp-visual-baseline` for light, `VISUAL_REDUCED=1`, dark, `VISUAL_SHEET=1`, `VISUAL_NET=1` at DPR 1/2/3. Rebuild normally afterwards so the analysis build is never deployed.

**G1 — Cache headers (2.6)**

**Files**: `public/_headers` (new), `scripts/preview-site.mjs`.

1. `public/_headers` (copied to `out/` and `dist/client/` by the existing build) with:
   - `/_next/static/*` → `Cache-Control: public, max-age=31536000, immutable`
   - `/fonts/*` → same (G2 puts the package version in the path)
   - `/cars/_w/*` → same (G6 puts the variant version in the path)
   - Unversioned `/cars/*` originals, `/brands/*`, `/images/*`, `/hero-twilight.webp` → `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` (moderate, because their names are not content-addressed).
   - No rule for HTML, `/api/*` or worker-routed paths. Cloudflare applies `_headers` only to assets it serves directly, so worker responses keep their current headers.
2. `scripts/preview-site.mjs`: the `ASSETS` shim parses `out/_headers` once (simple `path-glob → headers` parser) and adds matching headers to file responses, so the preview reflects production and G1 can be measured with `VISUAL_NET=1`. HTML responses and `/api/*` stay untouched. The worker is not changed.

**G2 — Font preload (2.7)**

**Files**: `public/fonts/inter-5.3.0/*.woff2` (7 files copied byte-for-byte from `node_modules/@fontsource-variable/inter/files/*-wght-normal.woff2`), `app/fonts.css` (new), `app/layout.tsx`.

1. `app/fonts.css` declares the same seven `@font-face` rules as `@fontsource-variable/inter/index.css`: family `'Inter Variable'`, `font-weight: 100 900`, `font-display: swap`, identical `unicode-range` values, URLs under `/fonts/inter-5.3.0/`.
2. `app/layout.tsx` replaces `import "@fontsource-variable/inter"` with `import "./fonts.css"` and adds, in `<head>`, `<link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous">` for `inter-latin-wght-normal.woff2` (48 KB) and `inter-latin-ext-wght-normal.woff2` (85 KB). Croatian `č ć đ š ž` (U+010C–U+017E) live in the Latin Extended subset, so preloading only `latin` would still cause a late swap for those glyphs. Both files are downloaded today on every first visit, so the preload changes priority, not bytes. Cyrillic, Greek and Vietnamese are not preloaded.
3. A unit test asserts that the copied files are byte-equal to the installed package, so a package upgrade without a copy refresh fails `npm test`. The versioned folder name keeps the immutable cache safe.

**G3 — Data loading (2.8–2.12)**

**Files**: `app/session-sync.ts` (new, pure), `app/catalog-merge.ts` (new, pure), `app/marketplace.tsx`.

1. **Characterization first**: move the current `refresh` / `mergeGuestFavorites` / `toggleSaved` logic into `app/session-sync.ts` as functions that take an injected `api` and state setters, without changing behaviour. Tests that count `api` calls are written against this unchanged version and fail as expected (exploration).
2. **`loadSession({ api, readGuestIds, clearGuestIds, setAccount, setRemote, setLoaded })`**:
   - `accountTask = api('account').then(async a => { if (a && guestIds.length && await mergeGuest(a)) a = await api('account'); setAccount(a); return a; })`. The second `account` call happens only after a successful `favorites/merge` (2.9).
   - `inventoryTask = api('inventory').then(inv => { setRemote(prev => mergeByIdentity(prev, inv)); setLoaded(true); })`.
   - Each task sets its own state when it resolves (2.10). `refresh()` stays `await Promise.all([accountTask, inventoryTask])` and still rejects if either fails, so callers (`publish`, `signedIn`, `signOut`, `startChat`, `AccountPage refresh`) keep their error handling and messages. Only the mount `catch` changes slightly: when inventory fails but the account succeeded, `/racun` shows the account instead of the error page, which is the behaviour 2.10 asks for. The report records this.
3. **`mergeByIdentity(prev, next)`** in `app/catalog-merge.ts`: index `prev` by `id`; for each `next` item, reuse the `prev` object if `stableEqual(prevItem, nextItem)` (key-sorted JSON comparison; vehicles are plain JSON from the API); return `prev` itself if every item was reused in the same order. Result content and order equal `next`, as today (2.8).
4. **Optimistic heart** (`toggleFavorite`): compute `willSave` from the current `savedIds`; `setAccount(a => withFavorite(a, id, willSave, price))` immediately; then `await api('favorite', {id, saved: willSave, price})`; then `setAccount(await api('account'))`. On failure: `setAccount(a => withFavorite(a, id, !willSave))` (revert that id only, so concurrent taps on other ids are not affected) and `setNotice(error.message || "Promjena nije spremljena.")`, the existing toast. No `inventory` request (2.11). The guest path is unchanged (`localStorage["autoplac.saved"]`, `"Spremljeno do zatvaranja stranice."`).
5. **Stable saved IDs** (2.12): `const savedIds = useStableIds(account ? account.favorites : undefined, saved)`. The hook keeps the previous array when the ID sequence is unchanged, so a refreshed account object with the same favourites does not invalidate `inventory` / `results` memos. `savedCount` moves into a `useMemo` on `[allVehicles, savedIds]`.
6. **Memoised cards**: a `MemoCatalogCard = memo(...)` wrapper inside `marketplace.tsx` receives `vehicle`, `saved`, `eager`, `enterDelay` and two stable callbacks `onOpenId` / `onSaveId` created with `useCallback(..., [])` over a `latest` ref (`latest.current = { openListing, toggleSaved }` assigned every render). The callbacks always call the latest closure, so memoisation cannot cause stale `account` or `savedIds` reads. `CatalogCard` in `app/vehicle-card.tsx` is not changed. The same stable callbacks go to `DealershipDirectoryView` and `Detail`.

**G4 — Catalogue once (2.2)**

**Files**: `app/catalog-merge.ts`, `app/page.tsx`, `app/rabljena-vozila/page.tsx`, `app/marketplace.tsx`.

1. `diffCatalog(seeds, catalog)`: the entries of `catalog` whose `id` has no seed, or whose content is not `stableEqual` to the seed with that `id`, in catalogue order. `rebuildCatalog(seeds, diff)`: `new Map(seeds.map(v => [v.id, v]))`, then `map.set(d.id, d)` for every diff entry (an existing key keeps its position, a new key is appended), returning `[...map.values()]`. This reproduces `new Map([...seeds, ...live])` from `getPublicCatalog()` exactly (Property 3).
2. `app/page.tsx` and `app/rabljena-vozila/page.tsx` pass `catalogDiff={diffCatalog(staticCatalogVehicles(), catalog)}` instead of `initialVehicles={catalog}`. JSON-LD keeps using the full `catalog`, so ItemList is unchanged (3.18).
3. `Marketplace` gets an optional `catalogDiff?: Vehicle[]` prop. When it is present, `remote` initialises to `rebuildCatalog(vehicles, catalogDiff)`, which gives the same content and order as today and reuses the bundled seed objects, so the post-mount merge keeps their identity. Routes that pass `initialVehicles` subsets (`/oglas/*`, `/autokuce/*`, `/rabljena-vozila/*`, `/grad/*`) are not changed.
4. Exploration guard: a test asserts `stableEqual(staticCatalogVehicles(), vehicles)`. If server and client seeds ever diverge, the test fails before any HTML is affected.

**G5 — Code splitting (2.1)**

**Files**: `app/marketplace.tsx`, `app/lazy-screens.tsx` (new), `app/account-api.ts`, plus possibly `src/lib/supabase/*` and `src/components/Navbar.tsx`.

1. `app/lazy-screens.tsx` (`"use client"`) exports `next/dynamic` wrappers with SSR kept on (so prerendered routes still render the same HTML and the needed chunk is included only for that route): `AccountPage`, `AuthPage`, `PublishForm`, `ValuationPage`, `TaxCalculator`, `DealershipDirectoryView`, `LegalPage`, `ReportDialog`, `ComparisonModal` (if imported from the shell), and `Detail`. Each wrapper exposes `preload()` (the same `import()` promise). The `loading` fallback is `<main className="shell" aria-busy="true" style={{ minHeight: "60vh" }} />`, with no text and no layout jump of the footer.
2. `marketplace.tsx` imports these wrappers instead of the modules. Type-only imports (`AccountTabKey`, `LegalPath`, `legalLinks`) move to small type/data modules if needed, so the shell does not pull the screen modules back in.
3. **Route preload**: in the mount effect and on `path` change, call `preload()` for the screen the current path needs (`/racun` → account, `/prijava`/`/registracija` → auth, `/predaj-oglas` → publish + auth). For `/racun`, the account chunk then downloads in parallel with the account request instead of after it.
4. **Intent preload**: `Navbar` accepts an optional `onIntent(href)` and calls it on `pointerenter`/`focus`/`pointerdown` of nav links, `Predaj oglas` and the avatar. The rail's `Više filtera` button and the detail page's `Prijavi` do the same for their dialogs.
5. **Lazy Supabase client** (applied only if the G0 module analysis shows it in the shared chunk): `account-api.ts` loads `supabaseApi` with `await import(...)` inside `api()`. The marketplace auth-code exchange effect loads `getSupabaseBrowserClient` the same way. `api()` is already async, so callers see no difference.
6. **Further candidates** (applied only if the 20 % target is not met after steps 1–5): move `FilterControls` (the `Više filtera` dialog body with the equipment and model catalogues) behind `next/dynamic` with intent preload on the button. Each candidate is a separate, measured commit.
7. Measurement: `perf-report.mjs g5` must show `/` and `/oglas/<slug>` first-load JS ≤ 0.8 × baseline (raw), and the module list must show the split chunks off the shared entry.

**G6 — Responsive photos (2.4, 2.5)**

**Files**: `scripts/image-variants.mjs` (new), `scripts/build-site.mjs`, `src/lib/image-loader.ts` (new), `next.config.ts`, `src/components/CarImage.tsx`, `scripts/verify-vehicle-coverage.mjs` (extend).

1. **Generator** `scripts/image-variants.mjs`: for every raster file under `public/cars/**` (excluding `_w`), and for each width W in `[256, 384, 640, 828, 1080, 1280]`, it writes `/cars/_w/<version>/<W>/<relative path>.webp`. If W < source width, it downscales with `sharp().resize({ width: W, withoutEnlargement: true }).webp({ quality: 90, effort: 5 })`. If W ≥ source width, it writes the source pixels re-encoded at quality 90 (no enlargement; `.webp` sources are copied byte-for-byte). Variants are therefore never upscaled and every URL the loader can produce exists. `preview` thumbnails (`/cars/framed/*`) are their own sources and are never used to build a card-size variant of another photo. `version` = first 10 hex characters of SHA-256 over the sorted source paths and bytes, the width list and the encoder settings. Output is cached in `node_modules/.cache/autoplac-variants/<version>/` and copied into `out/cars/_w/<version>/` after `next build`.
2. **`scripts/build-site.mjs`**: compute `version` and run the generator before `next build`, export `NEXT_PUBLIC_IMAGE_VARIANT_VERSION=<version>` to the build, copy variants into `out/` after the build, then run the existing inline-stylesheet check unchanged.
3. **`src/lib/image-loader.ts`** (custom loader, static export only): `({ src, width }) => src.startsWith("/cars/") && !src.startsWith("/cars/_w/") ? "/cars/_w/" + VERSION + "/" + pick(width) + src.slice(5).replace(/\.(jpe?g|png)$/i, ".webp") : src`, where `pick` returns the smallest configured width ≥ `width` (capped at 1280).
4. **`next.config.ts`** (static export branch only): `images: { loader: "custom", loaderFile: "./src/lib/image-loader.ts", deviceSizes: [384, 640, 828, 1080, 1280], imageSizes: [256], qualities: [75, 90] }`. The server-mode branch keeps today's settings (`remotePatterns`, default optimizer).
5. **`CarImage`**: under static export, `optimizable` is true only for `/cars/` sources, so `/uploads/imported/*`, Supabase and Wikimedia URLs stay `unoptimized` exactly as today. Server mode keeps the current regex. `sizes` defaults stay exactly as in DESIGN.md §4.6. `priority={eager}` now emits `<link rel="preload" as="image" imagesrcset imagesizes>` automatically. `onError` → `recover()` is unchanged, so a broken variant still falls back to `photo.src` and then to the placeholder (3.11).
6. **Coverage**: `scripts/verify-vehicle-coverage.mjs` (or a sibling check it calls) asserts that every `backup` path in `app/photos.json` and every seeded vehicle photo has all six variants under `out/cars/_w/<version>/` after a build, and that no variant is wider than its source. When `out/` is missing, the check runs the same assertion against the generator cache.
7. Expected numbers (to be measured, not assumed): 390 px DPR 1 picks 640 w for all three priority images; DPR 2 picks 828 w; DPR 3 picks 1280 w (no saving at DPR 3 with the §4.6 `sizes`; the report states this rather than changing the locked `sizes`). Desktop 1440 at 33vw picks 640 w (DPR 1) or 1080 w (DPR 2).

**G7 — Design-system fixes (2.13–2.16)**

**Files**: `app/filter-rail.tsx`, `app/globals.css`, `app/ui.tsx`, `src/components/Navbar.tsx`, `app/use-exit-motion.ts` (new), `app/account.tsx`, `app/autokuce-directory.tsx`, `app/faq-accordion.tsx`, `app/detail.tsx`.

1. **Neutral shadows (2.13)**: thumb dot `shadow-[0_2px_8px_rgba(29,78,216,0.28)]` → `shadow-[0_2px_8px_rgba(0,0,0,0.12)]` (the DESIGN.md medallion elevation); sheet CTA `shadow-[0_6px_16px_rgba(29,78,216,0.28)]` → `shadow-[0_1px_3px_rgba(16,24,40,0.04)]` (resting elevation). `bg-white` on the dot → `bg-(--ap-card)` (identical in light).
2. **Timings (2.14)**: `.ap-sheet[open]` 320 ms → 280 ms `var(--ease-ios)`; `.ap-menu` (Navbar drawer) 260 ms → 280 ms; `.dialog[open]` → `200ms var(--ease-ios)` with `opacity 0→1` and `translateY(7px)→0`; `.dialog.filter-drawer[open]` (a sheet) → 280 ms. The dead `.site-mobile-nav:not([hidden])` 160 ms rule and its `site-drawer-in` keyframes are removed (they match no element; G0 screenshots confirm no visual change).
3. **Exit motion (2.15)**: `useExitMotion(ref, onClose, ms)` returns `requestClose()`. It sets `data-closing` on the element, adds `pointer-events: none`, waits for `animationend` on that element or a `ms + 80` timeout (whichever comes first), then calls `onClose()` once. With `matchMedia("(prefers-reduced-motion: reduce)")` it calls `onClose()` immediately. Repeated calls while closing are ignored.
   - `FilterSheet`: X button, CTA, Escape (`onCancel`) and backdrop click call `requestClose()`. `onAdvanced` (switching to the `Više filtera` dialog) stays an instant parent-driven close. CSS: `.ap-sheet[data-closing] { animation: ap-sheet-out 280ms var(--ease-ios) forwards }` and a backdrop fade-out.
   - `Dialog` (`app/ui.tsx`): the X button, Escape and backdrop click call `requestClose()`. Parent-driven unmounts (for example after a successful publish) stay instant; the report records this. CSS `.dialog[data-closing]` uses 200 ms (280 ms for `filter-drawer`).
   - Navbar drawer: `closing` state keeps the `<nav>` visible with `data-closing` for 280 ms after `open` becomes false, then sets `hidden`. Reduced motion hides it immediately.
   - Focus return is unchanged because `dialog.close()` still runs in the unmount cleanup after the animation, and the native dialog restores focus. The Navbar keeps its current focus handling.
4. **Tokens (2.16)**: `text-[#2563EB]` / `hover:text-[#2563EB]` / `hover:border-[#2563EB]` → `--ap-focus`; `bg-[#2563EB]` → `bg-(--ap-focus)`; `bg-[#2563EB]/15|/10` → `bg-(--ap-focus)/15|/10`; `text-white` on the own-message bubble → `text-(--ap-on-accent)`; `border-[#2563EB] bg-blue-500/10` → `border-(--ap-focus) bg-(--ap-focus)/10` (the only change that is not pixel-identical in light, a tint shift from `#3B82F6` to `#2563EB` at 10 %; the report lists it); detail mark wrappers `bg-white text-[#111318]` → `bg-(--ap-card) text-(--ap-ink)`. These literals are documented exceptions and stay unchanged: the obsidian auth panel `bg-[#111318]` (DESIGN.md §4c), the navbar `A` mark (`bg-[#111318] dark:bg-white`, SKILL.md), and the official Google sign-in colours in `GoogleIcon`.

**G8 — New motion (2.18–2.23)**

**Files**: `app/motion.ts` (new, small helpers), `app/marketplace.tsx`, `src/components/CarImage.tsx`, `app/globals.css`.

1. **Grid fade (2.18)**: `update(next, replace)` sets `animateResults.current = !replace` (discrete changes only; slider drags and typing use `replace`, so they never pulse). A `useLayoutEffect` on the visible result id list runs `grid.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" })` via the Web Animations API when the flag is set and reduced motion is off. Results update in the same frame and nothing is delayed. Layout properties are not animated and no element is remounted.
2. **New-card entrance (2.19)**: `useNewIds(visibleIds)` stores the previous commit's IDs in a ref, seeded from the first client render, so SSR and hydration cards are never new. Each newly inserted card gets `data-enter` and `--ap-enter-delay: min(k, 5) * 40ms` (k = order among new cards, so at most 6 distinct delays). CSS: `@media (prefers-reduced-motion: no-preference) { .ap-card[data-enter] { animation: ap-card-in 280ms var(--ease-ios) var(--ap-enter-delay, 0ms) backwards } }` with `@keyframes ap-card-in { from { opacity: 0; transform: translateY(8px) } }`. `backwards` (not `both`) releases the transform after the animation, so the existing `:active` scale and hover shadow keep working (3.6).
3. **Photo fade-in (2.20)**: in `CarImage`, for non-`eager`, non-`layer` images, a mount effect sets `pending` only when the `<img>` is not yet `complete`. `pending` adds `data-pending` (`opacity: 0`), and `onLoad` clears it, so the existing `opacity` transition plays. The transition changes from `180ms ease-out` to `240ms var(--ease-ios)` in `.vehicle-photo img` and `.ap-card .vehicle-photo img`. Images that finish before hydration and the three priority images are never hidden, so LCP is unaffected. The shimmer placeholder stays.
4. **Screen fade (2.21)**: a `useLayoutEffect` on `[path, detailId]`, skipped on first mount, animates `#glavni-sadrzaj` with `[{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }]`, 200 ms `--ease-ios`. It does not touch the navbar, footer or the existing `scrollToTop` / scroll restoration effects.
5. **Reduced motion (2.22)**: CSS rules sit inside `prefers-reduced-motion: no-preference`; the existing global `reduce` rule stays; every WAAPI call and `useExitMotion` checks `matchMedia` first.
6. **Constraints (2.23)**: transform and opacity only; no new dependency; no change to the server-rendered first paint, so first-load JS and first paint are not delayed (checked by `perf-report.mjs` and the reduced-motion pixel diff).

**G9 — CSS pruning (2.3)**

**Files**: `app/globals.css`, `scripts/css-usage.mjs` (new, report tool).

1. `scripts/css-usage.mjs` parses `globals.css` into top-level rules (inside `@media` blocks too), extracts class and id tokens from each selector, and searches the full text of `app/**`, `src/**` and `out/**/*.html` for each token as a substring. A rule is a removal candidate only if none of its tokens appear anywhere. Substring matching is conservative, so dynamically built class names (`listing-photo-${...}`) protect their prefixes.
2. Always kept: rules containing `--nav-height`, `.hero-search` or `.dark` (the `scripts/build-site.mjs` inline-stylesheet check), `:root` / `html.dark` token blocks, element selectors, `@font-face`, `@keyframes` still referenced, and the `prefers-reduced-motion: reduce` blocks.
3. Candidates are removed in batches of related blocks. After each batch: gate, then `visual-diff.mjs` against the G8 screenshots in light, dark and reduced-motion modes. The changed-pixel ratio must be 0 % (≤ 0.01 % allowed for anti-aliasing noise, inspected manually). A non-zero diff reverts the batch.
4. Measured as inline `<style>` bytes per route in `perf-report.mjs`; target only "smaller than 173 KB", and the report states the achieved number.

**G10 — Audit, workflows, report (2.17, 2.24, 2.25)**

1. **Screen audit**: for each screen in DESIGN.md §4, §4b and §4c, at 1440×900 and 390×844, in light and dark, check the screenshot against the §7 checklist (tokens, geometry, `tabular-nums`, `.ap-press`, 44 px targets, no nested bordered boxes, no clipped labels), using `design-lint.mjs` output as a pointer list. Fix each finding inside the design system as a small separate commit, or list it in the report with the reason it was left.
2. **Workflow check**: `VISUAL_FLOWS=1 node scripts/visual-check.mjs` (see Integration Tests) plus `npm test`.
3. **Report**: `.kiro/specs/site-speed-design-audit-fix/report.md`, with raw data in `.kiro/specs/site-speed-design-audit-fix/measurements/` (`before.json`, `before-modules.json`, `g1.json` … `after.json`). Sections:
   - Findings (each 1.x clause plus every new finding from G0 and G10)
   - Changes by group, with files and commit IDs
   - Before/after table: first-load JS per route (raw and gzip), homepage HTML, inline CSS, RSC payload, preloaded image bytes at 390 DPR 1/2/3 and 1440 DPR 1/2, requests on mount (guest and signed-in), requests per heart tap, cache headers per asset class
   - Gate results per group
   - Pixel-diff summary with every intended difference named
   - Workflow results
   - Deliberately unchanged items, with reasons (for example DPR 3 `sizes`, parent-driven dialog closes, documented hex exceptions, Supabase-backed flows not run without a test account)

## Testing Strategy

### Validation Approach

The strategy has two phases. First, surface counterexamples on the unfixed code F to confirm or refute each root-cause hypothesis. Then verify that F' satisfies Property 1 for every input in C and Property 2 for every input outside C. The same harness runs after every group, so a regression shows up in the group that caused it. Tools: `npm test` (`node:test` + `tsx`, property tests with the seeded generator), `scripts/perf-report.mjs`, `scripts/visual-check.mjs` (only browser tool), `scripts/visual-diff.mjs`, `scripts/design-lint.mjs` and the AGENTS.md gate.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate each bug before implementing the fix. Confirm or refute the root-cause analysis. If a hypothesis is refuted, re-hypothesize before starting that group.

**Test Plan**: Run the measurement scripts and the unit tests on F (after the behaviour-neutral G0 and G3 step 1 extraction) and record the failures as counterexamples in `measurements/before.json` and the report.

**Test Cases**:
1. **Shared chunk contents**: `AUTOPLAC_ANALYZE=1` build + `perf-report.mjs --modules` lists `app/account.tsx`, `app/publish.tsx`, `app/valuation-page.tsx`, `app/buyer-tools.tsx`, `app/autokuce-directory.tsx`, `app/legal.tsx` and possibly `@supabase/*` in the chunk loaded by `/` (will fail the 0.8 × threshold on F).
2. **Double catalogue**: `out/index.html` RSC payload contains a seed id such as the BMW G20 listing, and its size is ~313 KB (will fail on F). The seed equality test `stableEqual(staticCatalogVehicles(), vehicles)` is expected to pass; if it fails, G4 needs a different design.
3. **Preload width**: `perf-report.mjs` shows three image preloads with `href` and no `imagesrcset`, ~717 KB at 390 DPR 1 (will fail on F).
4. **Cache headers**: `VISUAL_NET=1` shows `/_next/static/*` and `/cars/*` responses without `cache-control` (will fail on F).
5. **Font preload**: no `<link rel="preload" as="font">` in `out/index.html` (will fail on F).
6. **Request counts**: `session-sync` tests with a counting fake `api`: signed-in mount without guest favourites → `account` ×2 (expected 1); `/racun` account visible only after inventory resolves (deferred-promise fake); heart tap → 4 calls including `inventory`, heart flips after the last (will fail on F).
7. **Identity**: test that mounting with the RSC-shaped (deep-cloned) seeds and then merging the API response yields new objects for unchanged vehicles; render-count probe on `CatalogCard` in a `react-dom/server`-free test of `useStableIds` / memo props (will fail on F).
8. **Design**: `design-lint.mjs` reports `filter-rail.tsx:147`, `:486`, the 320/260/170 ms rules, and the hex literals in the four components (will fail on F). It also confirms or refutes that `.site-mobile-nav` matches no element.
9. **Exit motion**: `VISUAL_FLOWS` step "sheet close" checks `document.querySelector('#filter-sheet')` 50 ms after tapping the CTA. On F it is already gone (will fail on F).
10. **Edge**: with `VISUAL_REDUCED=1`, the sheet close is immediate on F and must stay immediate on F' (this one should pass on both).

**Expected Counterexamples**:
- Account/publish/valuation code in `/` first-load JS; seed catalogue in the homepage RSC payload; 1280 px preloads on a 390 px viewport; no immutable headers; no font preload.
- `account` fetched twice; account blocked by inventory; heart waits on four requests; unchanged vehicles get new objects; saved IDs change identity on every render.
- Possible causes: static imports in the client shell, client props serialization, `images.unoptimized`, no `_headers`, hashed font URLs, coupled `Promise.all`, inline derivations and callbacks, unmount-driven overlay closing.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed system produces the expected behavior.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := system_fixed(X)
  ASSERT expectedBehavior(result)
END FOR

FUNCTION expectedBehavior(result)
  MATCH result.input
    RouteLoad:
      RETURN firstLoadJS('/') <= 0.8 * 1264KB AND firstLoadJS('/oglas/<slug>') <= 0.8 * 1264KB
         AND lazyScreens NOT IN firstLoadJS(route) unless route renders them
         AND html('/') < 637KB AND payload('/') contains no unchanged seed
         AND h1Count(ssr) = h1Count(afterHydration)
         AND inlineCss(route) < 173KB AND inlineCssCheck(build-site) passes
         AND preload('/') uses imagesrcset AND bytes(preload, 390, dpr1) < 717KB
         AND cacheControl(contentAddressed) = 'public, max-age=31536000, immutable'
         AND cacheControl(html, api) = baseline
         AND fontPreloaded([latin, latin-ext])
    SessionEvent:
      RETURN apiCalls(mount, signedIn, noGuest) = [account, inventory]
         AND accountVisibleBefore(inventoryResolved)
         AND heartFlipsSynchronously AND apiCalls(heartTap) = [favorite, account]
         AND (requestFailed IMPLIES heartReverted AND toast = existing message)
         AND sameIdentity(savedIds, previous) when favourites unchanged
         AND sameIdentity(vehicle, previous) when content unchanged
    PhotoLoad:
      RETURN servedWidth = smallest variant >= renderedWidth * dpr AND servedWidth <= sourceWidth
    DesignRender:
      RETURN noColouredShadow AND usesTokens AND compliesWithDesignMd(mode)
    MotionEvent:
      RETURN (reducedMotion IMPLIES noAnimation AND finalStateImmediately)
         AND (NOT reducedMotion IMPLIES easing = --ease-ios AND duration = spec
              AND animatedProps SUBSET {transform, opacity}
              AND exitPlayedBeforeRemoval for closeOverlay)
    ProcessEvent:
      RETURN workflowRecordExists AND reportExists('.kiro/specs/site-speed-design-audit-fix/report.md')
END FUNCTION
```

Concretely: `perf-report.mjs after` compared against `before.json` with thresholds (fails the run if a threshold is missed); `npm test` (Properties 3–7); `VISUAL_NET=1` (headers, preloaded bytes per DPR, request counts on mount); `VISUAL_FLOWS=1` (exit motion presence, heart responsiveness); `design-lint.mjs` (no remaining findings in scope).

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed system produces the same result as the original system.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT system_original(X) = system_fixed(X)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: Observe behavior on the unfixed code first (baseline screenshots in light, dark and reduced-motion modes, the SEO snapshot, worker responses, search outputs), then write property-based and snapshot tests that capture that behavior and run them after every group.

**Test Cases**:
1. **Search preservation**: for random `Search` states and random inventories, `matchVehicles`, `dedupeListings`, `readSearch(writeSearch(s))` and `searchFilterCount` give the same results on objects reused by `mergeByIdentity` as on fresh copies. `search.ts` is not edited, and the tests guard the inputs it receives.
2. **Visual preservation**: `visual-diff.mjs` of reduced-motion screenshots against the G0 baseline after every group. Allowed differences are listed per group (G6 photo resampling inside photo frames, G7 thumb/CTA shadow and the `bg-blue-500/10` tint, G7/G8 nothing else). Any other changed region fails the group.
3. **SEO and worker preservation (Property 8)**: the `perf-report.mjs` SEO snapshot must equal `before.json` except for the added preload `<link>` tags. A worker unit test with a fake `ASSETS` and no `DB` checks legacy `?oglas=` 301, `/oglasi/*` 301, `/rabljena-vozila/grad/*` 301, legal 301s, the noindex 404 for an unknown slug, the shell route fallback with noindex for `/oglas/*`, and that `SECURITY_HEADERS` and the CSP string equal the baseline.
4. **Badge and photo preservation**: random vehicles → the deal pill renders only when `meetsPublicBadge && showPriceBadge === true`; the warm tag only for `registrationUntil` or the `pdv` flag; `CarImage` source order stays `[backup, src]` with dedupe, and `recover()` advances in the same order (component logic test with a fake image element).
5. **Storage and API contract preservation**: the guest heart path writes `localStorage["autoplac.saved"]` with the same JSON; `favorites/merge`, `favorite`, `account` and `inventory` payloads are byte-identical to F for the same inputs (recorded through the counting fake `api`).
6. **Hydration preservation**: for `/` and `/rabljena-vozila`, the SSR HTML card list (ids, order, H1 text) in `out/*.html` is equal to the baseline.

### Unit Tests

- `catalog-merge`: `diffCatalog` / `rebuildCatalog` / `mergeByIdentity` / `stableEqual` edge cases (empty lists, duplicate ids in input, seed override, reordering, deleted vehicles).
- `session-sync`: mount (guest, signed-in, guest favourites present, merge failure keeps guest favourites), `/racun` ordering with deferred promises, heart success, failure revert, two concurrent taps on different ids, error toast text unchanged.
- `useStableIds` and the memo card props: same ids → same array; changed ids → new array.
- `image-loader` and variant generator: URL mapping, width picking, `.jpg` → `.webp`, non-`/cars/` passthrough, `withoutEnlargement`, version hash changes when any source byte changes.
- `useExitMotion`: calls `onClose` once after `animationend` or after the timeout, immediately with reduced motion, and ignores repeated calls.
- Font copy byte-equality; `_headers` rule matching (the parser shared with the preview).

### Property-Based Tests

- Property 3: random seed lists and live lists (overrides, equal duplicates, new ids) → diff/rebuild round-trip equals `getPublicCatalog`'s Map semantics; empty diff when nothing changed.
- Property 4: random previous/next inventories with random mutations → content and order equal `next`, unchanged entries reuse objects, all-unchanged returns `prev`; `matchVehicles` equality for random searches.
- Property 5: random session scripts (signed-in or guest, guest favourites, sequences of heart taps with random success or failure, interleaved resolution order) → exact `api` call sequence and a final favourite set equal to the server's state.
- Property 6: random source widths (256–2048) and requested widths → variant width `min(W, w0)`, the URL exists in the generated set, never upscaled.
- Property 7 (logic level): random motion events with reduced motion on → no `animate()` call and immediate final state; off → only `opacity`/`transform` keyframes, `--ease-ios` easing and durations within spec; cards from the first render never receive `data-enter`.

### Integration Tests

All browser steps run inside `scripts/visual-check.mjs` (`VISUAL_FLOWS=1`, `VISUAL_TIMEOUT_MS=240000`) against the rebuilt preview on port 4323. No interactive browser tools are used.
- **Browse, filter, sort, URL sync (3.7, 3.8)**: for each rail control (quick search, body pill, price slider drag and OD/DO, km slider, brand checkbox, CVH switch, deals switch, sort, navbar location, one `Više filtera` field), apply it, assert the expected URL key, an H1 count consistent with the cards, `replaceState` for drags (history length unchanged) and `pushState` for clicks; then `goBack()` / `goForward()` restore the previous state.
- **Listing round trip (3.12)**: scroll the grid, open a card, assert `/oglas/<slug>`, gallery, key specs, `Prikaži broj telefona`; go back and assert `scrollY` within 2 px of the stored position.
- **Guest save (3.13)**: tap a heart, assert the heart state in the same frame, the `Spremljeno` count, `localStorage["autoplac.saved"]` and the card on `/spremljeno`.
- **Sheet, drawer, dialogs (2.14, 2.15, 3.4)**: open and close the mobile filter sheet via X, CTA, Escape and backdrop; assert the element is still present during the exit window and removed after it; focus returns to the `Filteri` button; repeat with `VISUAL_REDUCED=1` (immediate removal). The same for the Navbar drawer and one `Dialog` (`Podijeli`).
- **Motion (2.18–2.21)**: after a discrete filter change, `grid.getAnimations()` has one opacity animation; after `Prikaži još vozila`, only appended cards have `data-enter` and the first 24 do not; lazy photos reach opacity 1; a nav click to `/autokuce` produces one animation on `#glavni-sadrzaj`; with reduced motion, `getAnimations()` is empty everywhere.
- **`Predaj oglas` (3.14)**: as a guest, click `Predaj oglas` → `/prijava?next=/predaj-oglas`.
- **Auth, account, analytics, publish (3.15, 3.16, 3.14)**: the preview build talks to the configured Supabase project, so the script never creates accounts or listings on its own. These steps run only when the user provides a dedicated test account through `VISUAL_TEST_EMAIL` / `VISUAL_TEST_PASSWORD`. They then sign in, open every `/racun` tab via `?tab=`, open a conversation via `?razgovor=`, check that seller analytics show counters only, tap a heart and count network requests (expected `favorite` + `account`), and save a draft without publishing. Publishing with a boost is never run against the live project. Without credentials these steps are recorded as "not run" in the report and covered by the `session-sync` tests.
- **Theme toggle (3.1)**: toggle dark, reload, assert `html.dark` before first paint (no light flash in the first screenshot) and `localStorage["autoplac.theme"]`; toggle back.
- **Network (2.4, 2.6, 2.9)**: `VISUAL_NET=1` at 390 DPR 1/2/3 and 1440 DPR 1/2 records preloaded image bytes, cache headers per asset class and `/api` + Supabase request counts on mount for the report.
- **Gate**: the full AGENTS.md gate after every group; `.tmp-visual-check/` and `.tmp-visual-baseline/` are deleted before each commit.
