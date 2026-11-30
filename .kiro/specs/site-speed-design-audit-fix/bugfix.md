# Bugfix Requirements Document

## Introduction

AUTOPLAC.HR loads slowly on every route, and listings, photos and account data take noticeably long to appear. Measurements of the current static build (`npm run build:site`, `out/` and `.next/` from 30 Nov 2026) show the causes are structural rather than one slow call:

- Every route ships the same ~1.26 MB (uncompressed) client JavaScript set, including one 608 KB chunk that holds code for all screens.
- The homepage HTML is 637 KB: ~173 KB of inlined CSS plus ~313 KB of serialized catalogue data that is also bundled into the JavaScript.
- The first three card photos are preloaded at their full 1280 px source size (214 KB, 268 KB and 235 KB, ~717 KB together) on every viewport. Every other card photo also loads at full size (average 243 KB, max 584 KB), because the static export serves images unoptimized and without responsive variants.
- No long-lived cache headers are set for hashed static assets.
- After hydration the client re-fetches data it already has, and a signed-in user's heart (save) action waits on four network requests before the UI responds.

The same audit found design-system deviations from `DESIGN.md` / `SKILL.md`: coloured cobalt shadows, motion curves and durations other than `--ease-ios` / 280 ms, sheets and dialogs that vanish with no exit motion, and hard-coded hex colours outside the `--ap-*` tokens. Motion is missing where it would help orientation (result changes, appended cards, photo arrival, in-app screen changes).

The user asked for a full design and workflow check, a speed fix, more animation and a written report, with the explicit requirement not to break anything. This document defines the defects, the corrected behaviour, and the behaviour that must stay exactly as it is.

Binding constraints for all work under this spec:

- `DESIGN.md` and `SKILL.md` at the repository root must be read in full before any file is modified, and followed exactly.
- Light-First Editorial is mandatory on every screen: `#F5F6F8` canvas, white `#FFFFFF` rounded cards, `#111318` ink, and only the ink + Adriatic Cobalt `#1D4ED8` + warm `#D97706` palette. The homepage keeps the left filter rail with no banner above the grid. Small marks use crisp `BrandMark` vectors. Auth uses the split-screen layout. Dark mode is an opt-in toggle only.
- No gradients, violet/indigo/teal accents, glows, emoji icons, fake ratings, fake leasing estimates or hand-drawn car wireframes. Detail, account, `/autokuce`, `/ppmv-kalkulator` and `/procjena-cijene` follow `DESIGN.md` §4b.
- The verification gate must pass before every commit: `npm run typecheck`; `node scripts/verify-vehicle-coverage.mjs`; `npm run build:site`; restart `node scripts/preview-site.mjs` on port `4323`; then `node scripts/visual-check.mjs` for desktop 1440×900 and mobile 390×844 of `/`, `/oglas/<live-slug>`, `/autokuce`, `/racun`, `/prijava` and the open mobile filter sheet. Inspect the screenshots, then delete `.tmp-visual-check/`.
- Playwright MCP and other interactive browser tools hang in this environment and must not be used. `scripts/visual-check.mjs` is the only allowed browser check.

## Bug Analysis

### Current Behavior (Defect)

**Page load and data loading speed**

1.1 WHEN any route (`/`, `/oglas/<slug>`, `/racun`, `/autokuce`, `/prijava`, `/procjena-cijene`, `/ppmv-kalkulator`, `/rabljena-vozila/*`, `/grad/*`) is loaded THEN the system downloads and parses the same ~1,264 KB uncompressed first-load JavaScript set, including a 608 KB chunk that contains the account and dealer console, the publish form, the valuation page, the PPMV calculator, the dealer directory and the legal pages, whether or not the visitor opens those screens

1.2 WHEN the homepage is loaded THEN the system sends a 637 KB HTML document, ~313 KB of which is a serialized copy of the full catalogue that the client JavaScript bundle already contains, so the same vehicle data is delivered twice

1.3 WHEN any route is loaded THEN the system inlines ~173 KB of CSS into the HTML document. The stylesheet is re-downloaded on every page view and every full navigation and is never served from the browser cache

1.4 WHEN the homepage is loaded on any viewport, including a 390 px wide mobile screen where one card is visible above the fold, THEN the system preloads the first three card photos at their full 1280 px source size (214 KB + 268 KB + 235 KB ≈ 717 KB) with no `srcset`, before the visible content needs them

