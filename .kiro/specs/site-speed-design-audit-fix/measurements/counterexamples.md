# Task 1 — Bug condition exploration on the unfixed code F

## F (the unfixed code)

- `git rev-parse HEAD` = `7d4b046bed80b35a9599928d9a0be83f8dee1cf5` (`v1.1.0-rc6`, `main`).
- F is HEAD **plus the uncommitted working tree** that existed when the task started
  (46 modified tracked files, including `app/globals.css`, `app/marketplace.tsx`,
  `next.config.ts`, and untracked `app/error.tsx`, `app/global-error.tsx`,
  `src/data/client-labels.tsx`, two Supabase migrations). Those user changes were left untouched.
- Baseline build: `npm run build:site` at 01:48 on 30 Nov 2026 → `measurements/before.json`.
- Bundle analysis: `AUTOPLAC_ANALYZE=1` build → `measurements/before-modules.json`, then a normal
  rebuild (no source maps in `out/`; checked) → `measurements/g0.json`.
- Screenshots of F: `.tmp-visual-baseline/` (default, `-reduced`, `-dark`, `-dark-reduced`, `sheet-mobile*`).
- Network: `measurements/network-before.json` (390 DPR 1/2/3, 1440 DPR 1/2).
  The env vars of an earlier run leaked into these captures, so they ran in dark + reduced-motion
  mode. Request lists, sizes and headers do not depend on theme or motion.
- Flows on F: `measurements/flows-before.json` (default motion) and `flows-before-reduced.json`.
- Tests on F: `npm test` → 20 tests, **0 pass, 20 fail** (all expected).

## Baseline numbers (before.json)

| Route | First-load JS raw (manifest, incl. polyfills) | gzip | HTML | Inline CSS | RSC payload | Image preloads @390 DPR 1 |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | 1,380.4 KB | 405.0 KB | 637.4 KB | 172.7 KB | 313.1 KB | 3 × href, 716.7 KB |
| `/oglas/<slug>` | 1,380.4 KB | 405.0 KB | 419.9 KB | 172.7 KB | 188.7 KB | 1, 161.3 KB |
| `/racun` | 1,380.4 KB | 405.0 KB | 372.3 KB | 172.7 KB | 181.0 KB | 0 |
| `/prijava` | 1,380.4 KB | 405.0 KB | 378.2 KB | 172.7 KB | 181.0 KB | 0 |
| `/autokuce` | 1,380.4 KB | 405.0 KB | 392.3 KB | 172.7 KB | 183.0 KB | 0 |
| `/rabljena-vozila` | 1,380.4 KB | 405.0 KB | 635.9 KB | 172.7 KB | 312.4 KB | 3, 716.7 KB |
| `/rabljena-vozila/<slug>`, `/grad/<slug>` | 1,388.1 KB | 408.2 KB | ~409 KB | 172.7 KB | ~185 KB | 0–1 |

- The JS a modern browser actually loads on `/` (HTML `<script src>` minus `nomodule` polyfills,
  plus the `error` / `global-error` / `not-found` chunks) is 1,283.5 KB raw / 372.4 KB gzip.
  bugfix.md quotes 1,264 KB; the working tree has grown since. The test threshold stays
  0.8 × 1,264 KB = 1,011 KB as specified, measured from the manifest (incl. polyfills).
- Preloaded image bytes are 716.7 KB at every viewport and DPR (390 DPR 1/2/3, 1440 DPR 1/2),
  because the preloads have no `imagesrcset`.
- Images actually downloaded on load: 1,323 KB (home, 390 px), 3,958 KB (home, 1440 px),
  788 KB (detail, 390 px).
- Requests on guest mount: 0 `/api/*` and 2 Supabase requests (Supabase is configured in
  `.env.local`, so `api()` goes to `supabaseApi`). Signed-in counts are covered by the
  `session-sync` tests (no test credentials were supplied).
- Font files: 2 requests (latin + latin-ext, 133 KB) from `/_next/static/media/`, no preload.

## Counterexamples per Property 1 sub-check (all FAIL on F, as expected)

