# Implementation Plan

## Overview

The tasks follow the design's group order G0 → G10. G0 (tasks 1–3) adds measurement and test tooling, captures the baseline of the unfixed code F, writes the bug condition exploration test (expected to fail) and the preservation tests (expected to pass). G1–G9 (tasks 4–12) each apply one isolated change group and end with a checkpoint that runs the full verification gate, a `perf-report.mjs` measurement and a `visual-diff` against the baseline. G10 (task 13) audits every screen, runs the scripted workflow check and re-runs Properties 1 and 2. Task 14 writes `report.md`.

## Notes

- Read `DESIGN.md` and `SKILL.md` at the repository root in full before modifying any file. Light-First Editorial only: `#F5F6F8` canvas, white rounded cards, `#111318` ink, ink + cobalt `#1D4ED8` + warm `#D97706`. No gradients, glows, coloured shadows, violet/indigo/teal, emoji icons, fake ratings or leasing estimates. Dark mode stays opt-in.
- Groups run strictly in design order G0 → G10. Run `git status` before each group and leave unrelated user changes untouched. Keep every change minimal and reversible. Stage files by name, never `.tmp-*` folders. No `git reset --hard`, `git clean`, force push, `--no-verify` or `--amend` after a hook failure.
- No new runtime dependency and no animation library. Property tests use the hand-written seeded generator in `tests/support/gen.ts` (mulberry32). `fast-check` may replace it as a devDependency only after explicit user approval.
- Playwright MCP and interactive browser tools are forbidden. `scripts/visual-check.mjs` is the only browser check. Start `node scripts/preview-site.mjs` as a background process, never as a blocking shell call.
- Never create accounts, publish listings or buy boosts against the live Supabase project. Signed-in workflow steps run only when the user supplies `VISUAL_TEST_EMAIL` / `VISUAL_TEST_PASSWORD`; otherwise they are recorded as "not run" and covered by the `session-sync` unit tests.
- `.tmp-visual-baseline/` (G0 baseline, F) and `.tmp-visual-g8/` (G8 reference for G9) are not in `.gitignore`. Keep them on disk, never stage them, and delete them only in task 14.
- **Checkpoint gate** (AGENTS.md / SKILL.md §4), run in this order at the end of every group: `npm run typecheck` → `node scripts/verify-vehicle-coverage.mjs` → `npm run build:site` → restart `node scripts/preview-site.mjs` on port 4323 and confirm HTTP 200 → `node scripts/visual-check.mjs` (desktop 1440×900 and mobile 390×844 of `/`, `/oglas/<live-slug>`, `/autokuce`, `/racun`, `/prijava`) and again with `VISUAL_SHEET=1` → inspect every PNG for overlapping mobile buttons, blurry or broken images and drift → `VISUAL_REDUCED=1` capture and `node scripts/visual-diff.mjs .tmp-visual-baseline <current>` → `node scripts/perf-report.mjs g<N>` → `npm test` → delete `.tmp-visual-check/` → commit the group's files by name.

## Tasks