1.5 WHEN any catalogue, rail or similar-vehicles card photo loads in the deployed static build THEN the system serves the full 1280 px source file (average 243 KB, max 584 KB) regardless of the rendered card width, because images are unoptimized and no responsive size variants exist

1.6 WHEN a returning visitor loads any page THEN the system serves hashed, content-addressed assets (JavaScript chunks, CSS, fonts, car photos) without long-lived immutable cache headers, so the browser revalidates or re-downloads them

1.7 WHEN the page first paints text THEN the system has not preloaded the Inter variable font, so the font is discovered only after the inlined CSS is parsed and text swaps from the fallback font late

1.8 WHEN the client application mounts on any route THEN the system re-fetches the full inventory from `/api/inventory` and replaces the catalogue it already rendered from the page payload. The new objects re-render every card and discard per-vehicle valuation caching, even when the data is unchanged

1.9 WHEN a signed-in user loads any page THEN the system fetches `/api/account` twice in sequence, even when there are no guest favourites to merge

1.10 WHEN a signed-in user opens `/racun` THEN the system keeps showing `Učitavanje računa…` until both the account request and the full inventory request have finished, although the account view only needs the account response to start rendering

1.11 WHEN a signed-in user taps a heart (save) control on a card or on the detail page THEN the system changes the heart state only after the favourite request, a second account request, a full inventory request and a third account request have all completed, so there is no immediate feedback

1.12 WHEN the page of a signed-in user re-renders for any reason (toast, `Prikaži još vozila`, boost timer, sheet open) THEN the system rebuilds the saved-ID list as a new array. This invalidates the memoised inventory filter, re-runs catalogue matching and re-renders every visible card, even though no filter changed

**Design-system deviations (DESIGN.md / SKILL.md)**

1.13 WHEN the price or mileage slider is shown in the filter rail or the mobile filter sheet THEN the system renders the slider thumb with a cobalt-tinted shadow (`rgba(29,78,216,0.28)`), and WHEN the mobile filter sheet is open THEN the system renders the `Prikaži {n} vozila` CTA with a cobalt-tinted shadow. Both break the "no neon, coloured, or glowing shadows" rule

1.14 WHEN the mobile filter sheet opens THEN the system animates it for 320 ms instead of 280 ms. WHEN the mobile navigation drawer opens THEN the system uses a 160 ms `ease-out` curve. WHEN a generic dialog opens THEN the system uses a 170 ms custom curve. None of these uses `--ease-ios` at the specified duration

1.15 WHEN the mobile filter sheet, the mobile navigation drawer or a dialog is closed THEN the system removes it instantly with no exit motion, although it slides or fades in on open

1.16 WHEN the account messaging view, the dealer directory, the FAQ accordion and detail-page mark wrappers render THEN the system uses hard-coded colour literals (for example `#2563EB`, `bg-white`, `#111318`) instead of the `--ap-*` tokens, so these elements do not follow the token set or the opt-in dark palette

1.17 WHEN any screen listed in DESIGN.md §4, §4b or §4c is audited against DESIGN.md and SKILL.md THEN the system may contain further deviations (geometry, tokens, `tabular-nums`, `.ap-press`, touch targets, nested bordered boxes, clipped button text). These have not yet been inventoried screen by screen at desktop 1440×900 and mobile 390×844

**Missing motion**

1.18 WHEN filters, search or sort change the result set THEN the system swaps the grid contents instantly with no transition

1.19 WHEN `Prikaži još vozila` appends cards THEN the system shows the new cards abruptly with no entrance motion

1.20 WHEN a lazily loaded card photo finishes downloading THEN the system replaces a pulsing placeholder with the photo in one hard cut

1.21 WHEN the visitor moves between in-app screens (catalogue, detail, account, `/autokuce`, `/procjena-cijene`, `/ppmv-kalkulator`) without a full page reload THEN the system swaps the main content with no transition

**Workflow verification and reporting**

1.22 WHEN the end-to-end user workflows are considered THEN there is no current record of them having been exercised together after recent changes: browse, filter, sort and URL sync, opening a listing, saving, the location trigger, `Predaj oglas` / create listing, auth, the account and dealer console, seller analytics, the theme toggle and the mobile filter sheet. Defects beyond 1.8–1.12 may therefore be unknown

1.23 WHEN the work is finished THEN there is no written report of what was found, what was changed and what the speed impact was

### Expected Behavior (Correct)

**Page load and data loading speed**

