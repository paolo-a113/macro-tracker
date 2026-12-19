# Macro Tracker

A personal calorie and macro log, built as an installable phone web app (PWA). It exists because Cal AI would not let me
fix past days, kept getting macros wrong, and searched a giant database instead of the foods I actually eat.

- **Freeform days.** No breakfast/lunch/dinner slots and no times: a day is one list, in the order you added things. Any entry
  can carry an optional free-text note ("pre-workout", "shared", anything).
- **Every day is editable.** Log, edit, delete, copy or move on any date, past or future. Nothing is locked.
- **Copy/move anywhere.** Select entries (or "Copy day to…") and pick one or many dates. Notes come along. Good for meal prep.
- **Your foods first.** Search ranks what you eat often and recently. An empty search is your usual foods.
- **Fix wrong macros once.** Edit an entry's macros, and optionally fix the food in My foods for next time.
- **History never changes underneath you.** Each entry keeps the macros it was logged with, so editing a food later does not rewrite past days.
- **Targets by date.** A new target applies from a chosen day onward; earlier days keep theirs.
- **Export.** Daily totals as CSV in the shape the fitness dashboard imports (Settings → Export).

Not built yet: photo logging (nutrition label, barcode, package, plated meal), pasting text from an assistant, and a direct
feed into the fitness dashboard.

## Run locally

```
npm install
npm run db:migrate:local   # once: creates the local D1 tables in .wrangler/state
cp .dev.vars.example .dev.vars   # DEV_AUTH_BYPASS=1 skips the passcode on localhost only
npm run dev                # http://localhost:5173
```

Checks: `npm run build` (typecheck + build), `npm test` (unit tests), and `npm run test:e2e` (drives the real UI in Chrome
at iPhone size; needs the dev server running on an **empty** local database, and refuses non-localhost URLs).

## Deploy (Cloudflare Workers + D1)

Live at https://macro-tracker.table-share.workers.dev (Worker `macro-tracker`, D1 database `macro-tracker`, id in `wrangler.jsonc`).

```
npx wrangler d1 create macro-tracker        # once; put the printed id in wrangler.jsonc
npm run db:migrate:remote                   # after adding anything to migrations/
npx wrangler secret put PASSCODE            # the sign-in passcode
npm run deploy
```

Sign-in is one passcode (a Worker secret). Sessions last 90 days and are stored hashed. Ten wrong guesses from one IP
locks that IP out for 15 minutes. If `PASSCODE` is not set, nobody can sign in. To change it, run `wrangler secret put PASSCODE`
again (existing sessions stay valid until they expire or you sign out).

On iPhone: open the site in Safari → Share → Add to Home Screen.

## Layout

- `server/` Worker API (`index.ts` routes, `db.ts` D1 queries, `rank.ts` search ranking, `auth.ts` passcode sessions)
- `src/` React UI (`components/LogPage.tsx` is the day view)
- `migrations/` D1 schema. Add a new numbered file for any schema change; never edit an applied one.
- `tests/` unit tests, `e2e/` browser test, `scripts/make-icons.mjs` regenerates the app icons