| Clause | Check | Counterexample on F |
| --- | --- | --- |
| 1.1 | `/` and `/oglas/<slug>` JS ≤ 1,011 KB | 1,381 KB on both. `583-*.js` (608 KB) holds `app/account.tsx` (85 K chars), `src/data/car-catalog.ts` (80 K), `src/lib/price-engine.ts` (73 K), `app/publish.tsx` (51 K), `src/data/mock-vehicles.ts` (51 K), `app/valuation-page.tsx` (29 K), `app/detail.tsx` (27 K), `app/local-demo.ts` (26 K), `src/lib/supabase/account-bridge.ts` (26 K), `src/data/equipment-catalog.ts` (23 K), `app/autokuce-directory.tsx` (20 K), `app/legal.tsx` (16 K), `app/buyer-tools.tsx` (10 K), `app/seller-analytics.tsx` (9 K) |
| 1.2 | HTML < 637 KB, no seed id in RSC | 637.4 KB (g0: 639.3 KB); 38 of 38 seed ids serialized in the homepage payload |
| 1.3 | inline CSS < baseline on every route | 172.7 KB (176,861 B) on every route; g0 177,780 B |
| 1.4 | preloads use `imagesrcset`, < 717 KB @390 | `/cars/commons/bmw-g20-1.webp`, `mercedes-c-class-1.webp`, `audi-a4-1.webp` as plain `href`, 716.7 KB |
| 1.5 | loader maps `/cars/` to a variant ≤ source | `src/lib/image-loader.ts` does not exist; `images.unoptimized` |
| 1.6 | immutable on `/_next/static/*`, `/fonts/*`, `/cars/_w/*` | `cache-control` absent on `/_next/static/*`, fonts and `/cars/*`; no `/fonts/` or `/cars/_w/` URLs exist. HTML has none, `/api/*` is `no-store` |
| 1.7 | Inter latin + latin-ext preload | no `<link rel="preload" as="font">` on any route |
| 1.8 | unchanged vehicles keep identity | seed 9400: 7 of 7 unchanged vehicles got new objects (`setRemote(inventory)`) |
| 1.9 | one `account` on mount without guest favourites | seed 9101: `["account","inventory","account"]` |
| 1.10 | account exposed before inventory | seed 9200: account state `undefined` while inventory is pending |
| 1.11 | synchronous heart, `favorite` + `account` only | seed 9300: no flip until `["favorite","account","inventory","account"]` resolved |
| 1.12 | stable saved IDs | no `nextSavedIds` helper; `account ? account.favorites.map(item => item.id) : saved` builds a new array every render |
| 1.13 / 1.16 | no in-scope colour literals | 27 in-scope findings (list below) |
| 1.14 | 280 / 280 / 200 ms `var(--ease-ios)` | `.ap-sheet[open]` 320 ms; `.ap-menu:not([hidden])` 260 ms; `.dialog[open]` `170ms cubic-bezier(.2,.7,.25,1)` |
| 1.15 | `[data-closing]` rules; sheet present 50 ms after close | no `[data-closing]` rules; sheet gone at 50 ms after CTA, Escape and X; drawer hidden at 50 ms |
| 1.18 | one grid opacity animation | `karoserija=limuzina` click: 0 animations |
| 1.19 | `data-enter` only on appended cards | 24 → 39 cards, 0 with `data-enter`, 0 animating |
| 1.20 | lazy photo fade 200–300 ms `--ease-ios` | no `data-pending`; opacity transition `0.18s ease-out` |
| 1.21 | one animation on `#glavni-sadrzaj` | nav click to `/autokuce`: 0 animations |
| 1.22 | workflow record | `measurements/workflows.json` missing |
| 1.23 | report | `report.md` missing |

In-scope design-lint findings (`measurements/design-lint-before.json`):
`app/filter-rail.tsx:147` and `:486` coloured shadow `rgba(29,78,216,0.28)`;
`app/account.tsx:1248 (×2), 1271, 1287, 1359, 1385, 1517, 1556` `#2563EB`, `:1359` `text-white`,
`:1366` `text-blue-100`, `:1490` `bg-emerald-500/15 text-emerald-700 dark:text-emerald-400`,
`:1556` `bg-blue-500/10`; `app/autokuce-directory.tsx:134, 173, 177` `#2563EB`, `:148` `bg-slate-900`,
`:157` `text-white`; `app/detail.tsx:312, 351` `bg-white text-[#111318]`; `app/faq-accordion.tsx:13, 25` `#2563EB`.

Reduced-motion edge case (design test case 10): with `VISUAL_REDUCED=1` every flow step passes
on F (sheet and drawer removed immediately, no animations). This must stay true after the fix.