2.1 WHEN any route is loaded THEN the system SHALL deliver only the client code that route's first screen needs. The account and dealer console, publish form, valuation page, PPMV calculator, dealer directory, legal pages and dialogs SHALL load on demand when the visitor opens them. First-load JavaScript for `/` and `/oglas/<slug>` SHALL be at least 20 % smaller than the 1,264 KB baseline, measured the same way from the build manifest, and the before and after numbers SHALL be recorded

2.2 WHEN the homepage is loaded THEN the system SHALL deliver the catalogue data once, not as both a serialized page payload and a bundled copy. The homepage HTML SHALL be smaller than the 637 KB baseline, and the H1 count SHALL still match the rendered cards at hydration with no count jump

2.3 WHEN any route is loaded THEN the system SHALL inline a smaller stylesheet than the 173 KB baseline by removing rules that no component, route or state uses. Screenshots SHALL confirm that nothing visible changes, and the build's inline-stylesheet check in `scripts/build-site.mjs` SHALL keep passing

2.4 WHEN the homepage is loaded THEN the system SHALL keep the first three cards as priority images (DESIGN.md §4.6) but preload and render them through a responsive `srcset` / `sizes`. A 390 px mobile viewport SHALL download a variant sized for its rendered width instead of the 1280 px source, and the total preloaded image weight on mobile SHALL be well below the ~717 KB baseline

2.5 WHEN any card or gallery photo loads in the deployed static build THEN the system SHALL serve a pre-generated size variant that matches the rendered width and device pixel ratio. Variants SHALL be downscaled from the full-resolution source, never upscaled from a `preview` thumbnail, and keep visual quality equivalent to `quality={90}`

2.6 WHEN a returning visitor loads any page THEN the system SHALL serve hashed, content-addressed assets (`/_next/static/*`, fonts, versioned car photos) with long-lived immutable cache headers. HTML documents and `/api/*` responses SHALL keep revalidating or staying `no-store` as they do today

2.7 WHEN the page first paints text THEN the system SHALL have preloaded the Latin Inter variable font file that the Croatian copy uses, so text renders in Inter without a late swap

2.8 WHEN the client application mounts THEN the system SHALL keep fetching live inventory so listings published after the build still appear. It SHALL merge the response into the already rendered catalogue so that vehicles whose data is unchanged keep their object identity and cards that did not change do not re-render

2.9 WHEN a signed-in user loads any page THEN the system SHALL request `/api/account` once, and SHALL request it a second time only after guest favourites were merged

2.10 WHEN a signed-in user opens `/racun` THEN the system SHALL render the account as soon as the account response arrives, without waiting for the inventory request

2.11 WHEN a signed-in user taps a heart control THEN the system SHALL update the heart state and the `Spremljeno` count immediately (optimistic update), send the favourite request, and reconcile from the account response without re-fetching the full inventory. If the request fails it SHALL revert the heart and show the existing Croatian error toast

2.12 WHEN the page of a signed-in user re-renders without a change to favourites or filters THEN the system SHALL keep the saved-ID list referentially stable, so catalogue matching does not re-run and unchanged cards do not re-render

**Design-system compliance**

2.13 WHEN slider thumbs and the mobile sheet CTA `Prikaži {n} vozila` render THEN the system SHALL use only neutral shadows from the DESIGN.md elevation set, with no coloured shadow

2.14 WHEN the mobile filter sheet, the mobile navigation drawer or a dialog opens THEN the system SHALL animate it with `--ease-ios` using transform and opacity only, at 280 ms for sheets and drawers and 200 ms for small dialogs and menus

2.15 WHEN the mobile filter sheet, the mobile navigation drawer or a dialog closes THEN the system SHALL play a matching `--ease-ios` exit motion (transform and opacity only, no longer than the entry) before removing it. Focus return, Escape and backdrop-click close SHALL keep working

2.16 WHEN the account messaging view, the dealer directory, the FAQ accordion and detail-page mark wrappers render THEN the system SHALL use `--ap-*` tokens instead of hard-coded colour literals. The light-mode appearance SHALL stay identical, and in opt-in dark mode these elements SHALL stay readable

2.17 WHEN every screen in DESIGN.md §4, §4b and §4c is audited at desktop 1440×900 and mobile 390×844, in light mode and in opt-in dark mode, THEN the system SHALL comply with DESIGN.md and SKILL.md. Each deviation found SHALL be fixed within the design system or listed in the report with a reason it was left unchanged

**Motion (scoped, DESIGN.md §6 only)**

2.18 WHEN filters, search or sort change the result set THEN the system SHALL cross-fade the grid with a short opacity transition (≤ 200 ms, `--ease-ios`) without delaying the result update, without layout shift and without animating layout properties