- [x] 1. Write bug condition exploration test (G0: tooling and exploration, no product behaviour change)
  - **Property 1: Bug Condition** - Faster loading, correct data flow, design compliance and scoped motion
  - **CRITICAL**: This test MUST FAIL on unfixed code. The failure confirms the bugs exist
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: This test encodes the expected behaviour (design `expectedBehavior`). It validates the fix when it passes after G1–G10
  - **GOAL**: Surface counterexamples for every `isBugCondition` category (RouteLoad, SessionEvent, PhotoLoad, DesignRender, MotionEvent, ProcessEvent) and confirm or refute root-cause hypotheses 1–8 in design.md
  - **Scoped PBT Approach**: The load, design and motion bugs are deterministic, so scope those assertions to the concrete routes, viewports, files and overlays named in design.md "Examples". Use the seeded generator only for session scripts (signed-in/guest, guest favourites, heart-tap sequences)
  - G0 tooling (report and test tools only, no product change):
    - `scripts/perf-report.mjs <label>`: per route, raw and gzip first-load JS from `.next/app-build-manifest.json` + `.next/build-manifest.json`, cross-checked against `<script src>` in `out/<route>.html`; HTML bytes; inline `<style>` bytes; RSC payload bytes; every `<link rel="preload" as="image">` with `href`/`imagesrcset`/`imagesizes`; picked image bytes at 390×844 DPR 1/2/3 and 1440×900 DPR 1/2; font preload links; SEO snapshot per HTML file plus `sitemap.xml`, `robots.txt`, `manifest.webmanifest`. Writes `.kiro/specs/site-speed-design-audit-fix/measurements/<label>.json`. `--modules` sums `sourcesContent` per source path for each shared chunk
    - `next.config.ts`: `productionBrowserSourceMaps: true` only when `AUTOPLAC_ANALYZE=1`; normal builds unchanged
    - `scripts/visual-check.mjs`: add `VISUAL_TIMEOUT_MS` (default 90 000), `VISUAL_REDUCED=1`, `VISUAL_THEME=dark`, `VISUAL_DPR`, `VISUAL_NET=1` (per-request URL, type, size, `cache-control`, `/api/*` and Supabase counts on mount), `VISUAL_FLOWS=1` (scripted steps printing `PASS`/`FAIL`, any `FAIL` sets `process.exitCode = 1`) and `VISUAL_OUT`. Keep `/prijava` in the default routes and keep the watchdog and the `await browser.close(); process.exit(...)` exit path
    - `scripts/visual-diff.mjs <baselineDir> <currentDir>` with `sharp` (already a devDependency): changed-pixel ratio and bounding box per PNG, diff PNG above 0.1 %
    - `scripts/design-lint.mjs`: report-only scan for coloured shadows, hex and Tailwind palette literals outside tokens and documented exceptions, curves other than `--ease-ios`/`--ease-spring`, `transition-all`, animated layout properties
    - Test harness: `package.json` script `"test": "node --import tsx --test \"tests/**/*.test.ts\""` and `tests/support/gen.ts` (mulberry32 plus vehicle, search-state and session-script arbitraries, plus a test-side `stableEqual`)
  - Capture F before touching any source file: record `git rev-parse HEAD` as F; `npm run build:site`; `node scripts/perf-report.mjs before`; an `AUTOPLAC_ANALYZE=1` build with `perf-report.mjs --modules before-modules`; restart the preview; run `visual-check.mjs` with `VISUAL_OUT=.tmp-visual-baseline` in default, `VISUAL_REDUCED=1`, `VISUAL_THEME=dark` and `VISUAL_SHEET=1` modes, and `VISUAL_NET=1` at 390 DPR 1/2/3 and 1440 DPR 1/2. Rebuild normally afterwards so the analysis build is never deployed
  - Behaviour-neutral characterization (design G3 step 1, which the design's exploratory plan schedules before any fix): move the current `refresh` / `mergeGuestFavorites` / `toggleSaved` logic from `app/marketplace.tsx` into `app/session-sync.ts` with an injected `api` and state setters. Keep the same call sequence, the same state updates and the same Croatian messages
  - Write `tests/bug-condition.test.ts` asserting `expectedBehavior(X)` for inputs where `isBugCondition(X)` is true:
    - RouteLoad (reads the latest `measurements/*.json`): first-load JS of `/` and `/oglas/<slug>` ≤ 0.8 × 1,264 KB raw; homepage HTML < 637 KB and no unchanged seed id in the RSC payload; inline CSS < 173 KB; homepage image preloads use `imagesrcset` and preloaded bytes at 390 DPR 1 < 717 KB; `public, max-age=31536000, immutable` on `/_next/static/*`, `/fonts/*` and `/cars/_w/*` in the `VISUAL_NET` log; Inter `latin` and `latin-ext` font preload present (1.1–1.7)
    - SessionEvent (counting fake `api`, deferred promises, seeded session scripts): signed-in mount without guest favourites calls `account` once; the account is exposed before inventory resolves; a signed-in heart tap flips synchronously and calls exactly `favorite` + `account` with no `inventory`; unchanged vehicles keep object identity after a mount merge; saved IDs keep identity across a re-render with unchanged favourites (1.8–1.12)
    - PhotoLoad: the static-export loader maps a `/cars/` source to an existing variant no wider than the source; a missing loader module counts as a counterexample (1.4, 1.5)
    - DesignRender: `design-lint.mjs` reports zero in-scope findings for `app/filter-rail.tsx` shadows and the hex literals in `app/account.tsx`, `app/autokuce-directory.tsx`, `app/faq-accordion.tsx`, `app/detail.tsx` (1.13, 1.16)
    - MotionEvent: `app/globals.css` gives `.ap-sheet[open]` and `.ap-menu` 280 ms `var(--ease-ios)`, `.dialog[open]` 200 ms `var(--ease-ios)`, and has `[data-closing]` exit rules (1.14, 1.15); runtime checks run as `VISUAL_FLOWS` steps: sheet still present 50 ms after tapping `Prikaži {n} vozila` and removed after the exit window, one opacity animation on the grid after a discrete filter change, `data-enter` only on cards appended by `Prikaži još vozila`, lazy photos fade, one animation on `#glavni-sadrzaj` after an in-app navigation (1.18–1.21)
    - ProcessEvent: a workflow record and `.kiro/specs/site-speed-design-audit-fix/report.md` exist (1.22, 1.23)
  - Run `npm test` and `VISUAL_FLOWS=1 node scripts/visual-check.mjs` on unfixed code
  - **EXPECTED OUTCOME**: Tests FAIL (this proves the bugs exist)
  - Document counterexamples in `measurements/counterexamples.md`, for example: shared chunk `583-*.js` (608 KB) contains `app/account.tsx`, `app/publish.tsx`, `app/valuation-page.tsx`; homepage RSC payload ~313 KB with seed ids; three 1280 px preloads ≈ 717 KB at 390 px; no `cache-control` on `/_next/static/*`; no font preload; `account` ×2 on mount; heart flips after `favorite` → `account` → `inventory` → `account`; thumb and CTA shadow `rgba(29,78,216,0.28)`; sheet 320 ms; sheet removed instantly. Record whether `.site-mobile-nav` matches any element and whether `@supabase/*` sits in the shared chunk. If a root-cause hypothesis is refuted, re-hypothesize before starting the matching group
  - Mark the task complete when the test is written, run, and the failures are documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 1.17, 1.18, 1.19, 1.20, 1.21, 1.22, 1.23_

- [x] 2. Write preservation property tests (BEFORE implementing the fix)
  - **Property 2: Preservation** - Everything outside the bug condition is unchanged (includes design Property 8: SEO and worker output)
  - **IMPORTANT**: Follow the observation-first methodology. Observe F for inputs where `isBugCondition` is false, record the outputs as fixtures, then assert them
  - Observe on F: `matchVehicles`, `dedupeListings`, `readSearch(writeSearch(s))` and `searchFilterCount` outputs for seeded searches; the SEO snapshot in `measurements/before.json`; worker responses; SSR card ids, order and H1 text in `out/index.html` and the `/rabljena-vozila` HTML; `api()` payloads for `favorites/merge`, `favorite`, `account`, `inventory`; guest `localStorage["autoplac.saved"]` JSON
  - Write property-based and snapshot tests:
    - `tests/preservation-search.test.ts`: for random `Search` states and inventories, results on deep-cloned vehicle copies equal results on the originals and the recorded fixtures; URL keys, drag `replaceState` and click `pushState` semantics unchanged (3.7, 3.8, 3.9)
    - `tests/preservation-worker.test.ts` (fake `ASSETS`, no `DB`): legacy `?oglas=` 301, `/oglasi/*` 301, `/rabljena-vozila/grad/*` 301, legal 301s, noindex 404 for an unknown slug, shell fallback with noindex for `/oglas/*`, `SECURITY_HEADERS` and CSP equal to the recorded baseline (3.8, 3.19)
    - `tests/preservation-seo.test.ts`: the current SEO snapshot equals `before.json` except added preload `<link>` tags; ItemList count equals emitted entries; demo-inventory gate unchanged (3.18)
    - `tests/preservation-badges-photos.test.ts`: deal pill only when `meetsPublicBadge && showPriceBadge === true` with the same thresholds; warm tag only for `registrationUntil` or the `pdv` flag; `CarImage` source order `[backup, src]` with dedupe and the same `recover()` order. If the photo logic is not reachable without a code change, do not refactor `CarImage` in G0; cover it through the visual baseline and a `VISUAL_FLOWS` fallback step instead and note it (3.10, 3.11)
    - `tests/preservation-contracts.test.ts`: guest heart writes the same `localStorage["autoplac.saved"]` JSON; `api()` payloads byte-identical to the fixtures; same `localStorage` keys (3.13, 3.20)
    - `tests/preservation-hydration.test.ts`: SSR card ids, order and H1 `{n} vozila u ponudi` equal the baseline; seed guard `stableEqual(staticCatalogVehicles(), vehicles)` passes (3.2, 3.9)
    - Visual: a `VISUAL_REDUCED=1` capture (light, dark, sheet) after the task 1 extraction diffs at 0 % (≤ 0.01 % anti-aliasing noise, inspected) against `.tmp-visual-baseline/`, which also proves the extraction is behaviour-neutral (3.1, 3.2, 3.3, 3.4, 3.5, 3.6)
  - Run the tests on unfixed code
  - **EXPECTED OUTCOME**: Tests PASS (this confirms the baseline behaviour to preserve)
  - Mark the task complete when the tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21_

- [x] 3. Checkpoint G0 - baseline and tooling
  - Run the full checkpoint gate (ground rules) and `node scripts/perf-report.mjs g0`
  - `visual-diff` against `.tmp-visual-baseline/`: 0 % on every PNG
  - `npm test`: Property 2 passes; Property 1 fails with the documented counterexamples
  - Confirm the diff contains only G0 tooling, `package.json` `"test"`, the env-gated `next.config.ts` line and the `session-sync` extraction, then commit those files by name
  - _Requirements: 2.25, 3.21_

- [ ] 4. G1 - Long-lived cache headers for content-addressed assets

  - [~] 4.1 Add `public/_headers`
    - `/_next/static/*`, `/fonts/*`, `/cars/_w/*` → `Cache-Control: public, max-age=31536000, immutable`
    - Unversioned `/cars/*` originals, `/brands/*`, `/images/*`, `/hero-twilight.webp` → `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`
    - No rule for HTML, `/api/*` or worker-routed paths; `worker/index.mjs` is not changed
    - _Bug_Condition: isBugCondition(X) where X is RouteLoad, X.returningVisitor and NOT immutableCached(asset) (1.6)_
    - _Expected_Behavior: cacheControl(contentAddressed) = 'public, max-age=31536000, immutable' AND cacheControl(html, api) = baseline_
    - _Preservation: security headers, CSP and worker responses unchanged (3.19); HTML and `/api/*` caching unchanged_
    - _Requirements: 1.6, 2.6, 3.19_

  - [~] 4.2 Apply `_headers` in the preview
    - Add a small `path-glob → headers` parser (for example `scripts/headers-rules.mjs`) used by the `ASSETS` shim in `scripts/preview-site.mjs` to add matching headers to file responses from `out/_headers`
    - HTML and `/api/*` responses stay untouched
    - Unit test `tests/headers-rules.test.ts` for rule matching
    - _Bug_Condition: same as 4.1 (1.6)_
    - _Expected_Behavior: the preview reflects production headers so G1 is measurable with `VISUAL_NET=1`_
    - _Preservation: preview routing and status codes unchanged (3.19, 3.21)_
    - _Requirements: 2.6, 3.19, 3.21_

  - [~] 4.3 Checkpoint G1
    - Full checkpoint gate; `perf-report.mjs g1`; `VISUAL_NET=1` shows immutable headers on the three versioned classes and unchanged headers on HTML and `/api/*`
    - `visual-diff`: 0 % (no intended visual difference)
    - `npm test`: Property 2 passes; the cache-header sub-check of Property 1 passes
    - _Requirements: 2.6, 3.19, 3.21_

- [ ] 5. G2 - Self-hosted Inter with a stable URL and preload

  - [~] 5.1 Copy the Inter variable fonts to a versioned folder
    - Copy the 7 `*-wght-normal.woff2` files byte-for-byte from `node_modules/@fontsource-variable/inter/files/` to `public/fonts/inter-<installed version>/` (design assumes `5.3.0`; use the version in the package's `package.json`)
    - _Bug_Condition: NOT fontPreloaded('Inter Variable', [latin, latin-ext]) (1.7)_
    - _Expected_Behavior: fontPreloaded([latin, latin-ext])_
    - _Preservation: identical glyphs and metrics, no visual change (3.3)_
    - _Requirements: 1.7, 2.7_

  - [~] 5.2 Replace the fontsource import and add the preload
    - `app/fonts.css`: the same seven `@font-face` rules as `@fontsource-variable/inter/index.css` (family `'Inter Variable'`, `font-weight: 100 900`, `font-display: swap`, identical `unicode-range`), URLs under `/fonts/inter-<version>/`
    - `app/layout.tsx`: `import "./fonts.css"` instead of `@fontsource-variable/inter`; `<link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous">` for `inter-latin-wght-normal.woff2` and `inter-latin-ext-wght-normal.woff2` (Croatian `č ć đ š ž` live in Latin Extended); no preload for Cyrillic, Greek or Vietnamese
    - Keep the inline theme script and every other `<head>` element unchanged
    - _Bug_Condition: 1.7_
    - _Expected_Behavior: Inter renders without a late swap; both subsets preloaded_
    - _Preservation: light default and opt-in dark applied before paint (3.1); metadata unchanged (3.18)_
    - _Requirements: 1.7, 2.7, 3.1, 3.18_

  - [~] 5.3 Font copy guard test
    - `tests/fonts-copy.test.ts`: every copied file is byte-equal to the installed package file, so a package upgrade without a refreshed copy fails `npm test`
    - _Requirements: 2.7_

  - [~] 5.4 Checkpoint G2
    - Full checkpoint gate; `perf-report.mjs g2` shows both font preloads
    - `visual-diff`: 0 %
    - `npm test`: Property 2 passes; the font sub-check of Property 1 passes
    - _Requirements: 2.7, 3.1, 3.21_

- [ ] 6. G3 - Data loading: one account fetch, account not blocked by inventory, identity-preserving merge, optimistic heart, stable saved IDs, memoised cards

  - [~] 6.1 Split account and inventory loading in `loadSession`
    - In `app/session-sync.ts`: `accountTask` calls `api('account')`, merges guest favourites when present and calls `api('account')` a second time only after a successful `favorites/merge`, then `setAccount`; `inventoryTask` calls `api('inventory')`, then `setRemote(prev => mergeByIdentity(prev, inv))` and `setLoaded(true)`; each task sets its own state when it resolves
    - `refresh()` stays `await Promise.all([accountTask, inventoryTask])` and still rejects if either fails, so `publish`, `signedIn`, `signOut`, `startChat` and `AccountPage refresh` keep their error handling. On mount, if inventory fails but the account succeeded, `/racun` shows the account (intended, recorded in the report)
    - _Bug_Condition: SessionEvent mount/openAccount with count(api('account')) > 1 or accountRenderWaitsFor('inventory') (1.9, 1.10)_
    - _Expected_Behavior: apiCalls(mount, signedIn, noGuest) = [account, inventory] AND accountVisibleBefore(inventoryResolved)_
    - _Preservation: guest favourites merge after login (3.13); same `/api/*` contracts (3.20); same auth landing routes (3.15)_
    - _Requirements: 1.9, 1.10, 2.9, 2.10, 3.13, 3.15, 3.20_

  - [~] 6.2 Add `mergeByIdentity` and `stableEqual` in `app/catalog-merge.ts`
    - Index `prev` by `id`; reuse the `prev` object when `stableEqual` (key-sorted JSON comparison) holds; return `prev` itself when every entry is reused in the same order; content and order equal `next`
    - _Bug_Condition: SessionEvent mount AND replacesUnchangedVehicleObjects() (1.8)_
    - _Expected_Behavior: sameIdentity(vehicle, previous) when content unchanged; listings published after the build still appear_
    - _Preservation: de-duplication, seed-duplicate skipping, pagination by 24 and empty state (3.9); identical matching and sorting (3.7)_
    - _Requirements: 1.8, 2.8, 3.7, 3.9_

  - [~] 6.3 Optimistic heart in `toggleFavorite`
    - Compute `willSave` from current `savedIds`; `setAccount(a => withFavorite(a, id, willSave, price))` immediately; `await api('favorite', { id, saved: willSave, price })`; then `setAccount(await api('account'))`; no `inventory` request
    - On failure revert only that id and call `setNotice(error.message || "Promjena nije spremljena.")` (the existing toast)
    - Guest path unchanged: `localStorage["autoplac.saved"]` and `"Spremljeno do zatvaranja stranice."`
    - _Bug_Condition: SessionEvent heartTap, signedIn, heartUpdatesAfterNetwork() OR fetches('inventory') (1.11)_
    - _Expected_Behavior: heartFlipsSynchronously AND apiCalls(heartTap) = [favorite, account] AND (requestFailed IMPLIES heartReverted AND toast = existing message)_
    - _Preservation: guest saving, `Spremljeno` count and `/spremljeno` (3.13); same payloads (3.20)_
    - _Requirements: 1.11, 2.11, 3.13, 3.20_

  - [~] 6.4 Stable saved IDs in `app/marketplace.tsx`
    - `useStableIds(account ? account.favorites : undefined, saved)` keeps the previous array when the ID sequence is unchanged; `savedCount` moves into `useMemo` on `[allVehicles, savedIds]`
    - _Bug_Condition: SessionEvent rerender with NOT filtersChanged AND NOT favoritesChanged AND savedIdsIdentityChanged() (1.12)_
    - _Expected_Behavior: sameIdentity(savedIds, previous) when favourites unchanged; `matchVehicles` does not re-run_
    - _Preservation: identical results and counts (3.7, 3.13)_
    - _Requirements: 1.12, 2.12, 3.7, 3.13_

  - [~] 6.5 Memoised catalogue cards with stable callbacks
    - `MemoCatalogCard = memo(...)` inside `app/marketplace.tsx` with props `vehicle`, `saved`, `eager`, `enterDelay`, `onOpenId`, `onSaveId`; callbacks from `useCallback(..., [])` over a `latest` ref assigned every render, so no stale `account` or `savedIds`
    - Pass the same stable callbacks to `DealershipDirectoryView` and `Detail`; `CatalogCard` in `app/vehicle-card.tsx` is not changed
    - _Bug_Condition: 1.12 (every card re-renders on an unrelated re-render)_
    - _Expected_Behavior: unchanged cards do not re-render_
    - _Preservation: card markup, first three `eager`, listing open and scroll restore (3.11, 3.12)_
    - _Requirements: 1.12, 2.12, 3.11, 3.12_

  - [~] 6.6 Write property test for identity-preserving merge
    - **Property 4: Bug Condition** - Identity-preserving inventory merge
    - `tests/catalog-merge.test.ts`: for random previous lists P and incoming lists N with random mutations, reorders, deletions and new ids, `mergeByIdentity(P, N)` deep-equals N in content and order, reuses P objects for unchanged entries, returns P when all are reused in order, and `matchVehicles(merged, s)` equals `matchVehicles(N, s)` for random `s`; unit edge cases (empty lists, duplicate ids)
    - _Requirements: 2.8, 2.12, 3.7, 3.9_

  - [~] 6.7 Write property test for session request counts and optimistic heart
    - **Property 5: Bug Condition** - Session request counts and optimistic heart
    - `tests/session-sync.test.ts`: random session scripts (signed-in or guest, with or without guest favourites, heart-tap sequences with random success or failure, random resolution order) assert exactly one `account` on mount without guest favourites (two with them, the second after `favorites/merge`), account exposed before inventory, synchronous heart and count flip, exactly `favorite` + `account` per signed-in tap, final favourite set equal to the server state, failed taps reverted with the existing toast text, concurrent taps on different ids independent, merge failure keeps guest favourites
    - Unit test `useStableIds`: same ids → same array; changed ids → new array
    - _Requirements: 2.9, 2.10, 2.11, 2.12, 3.13, 3.20_

  - [~] 6.8 Checkpoint G3
    - Full checkpoint gate; `perf-report.mjs g3`; `VISUAL_NET=1` request counts on mount for a guest
    - `VISUAL_FLOWS=1` guest save step: heart state in the same frame, `Spremljeno` count, `localStorage["autoplac.saved"]`, card on `/spremljeno`
    - `visual-diff`: 0 %
    - `npm test`: Property 2, Property 4 and Property 5 pass; the SessionEvent sub-checks of Property 1 pass
    - _Requirements: 2.8, 2.9, 2.10, 2.11, 2.12, 3.13, 3.21_

- [ ] 7. G4 - Catalogue delivered once

  - [~] 7.1 Add `diffCatalog` and `rebuildCatalog` to `app/catalog-merge.ts`
    - `diffCatalog(seeds, catalog)`: entries whose `id` has no seed or whose content is not `stableEqual` to that seed, in catalogue order
    - `rebuildCatalog(seeds, diff)`: `Map` of seeds by id, `set` every diff entry (existing keys keep position, new keys append), return the values; reproduces `new Map([...seeds, ...live])` from `getPublicCatalog()`
    - _Bug_Condition: RouteLoad for `/` or `/rabljena-vozila` AND payloadContainsSeedCatalogue (1.2)_
    - _Expected_Behavior: html('/') < 637 KB AND payload('/') contains no unchanged seed AND h1Count(ssr) = h1Count(afterHydration)_
    - _Preservation: same catalogue content and order (3.2, 3.9)_
    - _Requirements: 1.2, 2.2, 3.2, 3.9_

  - [~] 7.2 Pass the diff from the server entries
    - `app/page.tsx` and `app/rabljena-vozila/page.tsx` pass `catalogDiff={diffCatalog(staticCatalogVehicles(), catalog)}` instead of `initialVehicles={catalog}`; JSON-LD keeps using the full `catalog`
    - `/oglas/*`, `/autokuce/*`, `/rabljena-vozila/*` sub-routes and `/grad/*` keep passing `initialVehicles` subsets unchanged
    - _Bug_Condition: 1.2_
    - _Expected_Behavior: seeds delivered once (bundled), diff serialized_
    - _Preservation: ItemList count and every JSON-LD block unchanged (3.18)_
    - _Requirements: 1.2, 2.2, 3.18_

  - [~] 7.3 Accept `catalogDiff` in `Marketplace`
    - Optional `catalogDiff?: Vehicle[]` prop; when present, `remote` initialises to `rebuildCatalog(vehicles, catalogDiff)`, reusing bundled seed objects so the post-mount `mergeByIdentity` keeps identity
    - _Bug_Condition: 1.2, 1.8_
    - _Expected_Behavior: same content and order at hydration, no H1 count jump_
    - _Preservation: H1 `{n} vozila u ponudi`, grid, pagination (3.2, 3.9)_
    - _Requirements: 2.2, 2.8, 3.2, 3.9_

  - [~] 7.4 Write property test for the catalogue diff round trip
    - **Property 3: Bug Condition** - Catalogue diff round-trip
    - In `tests/catalog-merge.test.ts`: for random seed lists S and live lists L (seed overrides, deep-equal duplicates, new ids), `rebuildCatalog(S, diffCatalog(S, mergeCatalog(S, L)))` deep-equals `mergeCatalog(S, L)` in content and order, and `diffCatalog` returns `[]` when L adds nothing new
    - _Requirements: 2.2, 3.2, 3.9_

  - [~] 7.5 Checkpoint G4
    - Full checkpoint gate; `perf-report.mjs g4`: homepage HTML < 637 KB, RSC payload without unchanged seed ids
    - `tests/preservation-hydration.test.ts` and `tests/preservation-seo.test.ts` pass (same SSR card list, H1 and JSON-LD)
    - `visual-diff`: 0 %
    - `npm test`: Property 2 and Property 3 pass; the 1.2 sub-check of Property 1 passes
    - _Requirements: 2.2, 3.2, 3.18, 3.21_

- [ ] 8. G5 - Route-level code splitting

  - [~] 8.1 Confirm the split targets from `measurements/before-modules.json`
    - List which screen modules, data modules (`src/data/car-catalog`, `equipment-catalog`, `make-equipment`) and `@supabase/*` sit in the chunk loaded by `/`; steps 8.5 and 8.6 apply only where this list confirms them
    - _Requirements: 1.1, 2.1, 2.25_

  - [~] 8.2 Create `app/lazy-screens.tsx`
    - `"use client"` `next/dynamic` wrappers with SSR kept on for `AccountPage`, `AuthPage`, `PublishForm`, `ValuationPage`, `TaxCalculator`, `DealershipDirectoryView`, `LegalPage`, `ReportDialog`, `ComparisonModal` (if imported from the shell) and `Detail`; each exposes `preload()` returning the same `import()` promise
    - `loading` fallback: `<main className="shell" aria-busy="true" style={{ minHeight: "60vh" }} />` with no text and no footer jump
    - _Bug_Condition: RouteLoad AND firstLoadJS(route) contains modules not needed by the first screen (1.1)_
    - _Expected_Behavior: firstLoadJS('/') and firstLoadJS('/oglas/<slug>') ≤ 0.8 × 1,264 KB; lazy screens not in first-load JS unless the route renders them_
    - _Preservation: prerendered HTML of every route unchanged (3.18, 3.19)_
    - _Requirements: 1.1, 2.1, 3.18, 3.19_

  - [~] 8.3 Use the wrappers in `app/marketplace.tsx`
    - Import the wrappers instead of the screen modules; move type-only and small data imports (`AccountTabKey`, `LegalPath`, `legalLinks`) to small modules where needed so the shell does not pull the screens back in
    - Route preload in the mount effect and on `path` change: `/racun` → account, `/prijava` / `/registracija` → auth, `/predaj-oglas` → publish + auth
    - _Bug_Condition: 1.1_
    - _Expected_Behavior: the account chunk downloads in parallel with the account request on `/racun`_
    - _Preservation: every `/racun` tab and URL sync (3.16); `Predaj oglas` redirect and publish flow (3.14); auth flows (3.15); `/autokuce*`, `/procjena-cijene`, `/ppmv-kalkulator`, legal pages, cookie dialog (3.17)_
    - _Requirements: 2.1, 3.14, 3.15, 3.16, 3.17_

  - [~] 8.4 Intent preload
    - `src/components/Navbar.tsx` accepts optional `onIntent(href)` and calls it on `pointerenter` / `focus` / `pointerdown` of nav links, `Predaj oglas` and the avatar; the rail's `Više filtera` button and the detail page's `Prijavi` preload their dialogs the same way
    - Navbar markup, styles and focus handling otherwise unchanged
    - _Bug_Condition: 1.1_
    - _Expected_Behavior: lazy chunks start downloading on intent, so opening a screen does not wait on the full chunk round trip_
    - _Preservation: navbar layout and location trigger (3.2, 3.3)_
    - _Requirements: 2.1, 3.2, 3.3_

  - [~] 8.5 Lazy Supabase client (only if 8.1 shows `@supabase/*` in the shared chunk)
    - `app/account-api.ts` loads `supabaseApi` with `await import(...)` inside `api()`; the marketplace auth-code exchange loads `getSupabaseBrowserClient` the same way; callers see no difference because `api()` is already async
    - _Bug_Condition: 1.1_
    - _Expected_Behavior: Supabase code off the first-load path_
    - _Preservation: PKCE `?code=`, implicit `#access_token`, recovery and sign-out land on the same routes (3.15); same `/api/*` contracts (3.20)_
    - _Requirements: 2.1, 3.15, 3.20_

  - [~] 8.6 Further candidates (only if the 20 % target is not met after 8.2–8.5)
    - Move `FilterControls` (the `Više filtera` dialog body with the equipment and model catalogues) behind `next/dynamic` with intent preload on the button; each candidate is a separate measured commit
    - _Requirements: 2.1, 3.7_

  - [~] 8.7 Checkpoint G5
    - Full checkpoint gate; `perf-report.mjs g5` and `--modules g5-modules`: `/` and `/oglas/<slug>` first-load JS ≤ 0.8 × baseline raw, split chunks off the shared entry; record before and after per route
    - `VISUAL_FLOWS=1`: listing round trip with scroll restore within 2 px, guest `Predaj oglas` → `/prijava?next=/predaj-oglas`, `/autokuce` navigation
    - Hydration and SEO preservation tests pass; `visual-diff`: 0 %
    - `npm test`: Property 2 passes; the 1.1 sub-check of Property 1 passes
    - _Requirements: 2.1, 3.12, 3.14, 3.18, 3.21_

- [ ] 9. G6 - Pre-generated responsive photo variants and static-export image loader

  - [~] 9.1 Variant generator `scripts/image-variants.mjs`
    - For every raster under `public/cars/**` (excluding `_w`) and each width W in `[256, 384, 640, 828, 1080, 1280]`, write `/cars/_w/<version>/<W>/<path>.webp`: downscale with `sharp().resize({ width: W, withoutEnlargement: true }).webp({ quality: 90, effort: 5 })` when W < source width, otherwise re-encode the source pixels at quality 90 (copy `.webp` sources byte-for-byte); never upscale and never build a card variant from a `preview` thumbnail
    - `version` = first 10 hex chars of SHA-256 over sorted source paths and bytes, the width list and encoder settings; cache in `node_modules/.cache/autoplac-variants/<version>/`
    - _Bug_Condition: PhotoLoad with source startsWith '/cars/' AND servedWidth = sourceWidth > renderedWidth × dpr (1.5)_
    - _Expected_Behavior: servedWidth = smallest variant ≥ renderedWidth × dpr AND servedWidth ≤ sourceWidth; quality equivalent to `quality={90}`_
    - _Preservation: source files, credits and licence data unchanged (3.11)_
    - _Requirements: 1.5, 2.5, 3.11_

  - [~] 9.2 Integrate into `scripts/build-site.mjs`
    - Compute `version` and run the generator before `next build`, export `NEXT_PUBLIC_IMAGE_VARIANT_VERSION`, copy variants into `out/cars/_w/<version>/` after the build; the existing inline-stylesheet check runs unchanged
    - _Requirements: 2.5, 3.19, 3.21_

  - [~] 9.3 Custom loader `src/lib/image-loader.ts`
    - `/cars/` sources (not already `/cars/_w/`) map to `/cars/_w/<VERSION>/<pick(width)>/<path>` with `.jpg`/`.jpeg`/`.png` → `.webp`; `pick` returns the smallest configured width ≥ `width`, capped at 1280; every other source is returned unchanged
    - _Bug_Condition: 1.4, 1.5_
    - _Expected_Behavior: every URL the loader returns exists in the build output_
    - _Preservation: non-`/cars/` sources keep today's `src` (3.11)_
    - _Requirements: 2.4, 2.5, 3.11_

  - [~] 9.4 Static-export branch of `next.config.ts`
    - `images: { loader: "custom", loaderFile: "./src/lib/image-loader.ts", deviceSizes: [384, 640, 828, 1080, 1280], imageSizes: [256], qualities: [75, 90] }` only when exporting; server mode keeps `remotePatterns` and the default optimizer
    - _Requirements: 2.4, 2.5, 3.19_

  - [~] 9.5 `CarImage` optimizable only for `/cars/` under static export
    - In `src/components/CarImage.tsx`, under static export only `/cars/` sources are optimizable; `/uploads/imported/*`, Supabase and Wikimedia URLs stay `unoptimized`; server mode keeps the current regex
    - `sizes` defaults stay exactly as DESIGN.md §4.6; `priority={eager}` now emits `imagesrcset` / `imagesizes` preloads; `onError` → `recover()` unchanged (variant → `photo.src` → placeholder)
    - _Bug_Condition: RouteLoad `/` with preloadedImageWidth = sourceWidth > neededWidth (1.4); 1.5_
    - _Expected_Behavior: preload('/') uses imagesrcset AND bytes(preload, 390, dpr1) < 717 KB_
    - _Preservation: 16/10 frame, first three priority, rest lazy + async, fallback order, credits (3.11)_
    - _Requirements: 1.4, 1.5, 2.4, 2.5, 3.11_

  - [~] 9.6 Extend `scripts/verify-vehicle-coverage.mjs`
    - Assert every `backup` path in `app/photos.json` and every seeded photo has all six variants under `out/cars/_w/<version>/` and no variant is wider than its source; run against the generator cache when `out/` is missing
    - _Requirements: 2.5, 3.11, 3.21_

  - [~] 9.7 Write property test for responsive variants
    - **Property 6: Bug Condition** - Responsive variants never upscale
    - `tests/image-variants.test.ts`: for random source widths (256–2048) and requested widths, variant width = `min(W, w0)`, the loader URL exists in the generated set, never upscaled; non-`/cars/` passthrough; `.jpg` → `.webp`; version hash changes when any source byte changes
    - _Requirements: 2.4, 2.5, 3.11_

  - [~] 9.8 Checkpoint G6
    - Full checkpoint gate; `perf-report.mjs g6` and `VISUAL_NET=1` at 390 DPR 1/2/3 and 1440 DPR 1/2: record preloaded image bytes per case (expected 640 w at 390 DPR 1, 828 w at DPR 2, 1280 w at DPR 3 because of the locked §4.6 `sizes`; do not change `sizes`)
    - Fallback check: temporarily rename one variant in `out/` (never in `public/`), confirm with a `VISUAL_FLOWS` step that the card falls back to `photo.src`, then restore the file
    - Inspect screenshots for blurry photos; `visual-diff`: only photo-frame resampling differences
    - `npm test`: Property 2 and Property 6 pass; the 1.4 and 1.5 sub-checks of Property 1 pass
    - _Requirements: 2.4, 2.5, 3.11, 3.21_

- [ ] 10. G7 - Design-system fixes: neutral shadows, `--ease-ios` timings, exit motion, `--ap-*` tokens

  - [~] 10.1 Neutral shadows in `app/filter-rail.tsx`
    - Slider thumb dot `shadow-[0_2px_8px_rgba(29,78,216,0.28)]` → `shadow-[0_2px_8px_rgba(0,0,0,0.12)]` and `bg-white` → `bg-(--ap-card)`; sheet CTA `shadow-[0_6px_16px_rgba(29,78,216,0.28)]` → `shadow-[0_1px_3px_rgba(16,24,40,0.04)]`
    - _Bug_Condition: DesignRender with hasColouredShadow(element) (1.13)_
    - _Expected_Behavior: noColouredShadow; DESIGN.md elevation set only_
    - _Preservation: slider pointer behaviour, 44×44 hit area, cobalt handle border (3.3, 3.7)_
    - _Requirements: 1.13, 2.13, 3.3, 3.7_

  - [~] 10.2 Overlay timings in `app/globals.css`
    - `.ap-sheet[open]` 320 ms → 280 ms `var(--ease-ios)`; `.ap-menu` 260 ms → 280 ms; `.dialog[open]` → 200 ms `var(--ease-ios)` with opacity 0→1 and `translateY(7px)` → 0; `.dialog.filter-drawer[open]` → 280 ms
    - Remove the dead `.site-mobile-nav:not([hidden])` 160 ms rule and its `site-drawer-in` keyframes only if task 1 confirmed they match no element
    - _Bug_Condition: MotionEvent openOverlay with easing ≠ --ease-ios OR duration ≠ spec (1.14)_
    - _Expected_Behavior: easing = --ease-ios, 280 ms sheets/drawers, 200 ms dialogs/menus, transform and opacity only_
    - _Preservation: reduced-motion rule disables all motion (3.6)_
    - _Requirements: 1.14, 2.14, 2.22, 3.6_

  - [~] 10.3 `useExitMotion` hook in `app/use-exit-motion.ts`
    - `useExitMotion(ref, onClose, ms)` returns `requestClose()`: sets `data-closing` and `pointer-events: none`, waits for `animationend` on that element or `ms + 80` timeout, then calls `onClose()` once; immediate with `prefers-reduced-motion: reduce`; repeated calls ignored
    - Unit test `tests/use-exit-motion.test.ts` for once-only, timeout, reduced-motion and repeat behaviour
    - _Bug_Condition: MotionEvent closeOverlay AND removedWithoutExitMotion (1.15)_
    - _Expected_Behavior: exitPlayedBeforeRemoval; reducedMotion IMPLIES finalStateImmediately_
    - _Preservation: close never waits on an `animationend` that does not fire (3.6)_
    - _Requirements: 1.15, 2.15, 2.22_

  - [~] 10.4 Exit motion for `FilterSheet`
    - X button, CTA, Escape (`onCancel`) and backdrop click call `requestClose()`; `onAdvanced` (switch to `Više filtera`) stays an instant parent-driven close
    - CSS `.ap-sheet[data-closing]` uses `ap-sheet-out` 280 ms `var(--ease-ios)` `forwards` plus a backdrop fade-out
    - _Bug_Condition: 1.15_
    - _Expected_Behavior: matching exit before unmount; focus returns to `Filteri`_
    - _Preservation: full-height sheet, sub-bar, one column, no overflow at 390 px (3.4)_
    - _Requirements: 1.15, 2.15, 3.4_

  - [~] 10.5 Exit motion for `Dialog` in `app/ui.tsx`
    - X button, Escape and backdrop click call `requestClose()`; parent-driven unmounts (for example after a successful publish) stay instant and are listed in the report
    - CSS `.dialog[data-closing]` 200 ms (280 ms for `.filter-drawer`); `dialog.close()` still runs in the unmount cleanup so native focus return is unchanged
    - _Bug_Condition: 1.15_
    - _Expected_Behavior: exitPlayedBeforeRemoval for user-initiated closes_
    - _Preservation: dialog content and actions (3.12, 3.14, 3.17)_
    - _Requirements: 1.15, 2.15, 3.12, 3.17_

  - [~] 10.6 Exit motion for the Navbar drawer
    - A `closing` state keeps the `<nav id="site-mobile-nav">` visible with `data-closing` for 280 ms after `open` becomes false, then sets `hidden`; reduced motion hides it immediately; current focus handling kept
    - _Bug_Condition: 1.15_
    - _Expected_Behavior: 280 ms `--ease-ios` exit, transform and opacity only_
    - _Preservation: drawer links and navbar layout (3.2, 3.3)_
    - _Requirements: 1.15, 2.15, 3.3_

  - [~] 10.7 Replace hex literals with `--ap-*` tokens
    - `app/account.tsx` messaging view, `app/autokuce-directory.tsx`, `app/faq-accordion.tsx`, `app/detail.tsx` mark wrappers: `#2563EB` text/hover/border → `--ap-focus`; `bg-[#2563EB]` and `/15` `/10` → `bg-(--ap-focus)` variants; own-message `text-white` → `text-(--ap-on-accent)`; `border-[#2563EB] bg-blue-500/10` → `border-(--ap-focus) bg-(--ap-focus)/10` (only non-identical light change, recorded); `bg-white text-[#111318]` → `bg-(--ap-card) text-(--ap-ink)`
    - Keep the documented exceptions unchanged: obsidian auth panel `bg-[#111318]` (DESIGN.md §4c), navbar `A` mark (`bg-[#111318] dark:bg-white`, SKILL.md), Google sign-in colours in `GoogleIcon`
    - _Bug_Condition: DesignRender with element in tokenScope AND usesHexLiteralInsteadOfToken (1.16)_
    - _Expected_Behavior: usesTokens; light identical; readable in opt-in dark_
    - _Preservation: split-screen auth (3.5); account tabs and messaging (3.16)_
    - _Requirements: 1.16, 2.16, 3.3, 3.5, 3.16_

  - [~] 10.8 Checkpoint G7
    - Full checkpoint gate plus a `VISUAL_THEME=dark` capture (inspect the four token-scope components for readability); `perf-report.mjs g7`; `design-lint.mjs` shows no remaining in-scope findings
    - `VISUAL_FLOWS=1`: sheet, Navbar drawer and `Podijeli` dialog closed via X, CTA, Escape and backdrop are still present during the exit window and removed after it; focus returns to the opener; with `VISUAL_REDUCED=1` removal is immediate
    - `visual-diff`: only the thumb and CTA shadows and the `bg-blue-500/10` tint differ
    - `npm test`: Property 2 passes; the 1.13–1.16 sub-checks of Property 1 pass
    - _Requirements: 2.13, 2.14, 2.15, 2.16, 2.22, 3.4, 3.21_

- [ ] 11. G8 - New motion: grid fade, new-card entrance, photo fade-in, screen fade

  - [~] 11.1 Motion helpers in `app/motion.ts`
    - `prefersReducedMotion()` (`matchMedia`) and a small WAAPI fade helper using `cubic-bezier(0.22, 1, 0.36, 1)`; no dependency
    - _Requirements: 2.22, 2.23_

  - [~] 11.2 Grid cross-fade
    - `update(next, replace)` sets `animateResults.current = !replace`; a `useLayoutEffect` on the visible result id list runs `grid.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" })` when the flag is set and reduced motion is off; drags and typing never pulse
    - _Bug_Condition: MotionEvent resultChange AND noTransition (1.18)_
    - _Expected_Behavior: opacity only, ≤ 200 ms `--ease-ios`, results not delayed, no layout shift_
    - _Preservation: same results, URL writes, 120 ms debounce (3.7)_
    - _Requirements: 1.18, 2.18, 2.22, 2.23, 3.7_

  - [~] 11.3 New-card entrance
    - `useNewIds(visibleIds)` seeded from the first client render, so SSR and hydration cards are never new; new cards get `data-enter` and `--ap-enter-delay: min(k, 5) * 40ms`
    - CSS inside `@media (prefers-reduced-motion: no-preference)`: `.ap-card[data-enter] { animation: ap-card-in 280ms var(--ease-ios) var(--ap-enter-delay, 0ms) backwards }`, `@keyframes ap-card-in { from { opacity: 0; transform: translateY(8px) } }`
    - _Bug_Condition: MotionEvent appendCards AND noTransition (1.19)_
    - _Expected_Behavior: only inserted cards animate, ≤ 8 px, 280 ms, ≤ 40 ms stagger capped at 6; initial cards never start hidden_
    - _Preservation: `:active` scale, hover shadow lift and photo zoom keep working (3.6); pagination by 24 (3.9)_
    - _Requirements: 1.19, 2.19, 2.22, 2.23, 3.6, 3.9_

  - [~] 11.4 Photo fade-in in `CarImage`
    - For non-`eager`, non-`layer` images, set `pending` in a mount effect only when the `<img>` is not `complete`; `data-pending` sets `opacity: 0` and `onLoad` clears it; `.vehicle-photo img` and `.ap-card .vehicle-photo img` transition `180ms ease-out` → `240ms var(--ease-ios)`; shimmer placeholder stays
    - _Bug_Condition: MotionEvent photoLoaded AND noTransition (1.20)_
    - _Expected_Behavior: 200–300 ms opacity fade; the three priority photos render at full opacity immediately_
    - _Preservation: fallback order, priority/lazy split, 16/10 frame (3.11)_
    - _Requirements: 1.20, 2.20, 2.22, 2.23, 3.11_

  - [~] 11.5 In-app screen fade
    - `useLayoutEffect` on `[path, detailId]`, skipped on first mount, animates `#glavni-sadrzaj` with `[{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }]`, 200 ms `--ease-ios`; navbar, footer, `scrollToTop` and scroll restoration untouched
    - _Bug_Condition: MotionEvent screenChange AND noTransition (1.21)_
    - _Expected_Behavior: opacity + ≤ 6 px translateY, 200 ms_
    - _Preservation: scroll restore on back (3.12)_
    - _Requirements: 1.21, 2.21, 2.22, 2.23, 3.12_

  - [~] 11.6 Write property test for reduced motion and transform/opacity only
    - **Property 7: Bug Condition** - Reduced motion and transform/opacity only
    - `tests/motion.test.ts`: random motion events with reduced motion on → no `animate()` call and immediate final state (including overlay removal); off → only `opacity`/`transform` keyframes, `--ease-ios` easing, durations within 2.14–2.21; ids from the first render never get `data-enter`; static scan of new CSS rules for animated layout properties
    - _Requirements: 2.14, 2.15, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 3.6_

  - [~] 11.7 Checkpoint G8
    - Full checkpoint gate; `perf-report.mjs g8` compared with `g7.json`: no new chunk and first-load JS growth limited to the motion helper code (record the exact byte delta); first paint markup unchanged
    - `VISUAL_FLOWS=1` motion steps: one grid opacity animation after a discrete change; `data-enter` only on appended cards, not on the first 24; lazy photos reach opacity 1; one animation on `#glavni-sadrzaj` after a nav click to `/autokuce`; with `VISUAL_REDUCED=1`, `getAnimations()` is empty everywhere
    - `visual-diff` (reduced motion): no difference beyond those accepted in G6 and G7
    - Copy this group's reduced-motion light, dark and sheet screenshots to `.tmp-visual-g8/` for G9
    - `npm test`: Property 2 and Property 7 pass; the 1.18–1.21 sub-checks of Property 1 pass
    - _Requirements: 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 3.6, 3.21_

- [ ] 12. G9 - Inline CSS pruning of provably unused rules

  - [~] 12.1 Report tool `scripts/css-usage.mjs`
    - Parse `app/globals.css` into top-level rules (including inside `@media`), extract class and id tokens, search `app/**`, `src/**` and `out/**/*.html` for each token as a substring; a rule is a candidate only if none of its tokens appear anywhere
    - Always keep: rules with `--nav-height`, `.hero-search` or `.dark` (the `scripts/build-site.mjs` inline-stylesheet check), `:root` / `html.dark` token blocks, element selectors, `@font-face`, referenced `@keyframes`, `prefers-reduced-motion: reduce` blocks
    - _Requirements: 1.3, 2.3_

  - [~] 12.2 Remove candidates in batches of related blocks
    - After each batch run the checkpoint gate and `visual-diff` against `.tmp-visual-g8/` in light, dark and reduced-motion modes; required 0 % (≤ 0.01 % anti-aliasing noise, inspected); a non-zero diff means undoing that batch's own edit
    - _Bug_Condition: RouteLoad AND inlineCssContainsUnusedRules(route) (1.3)_
    - _Expected_Behavior: inlineCss(route) < 173 KB AND the build-site inline-stylesheet check passes_
    - _Preservation: nothing visible changes in any mode (3.1, 3.2, 3.3, 3.4, 3.5, 3.6)_
    - _Requirements: 1.3, 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [~] 12.3 Checkpoint G9
    - Full checkpoint gate; `perf-report.mjs g9`: inline `<style>` bytes per route below 173 KB, achieved number recorded
    - `visual-diff` against `.tmp-visual-g8/`: 0 %; against `.tmp-visual-baseline/`: only differences accepted in G6 and G7
    - `npm test`: Property 2 passes; the 1.3 sub-check of Property 1 passes
    - _Requirements: 2.3, 3.21_

- [ ] 13. G10 - Screen audit, scripted workflow check, final verification

  - [~] 13.1 Screen-by-screen audit
    - Every screen in DESIGN.md §4, §4b and §4c at 1440×900 and 390×844, light and `VISUAL_THEME=dark`, checked against the §7 checklist (tokens, geometry, `tabular-nums`, `.ap-press`, 44 px targets, no nested bordered boxes, no clipped labels) with `design-lint.mjs` output as a pointer list
    - Fix each finding inside the design system as a small separate commit with the gate, or list it for the report with the reason it was left
    - _Bug_Condition: DesignRender AND violatesDesignMd(element, mode) (1.17)_
    - _Expected_Behavior: compliesWithDesignMd(mode) or documented exception_
    - _Preservation: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
    - _Requirements: 1.17, 2.17, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [~] 13.2 Scripted workflow check
    - `VISUAL_FLOWS=1 VISUAL_TIMEOUT_MS=240000 node scripts/visual-check.mjs` against the rebuilt preview on port 4323: browse; every rail control (quick search, body pill, price drag and OD/DO, km slider, brand checkbox, CVH switch, deals switch, sort, navbar location, one `Više filtera` field) with URL key, H1/card consistency, `replaceState` for drags and `pushState` for clicks, back and forward; listing round trip with scroll restore; guest save; location trigger; guest `Predaj oglas` → `/prijava?next=/predaj-oglas`; theme toggle with reload (`html.dark` before first paint, `localStorage["autoplac.theme"]`); mobile filter sheet, drawer and dialog open/close
    - Signed-in steps (sign in, every `/racun` tab via `?tab=`, `?razgovor=`, seller analytics counters only, heart request count `favorite` + `account`, save a draft without publishing) only with `VISUAL_TEST_EMAIL` / `VISUAL_TEST_PASSWORD`; otherwise record "not run" and point to the `session-sync` tests. Never create accounts, publish or boost against the live project
    - Fix each defect found within this spec's scope, or record it for the report
    - Write the workflow record to `measurements/workflows.json`
    - _Bug_Condition: ProcessEvent verifyWorkflows AND NOT workflowRecordExists (1.22)_
    - _Expected_Behavior: workflowRecordExists_
    - _Preservation: 3.7, 3.8, 3.12, 3.13, 3.14, 3.15, 3.16_
    - _Requirements: 1.22, 2.24, 3.7, 3.8, 3.12, 3.13, 3.14, 3.15, 3.16_

  - [~] 13.3 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Faster loading, correct data flow, design compliance and scoped motion
    - **IMPORTANT**: Re-run the SAME test from task 1 (`tests/bug-condition.test.ts` and its `VISUAL_FLOWS` steps) after `perf-report.mjs after` and a fresh `VISUAL_NET=1` run; do NOT write a new test
    - **EXPECTED OUTCOME**: Every sub-check PASSES except the ProcessEvent report check, which passes after task 14 writes `report.md`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 2.21, 2.22, 2.23, 2.24_

  - [~] 13.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Everything outside the bug condition is unchanged (includes Property 8: SEO and worker output)
    - **IMPORTANT**: Re-run the SAME tests from task 2; do NOT write new tests
    - Also re-run Properties 3–7 and the final `visual-diff` against `.tmp-visual-baseline/` with every remaining difference named
    - **EXPECTED OUTCOME**: Tests PASS (no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 3.18, 3.19, 3.20, 3.21_

  - [~] 13.5 Checkpoint G10
    - Full checkpoint gate; `perf-report.mjs after`; `design-lint.mjs` output saved for the report
    - _Requirements: 2.17, 2.24, 3.21_

- [~] 14. Checkpoint - Write `report.md` and ensure all tests pass
  - Write `.kiro/specs/site-speed-design-audit-fix/report.md` from `measurements/` (`before.json`, `before-modules.json`, `g0.json` … `g9.json`, `after.json`, `counterexamples.md`, `workflows.json`):
    - Findings: every 1.x clause plus each new finding from G0 and G10
    - Changes by group with files and commit IDs
    - Before/after table: first-load JS per route (raw and gzip), homepage HTML, inline CSS, RSC payload, preloaded image bytes at 390 DPR 1/2/3 and 1440 DPR 1/2, requests on mount (guest and signed-in), requests per heart tap, cache headers per asset class
    - Gate results per group and the pixel-diff summary with every intended difference named
    - Workflow results, with signed-in steps marked "not run" when no test credentials were supplied
    - Deliberately unchanged items with reasons: DPR 3 still picks the 1280 px variant under the locked DESIGN.md §4.6 `sizes`; parent-closed dialogs and the `onAdvanced` sheet switch stay instant; documented hex exceptions (Google sign-in colours in `GoogleIcon`, obsidian auth panel `#111318`, navbar `A` mark); the `bg-blue-500/10` → `--ap-focus` tint shift; `/racun` showing the account when inventory fails; any audit finding left in 13.1
  - Re-run `npm test` so the ProcessEvent check of Property 1 passes, then the full checkpoint gate once more and record its result in the report
  - Delete `.tmp-visual-check/`, `.tmp-visual-baseline/` and `.tmp-visual-g8/`; commit `report.md` and `measurements/` by name
  - Ensure all tests pass; ask the user if questions arise
  - _Requirements: 1.23, 2.25, 3.21_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["4.3"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3"] },
    { "id": 9, "tasks": ["5.4"] },
    { "id": 10, "tasks": ["6.1"] },
    { "id": 11, "tasks": ["6.2"] },
    { "id": 12, "tasks": ["6.3"] },
    { "id": 13, "tasks": ["6.4"] },
    { "id": 14, "tasks": ["6.5"] },
    { "id": 15, "tasks": ["6.6"] },
    { "id": 16, "tasks": ["6.7"] },
    { "id": 17, "tasks": ["6.8"] },
    { "id": 18, "tasks": ["7.1"] },
    { "id": 19, "tasks": ["7.2"] },
    { "id": 20, "tasks": ["7.3"] },
    { "id": 21, "tasks": ["7.4"] },
    { "id": 22, "tasks": ["7.5"] },
    { "id": 23, "tasks": ["8.1"] },
    { "id": 24, "tasks": ["8.2"] },
    { "id": 25, "tasks": ["8.3"] },
    { "id": 26, "tasks": ["8.4"] },
    { "id": 27, "tasks": ["8.5"] },
    { "id": 28, "tasks": ["8.6"] },
    { "id": 29, "tasks": ["8.7"] },
    { "id": 30, "tasks": ["9.1"] },
    { "id": 31, "tasks": ["9.2"] },
    { "id": 32, "tasks": ["9.3"] },
    { "id": 33, "tasks": ["9.4"] },
    { "id": 34, "tasks": ["9.5"] },
    { "id": 35, "tasks": ["9.6"] },
    { "id": 36, "tasks": ["9.7"] },
    { "id": 37, "tasks": ["9.8"] },
    { "id": 38, "tasks": ["10.1"] },
    { "id": 39, "tasks": ["10.2"] },
    { "id": 40, "tasks": ["10.3"] },
    { "id": 41, "tasks": ["10.4"] },
    { "id": 42, "tasks": ["10.5"] },
    { "id": 43, "tasks": ["10.6"] },
    { "id": 44, "tasks": ["10.7"] },
    { "id": 45, "tasks": ["10.8"] },
    { "id": 46, "tasks": ["11.1"] },
    { "id": 47, "tasks": ["11.2"] },
    { "id": 48, "tasks": ["11.3"] },
    { "id": 49, "tasks": ["11.4"] },
    { "id": 50, "tasks": ["11.5"] },
    { "id": 51, "tasks": ["11.6"] },
    { "id": 52, "tasks": ["11.7"] },
    { "id": 53, "tasks": ["12.1"] },
    { "id": 54, "tasks": ["12.2"] },
    { "id": 55, "tasks": ["12.3"] },
    { "id": 56, "tasks": ["13.1"] },
    { "id": 57, "tasks": ["13.2"] },
    { "id": 58, "tasks": ["13.3"] },
    { "id": 59, "tasks": ["13.4"] },
    { "id": 60, "tasks": ["13.5"] },
    { "id": 61, "tasks": ["14"] }
  ]
}
```

- Strict sequence, one task per wave: each group starts only after the previous group's checkpoint passes, and the sub-tasks of a group share files (mainly `app/marketplace.tsx`, `app/globals.css`), so none run in parallel.
- G4 (task 7) depends on `mergeByIdentity` from G3 (task 6.2).
- G9 (task 12) depends on the `.tmp-visual-g8/` reference captured in G8 (task 11.7) and runs after G7 and G8 because they change CSS.
- Task 13.3 depends on `perf-report.mjs after` and a fresh `VISUAL_NET=1` run; its ProcessEvent sub-check completes in task 14.
