# Macro Tracker

Personal calorie/macro tracker, a phone-first PWA. Standalone project: it must not read or write the separate
`~/fitness-dashboard` app. The only planned link is exporting daily totals as CSV (already in Settings).
See `README.md` for the feature list and commands.

## Stack
Cloudflare Worker + D1, React + Vite, built with `@cloudflare/vite-plugin` 1.x. It is pinned to 1.x on purpose: 2.x drops
`wrangler.jsonc` and `wrangler deploy` in favour of the newer `cf` CLI. Node runs `.ts` directly for tests.

## Before every commit
1. `npm run build` (typecheck + build) and `npm test` must pass.
2. For UI or API changes, also run `npm run test:e2e` against a fresh local database (see README).
3. Commit with a short imperative subject and a body explaining why. Check `git status` first; stage by name if anything unexpected shows up.

## Never commit
`.dev.vars`, `.wrangler/`, `dist/`, `.cloudflare/`, any export of food-log data, API keys, the PASSCODE.

## Rules for the code
- All `/api/*` routes except login/logout/session require a session; new routes get that automatically in `handle()`. Keep it that way.
- Entries store per-serving macros copied from the food at log time. Never make an entry read live food macros.
- Days are deliberately freeform: no meal slots and no times. Order is by entry id; the only label is the optional free-text `note`.
  Do not reintroduce fixed categories.
- D1 allows 100 bound parameters per query: chunk any `in (...)` list and batch inserts (see `CHUNK` in `server/db.ts`).
- Migrations are append-only. Remote database changes need `npm run db:migrate:remote`.
- Validate every input with the helpers in `server/http.ts` and return 4xx, never 500, for bad input.

## Roadmap (not built)
Photo logging in this order: nutrition label (exact numbers) → barcode (Open Food Facts / USDA) → package front → plated meal.
Needs a pay-as-you-go LLM key stored as a Worker secret; a DevPass key is not allowed to power an app.
