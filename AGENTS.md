# Macro Tracker

Personal calorie/macro tracker, a phone-first PWA. Logging is "type it or photograph it, glance, tap Add" (AI), with barcodes and manual entry as exact fallbacks. Standalone project: it must not read or write the separate
`~/fitness-dashboard` app. The only planned link is exporting daily totals as CSV (already in Settings).
See `README.md` for the feature list and commands.

## Stack
Cloudflare Worker + D1, React + Vite, built with `@cloudflare/vite-plugin` 1.x. It is pinned to 1.x on purpose: 2.x drops
`wrangler.jsonc` and `wrangler deploy` in favour of the newer `cf` CLI. Node runs `.ts` directly for tests.

## Before every commit
1. `npm run build` (typecheck + build) and `npm test` must pass.
2. For UI or API changes, also run `npm run test:e2e` against a fresh local database with `.dev.vars` from the example (see README).
3. Commit with a short imperative subject and a body explaining why. Check `git status` first; stage by name if anything unexpected shows up.

## Never commit
`.dev.vars`, `.wrangler/`, `dist/`, `.cloudflare/`, any export of food-log data, API keys (the real LLM key lives only in `wrangler secret`).
Never use the DevPass key (`~/.devpass_env`) for this app: its terms forbid powering an application.

## Rules for the code
- There is no sign-in (a deliberate choice). Anything that spends money must go through the daily cap (`takeSlot` in `server/ai.ts`);
  never add an AI call that skips it. Barcode-only paths must stay free of AI calls.
- Treat everything the model returns as untrusted: it goes through `cleanItems` (validates, clamps, downgrades fake sources, and replaces
  library/barcode numbers with the stored ones). Never show or save model output that skipped it.
- Entries store per-serving macros copied from the food at log time. Never make an entry read live food macros.
- Days are deliberately freeform: no meal slots and no times. Order is by entry id; the only label is the optional free-text `note`.
  Do not reintroduce fixed categories.
- D1 allows 100 bound parameters per query: chunk any `in (...)` list and batch inserts (see `CHUNK` in `server/db.ts`).
- Migrations are append-only. Remote database changes need `npm run db:migrate:remote`.
- Validate every input with the helpers in `server/http.ts` and return 4xx, never 500, for bad input.

## Design rules
- Colours, radii, shadows and fonts are tokens at the top of `src/styles.css`; use them. Dark only, tinted plum, never neutral gray or pure black.
- Instrument Serif has one thin weight: use it at 24px or larger, in white. Everything smaller is Nunito.
- Text and links use `--ink`, `--muted` or the `*-ink`/`--lavender-deep` tokens; `--lavender` is for fills with `--on-lavender` text. `npm run test:look` measures contrast.
- Buttons and chips are pills, cards are 24px with 28px padding (18px below 1100px wide), icons are Lucide at stroke 1.5 (no emoji). Motion uses `spring`/`liquid`/`soft` from `src/motion.tsx`.
- Animate only opacity and transforms in the background, and keep `backdrop-filter` off the cards: blurring a moving scene is slow on phones.
- `brand` and `description` are their own fields on foods and entries. Show the brand under the name; never glue it into the name.
- Phone first: the food bar is pinned above the tabs, each sheet's main button lives in its `footer`, and logged food must show without
  scrolling. `test:look` checks these, and also runs Safari's engine (`npx playwright-core install webkit` once).
- Food pictures: keep the wording in `spritePrompt` fixed. It alone keeps angle, light and
  dishware consistent. Dishware rules live in the "look" rule in `server/ai.ts`. After changing either, draw a dozen varied foods and drinks.
- Sheets, toasts and fixed bars must be portaled to `body`: an animated or blurred parent breaks `position: fixed`.
- After changing `public/icon.svg`, run `node scripts/make-icons.mjs`.

## Roadmap (not built)
Searching Open Food Facts / USDA by name, grams/cups amounts, and a feed into the fitness dashboard.
Real-model check (Dec 2026): Haiku 5.5 read a label exactly and handled weights and corrections well; gpt-4o-mini did not. Re-test with real
meals before changing the model or prompt. Requests send only settings every model accepts (no temperature or response_format).
