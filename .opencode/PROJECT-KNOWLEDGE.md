# AUTOPLAC.HR — persistent project knowledge

Short, high-signal record for agents. Authorities: `AGENTS.md` > `DESIGN.md` > `SKILL.md`.
Do not duplicate those documents here.

## Architecture decisions
- Next.js 15 + React 19 + TS strict + Tailwind v4. Default mode is server Next; `AUTOPLAC_STATIC_EXPORT=1` produces `out/` and a Worker/D1 runtime (`scripts/build-site.mjs`).
- Local verification uses `scripts/preview-site.mjs` on port 4323 with SQLite backing the D1-shaped `DB` adapter. It is the only environment the gate exercises.
- Search state is owned by `app/marketplace.tsx`; contract in `app/search.ts` (`readSearch`/`writeSearch`). Rail controls in `app/filter-rail.tsx`; URL writes debounce 120 ms.
- Valuation truth gate: `meetsPublicBadge && showPriceBadge === true`. One source of truth is desired; several components still recompute it.
- Catalogue de-duplication: `dedupeListings` in `app/listing-boost.ts` before grid render.
- Auth: middleware guards `/racun` and `/predaj-oglas` only in the Next runtime; static export relies on client gating and RLS. Two auth callbacks differ (`flowId`, recovery).

## Approved design direction
- Light-first editorial: `#F5F6F8` canvas, `#FFFFFF` cards, `#111318` ink, cobalt `#1D4ED8`/`#2563EB`, warm `#D97706` on `#FFF7ED`. Dark is opt-in only.
- Homepage opens directly into the catalogue: no hero, banner or promo above the grid. 272px left rail, sticky mobile filter sub-bar, no floating filter pill.
- `BrandMark` for <24px marks; Lucide icons; `tabular-nums` on all numbers; `.ap-press`, `--ease-ios`, reduced motion honoured.
- Deal pills only with opt-in + real valuation. Never star ratings, fake counts, 555 numbers, €/mj vehicle estimates or inspection-point claims.

## Known constraints and issues
- Duplicate migration numbers `009_*`, `010_*`; never renumber applied migrations — add `015_*` or later.
- `001_initial_marketplace.sql` contains two concatenated schemas; later migrations reconcile the active shape.
- `010_authenticated_crud_grants.sql` re-grants table-level writes that weaken column-level grants; review before schema work.
- Three backend paths (Supabase bridge, Worker D1, local demo) have unequal endpoint coverage; local demo seeds synthetic analytics counters and must be labelled demo.
- Legacy redirect lists are duplicated in middleware, worker, build packaging and `[section]` routing.
- Browser checks: interactive Playwright MCP/browser-runtime tools hang here. Use only `scripts/visual-check.mjs` (watchdog, `browser.close()`, `process.exit(0)`).

## Verified workflow
1. `npm run typecheck`
2. `node scripts/verify-vehicle-coverage.mjs`
3. `npm run build:site`
4. `node scripts/preview-site.mjs 4323` (confirm HTTP 200)
5. `node scripts/visual-check.mjs` (1440×900, 390×844; include sheet view), inspect PNGs, delete `.tmp-visual-check/`

No commit/push/deploy without explicit approval. At most three concurrent read-only children; disjoint file ownership; two correction rounds.