2.19 WHEN `Prikaži još vozila` appends cards, or a result change brings in new cards, THEN the system SHALL animate only the newly inserted cards with opacity plus a translateY of at most 8 px, 280 ms `--ease-ios`, with a stagger of at most 40 ms per card capped at the first 6 cards. Cards present at initial server render SHALL NOT start hidden

2.20 WHEN a lazily loaded card photo finishes downloading THEN the system SHALL fade it in with an opacity transition of 200–300 ms `--ease-ios`. The three priority photos SHALL render at full opacity immediately so Largest Contentful Paint is not delayed

2.21 WHEN the visitor moves between in-app screens without a full page reload THEN the system SHALL fade the main content in with opacity, and optionally a translateY of at most 6 px, 200 ms `--ease-ios`. The navbar, footer and scroll-to-top behaviour SHALL stay as they are

2.22 WHEN `prefers-reduced-motion: reduce` is active THEN the system SHALL disable every new and existing transition and animation, including 2.14–2.21, and SHALL show content immediately in its final state

2.23 WHEN any new motion is added THEN the system SHALL animate only `transform` and `opacity` (plus the existing card `box-shadow` lift), SHALL use no gradients, glows or coloured shadows, SHALL add no animation library dependency, and SHALL NOT increase first-load JavaScript or delay first paint

**Workflow verification and reporting**

2.24 WHEN the fix is verified THEN each of these workflows SHALL be exercised end to end on the rebuilt preview (port 4323) in its supported way: browse; filter by every rail control; sort; URL sync with back and forward; open a listing and return to the results scroll position; save as guest and as a signed-in user; the location trigger; `Predaj oglas` → login → publish; register and log in; the account tabs and dealer console; seller analytics; the theme toggle; the mobile filter sheet. Each defect found SHALL be fixed within this spec's scope or recorded in the report

2.25 WHEN the work is finished THEN the system SHALL include a written report in the spec folder that lists every finding, every change made (with files), before and after measurements (first-load JS per route, homepage HTML size, inlined CSS size, preloaded image bytes on mobile and desktop, request count on mount and per heart tap), the verification gate results, and anything deliberately left unchanged with the reason

### Unchanged Behavior (Regression Prevention)

**Design system and layout**

3.1 WHEN any route renders without a stored theme choice THEN the system SHALL CONTINUE TO render in light mode by default, and SHALL CONTINUE TO apply opt-in dark mode only from `localStorage["autoplac.theme"]` before first paint through the navbar toggle

3.2 WHEN the homepage renders THEN the system SHALL CONTINUE TO open directly into the two-column marketplace (left filter rail, catalogue header with eyebrow, H1 `{n} vozila u ponudi`, pill search and `Sortiraj`) with no banner, hero or promo block above the grid, and the `1 / 2 / 3` column card grid

3.3 WHEN any screen renders THEN the system SHALL CONTINUE TO use only the DESIGN.md §3 tokens, the three-colour palette, the geometry (16 px cards, 10 px inputs, full pills), the `tabular-nums` rule, `BrandMark` below 24 px and Lucide icons, with none of the §5 hard bans

3.4 WHEN the viewport is narrower than 1024 px THEN the system SHALL CONTINUE TO show the full-width sticky sub-bar with the `Filteri` pill and the compact sort select, open the full-height filter sheet from it, show one card column, and have no horizontal overflow at 390 px

3.5 WHEN the auth routes `/prijava` and `/registracija` render THEN the system SHALL CONTINUE TO show the split-screen layout (obsidian left panel on `lg+`, centred white card with the segmented switch, the account-type choice and Croatian field errors)

3.6 WHEN existing motion runs THEN the system SHALL CONTINUE TO use `.ap-press` press feedback, the 500 ms 1.025 photo zoom and shadow lift on card hover, the spring heart and switch confirmations, the sliding segmented and tab indicators, and the visible `--ap-focus` focus rings

**Search, filters and catalogue behaviour**

3.7 WHEN any filter control changes (quick search `upit`, `karoserija[]`, price histogram, dual slider and OD/DO `cijenaOd`/`cijena`, `km`, `marke[]` and legacy `marka`, CVH `opcije=cvh`, `samoPrilike`, `sortiranje`, navbar `grad`, and the `Više filtera` fields) THEN the system SHALL CONTINUE TO filter results with the same matching and sorting, the same live histogram and brand counts, and the same URL keys. Drags SHALL use `replaceState` debounced to 120 ms and discrete clicks `pushState`