## Root-cause hypotheses (design.md)

1. **No route-level code splitting: confirmed.** In addition, `@supabase/*` is in the first-load set:
   chunk `48-*.js` (194 KB: auth-js, storage-js, postgrest-js, realtime-js, phoenix, supabase-js, ssr)
   and `44530001-*.js` (66 KB, auth-js), 260 KB together, so task 8.5 applies. `qrcode` (A4 sheet)
   sits in `634-*.js` (52 KB) with `next/image`. `src/data/car-catalog`, `equipment-catalog` and
   `make-equipment` are in the shared chunk (task 8.6 candidates).
2. **Catalogue serialized and bundled: confirmed, but the size estimate is refuted.** The seeds are in
   the payload (38/38), but the ~313 KB homepage RSC payload is mostly not catalogue data.
   `experimental.inlineCss` puts the whole stylesheet into the HTML twice: once as `<style>` and once
   inside a `self.__next_f.push` flight chunk. Routes without a catalogue (`/racun`, `/prijava`) still
   carry a 181 KB RSC payload. The catalogue share of the homepage payload is about 132 KB
   (313 − 181). G4 alone will lower the homepage HTML by roughly that amount, not by 313 KB.
   The duplicated CSS (~173 KB per HTML document on every route) is a **new finding** that is not
   covered by any group yet; it also means every CSS byte G9 removes counts twice in HTML size.
3. **Images unoptimized by configuration: confirmed.**
4. **No asset caching policy: confirmed.**
5. **Font discovered late: confirmed** (hashed `/_next/static/media/*.woff2`, no preload).
6. **Coupled data loading: confirmed** by the `session-sync` tests.
7. **Overlay lifecycle: confirmed, with a refuted assumption.** The design assumes focus returns to the
   opener because `dialog.close()` runs in the unmount cleanup. On F, after closing the filter sheet via
   CTA, Escape or X, `document.activeElement` is `<body>`, not the `Filteri` button. A likely cause is
   that React has already detached the `<dialog>` when the effect cleanup calls `close()`, so the
   browser has nothing to restore from (not verified further). G7 needs an explicit focus return.
8. **Token drift: confirmed, wider than listed.** Beyond the literals in design.md, the token scope also
   contains `text-blue-100` (account.tsx:1366, own-message timestamp), an emerald status badge
   (account.tsx:1490), `bg-slate-900` (autokuce-directory.tsx:148, banner frame) and `text-white`
   over the banner scrim (autokuce-directory.tsx:157). Task 10.7 must cover these, or design-lint must
   list them as documented exceptions with a reason, for 13.3 to pass.

Other observations:

- `.site-mobile-nav` matches **no element** (static scan: only `id="site-mobile-nav"` exists; runtime:
  `document.querySelectorAll(".site-mobile-nav").length === 0`). The 160 ms `site-drawer-in` rule at
  `globals.css:244` is dead, so task 10.2 may remove it.
- `globals.css:2145` (auth field focus ring `rgb(29 78 216 / .15)`) is flagged by design-lint but is the
  documented 15 % cobalt focus ring of DESIGN.md §4c, not a coloured elevation shadow. It is out of scope.
- **CSS size drift between builds.** The first build (`before.json`) inlined 176,861 B of CSS; every later
  build inlines 177,780 B (+919 B) with no CSS-relevant source change. A Tailwind scanner probe found no
  new candidates from the G0 files (tests, scripts, measurements, logs), and the reduced-motion pixel diff
  of the later build against the baseline is 0 % on all 11 PNGs. The most likely cause is CSS reused from
  an older `.next/cache` in the first build. The tests compare against `before.json`, so the G9 target is
  the stricter of the two numbers.
- Session-sync extraction (`app/session-sync.ts`) is behaviour-neutral: the reduced-motion capture after
  the extraction matches `.tmp-visual-baseline/` at 0 % (desktop and mobile of all five routes and the
  sheet), and the guest-save and `Predaj oglas` flow steps pass.
- Test-interface decisions that G3 must implement (the same test file is re-run in 13.3):
  `refreshSession(deps)` sets state through `setAccount` / `setRemote` (value or updater);
  `toggleSavedVehicle(deps, id)` receives `setAccount` for the optimistic update; stable saved IDs come
  from `nextSavedIds(previous, favorites, saved)` exported by `app/session-sync.ts`.