3.8 WHEN a URL with search parameters, a legacy `?oglas=` link, `/oglasi/*`, `/rabljena-vozila/grad/*` or a legacy legal URL is opened THEN the system SHALL CONTINUE TO restore the same search state or return the same 301 redirect

3.9 WHEN listings are rendered THEN the system SHALL CONTINUE TO de-duplicate them, skip DB rows that duplicate seeded vehicles, paginate in steps of 24 with `Prikaži još vozila`, and show the same empty state and reset action

3.10 WHEN a deal pill or price badge could be shown THEN the system SHALL CONTINUE TO show it only when `meetsPublicBadge` is true and `showPriceBadge === true`, with the same `Odlična cijena` / `Dobra cijena` thresholds, and SHALL CONTINUE TO show the warm tag only for a real `Reg. MM/YYYY` or `PDV (R1)`

3.11 WHEN a card or gallery photo renders THEN the system SHALL CONTINUE TO fall back from the local copy to the remote source and then to the placeholder when an image fails, to keep the 16/10 frame, to keep the first three cards priority and the rest lazy with async decoding, and to keep photo credits and licence data

**Workflows**

3.12 WHEN a visitor opens a listing from the catalogue and goes back THEN the system SHALL CONTINUE TO open `/oglas/<slug>` with gallery, key specs, equipment, seller block, phone reveal, inquiry, WhatsApp, share, report and A4 print, and SHALL CONTINUE TO restore the previous results scroll position

3.13 WHEN a guest saves a vehicle THEN the system SHALL CONTINUE TO store it in `localStorage["autoplac.saved"]`, mirror the count in `Spremljeno`, show it on `/spremljeno`, and merge guest favourites into the account after login

3.14 WHEN a visitor without an account clicks `Predaj oglas` or opens `/predaj-oglas` THEN the system SHALL CONTINUE TO redirect to `/prijava?next=/predaj-oglas` and open the publish form after sign-in. Publishing, saving as draft and the optional 7-day boost SHALL CONTINUE TO work with the same Croatian messages

3.15 WHEN a user signs in, registers, confirms e-mail through PKCE `?code=` or an implicit `#access_token`, recovers a password or signs out THEN the system SHALL CONTINUE TO complete the same flow and land on the same route (`/racun` or a safe `next` target)

3.16 WHEN a signed-in user uses `/racun` THEN the system SHALL CONTINUE TO support every tab (`pregled`, `oglasi`, `poruke`, `favoriti`, `b2b`, `postavke`, `moderiranje`) with `?tab=` and `?razgovor=` URL sync, listing actions (`Istakni`, `A4 cjenik`, `Uredi`, `Pauziraj`, `Obriši`), messaging, dealer feed import, and seller analytics that show real counters only

3.17 WHEN `/autokuce`, `/autokuce/<slug>`, `/procjena-cijene`, `/ppmv-kalkulator`, the legal pages and the cookie-consent dialog are used THEN the system SHALL CONTINUE TO show the same content, calculations, valuation results and statutory INO-TEH d.o.o. disclosures

**SEO, deployment and security**

3.18 WHEN any route is built THEN the system SHALL CONTINUE TO emit the same metadata, canonical URLs, robots rules, Open Graph data, sitemap, robots.txt, manifest and JSON-LD (WebSite, Organization, ItemList with a count equal to the emitted entries, Vehicle/Car, BreadcrumbList, WebPage). The demo-inventory gate SHALL CONTINUE TO suppress listing URLs and offers

3.19 WHEN the site is built with `npm run build:site` and served by the worker THEN the system SHALL CONTINUE TO prerender every static and live listing slug, return the noindex 404 for unknown detail slugs, serve the SPA shell for the listed shell routes, and keep the same security headers and Content-Security-Policy

3.20 WHEN existing data is read THEN the system SHALL CONTINUE TO use the same `localStorage` keys, the same `/api/*` contracts and the same Supabase/D1 data, with no migration or data loss

**Verification**

3.21 WHEN any change under this spec is committed THEN `npm run typecheck`, `node scripts/verify-vehicle-coverage.mjs` and `npm run build:site` SHALL CONTINUE TO pass; the preview on port 4323 SHALL CONTINUE TO return HTTP 200; and the `scripts/visual-check.mjs` screenshots of `/`, `/oglas/<live-slug>`, `/autokuce`, `/racun`, `/prijava` and the open mobile filter sheet at 1440×900 and 390×844 SHALL show no visual regression, overlapping mobile buttons or blurry images before `.tmp-visual-check/` is deleted
