# Macro Tracker

A personal calorie and macro log, built as an installable phone web app (PWA).

- **Freeform days.** No breakfast/lunch/dinner slots and no times: a day is one list, in the order you added things. Any entry
  can carry an optional free-text note ("pre-workout", "shared", anything).
- **Every day is editable.** Log, edit, delete, copy or move on any date, past or future. Nothing is locked.
- **Copy/move anywhere.** Select entries (or "Copy day to…") and pick one or many dates. Notes come along. Good for meal prep.
- **Your foods first.** Search ranks what you eat often and recently. An empty search is your usual foods.
- **Fix wrong macros once.** Edit an entry's macros, and optionally fix the food in My foods for next time.
- **History never changes underneath you.** Each entry keeps the macros it was logged with, so editing a food later does not rewrite past days.
- **Targets by date.** A new target applies from a chosen day onward; earlier days keep theirs.
- **Export.** Daily totals as CSV in the shape the fitness dashboard imports (Settings → Export).

## Log by describing or photographing

One bar at the top of the day: type what you ate, add photos, or both, then tap send. You get a short list to check, never a form.

- **Describe it:** "2 eggs scrambled, sourdough toast with butter, oat milk latte". Pasting text from an assistant works too.
- **Plate photo:** each food is listed with the portion the AI assumed ("~150 g rice"), so an estimate can be judged at a glance.
- **Nutrition label photo:** read as exact numbers per serving. If the calories can't match the macros, the row gets a ⚠.
- **Barcode photo:** decoded on the phone, then looked up in your own foods, then Open Food Facts. **No AI call, so it's free.**
  The product is saved with its barcode, so scanning it again is instant.
- **Fix by typing** ("toast was 2 slices", "no butter"), or tap − / + or the row to edit numbers. Rows show where their numbers came from:
  ✅ your foods or a label, 🏷️ the food database, 🤖 an AI estimate, ✏️ edited by you.
- **Your foods win.** If you mention something already in My foods, its exact saved numbers are used, not a guess. Items with an
  exact source keep their numbers through corrections; only the amount can change.
- Everything you log is saved to My foods, so it is one tap next time.
- Photos are shrunk on the phone, stored in the database, shown when you open the entry, and **deleted after 30 days**
  (nightly job, and on each new scan). The entry stays; only the photo goes.

### Food pictures

Every saved food gets a picture, drawn from your own description (saved word for word with the food) or from your photo. All are
continuous line drawings: one glowing strand bent into the shape of the food, with sheer washes of its real colors behind it, in dishware that
fits: a cortado in a Gibraltar glass, an iced Starbucks drink in its cup, takeout plated in a bowl. About 0.8 cents each (GPT Image 2.5 Flare), at most `SPRITE_DAILY_CAP` (40) per
UTC day, and only when something new must be drawn:

- Logging or copying the same food reuses its picture, as do foods with the same look and changes you cannot see (decaf, new macros).
- Pasting exactly the same text again skips the AI altogether.
- A visible change, or editing a food's name, brand or description, draws a new one. "Draw a new picture" does it on request.

### Goals and limits

The day opens with what is left; tap it to see what was eaten. Protein is a goal: its bucket fills up and blooms once reached. Calories, carbs and fat are limits: they start full, drain as you eat, turn
butter-yellow in the last 10% and rose when you go over.

### Days and foods

The calorie goal comes from Settings: BMR × everyday activity is what a rest day burns, and the goal is that less the target deficit.
A dot under a logged day shows the deficit it left: green at the target or better, yellow while at least the minimum deficit remains,
and red below that. Switching to **Recomp** aims at what you burn instead: green for a small deficit, yellow for more than that or a small
surplus, red beyond. Opening food from another day offers **Log today**, which adds it to today and leaves the old day alone.

Creatine, sodium and sugar have small trackers under the macros. Tap creatine once to log the day's dose; sodium and sugar come
from your foods, with a "+" when some food has no number. All targets and amounts can be edited in the app.

### Workouts

Settings reads an Apple Health export.zip on the device and keeps only the workouts. A share of each day's active calories (80% by
default) is added to that day's calorie goal and max. Where Garmin recorded a day, other apps' workouts that day are ignored.
The dumbbell beside search adds a workout by hand (a later import replaces it), and days with one show a dumbbell in the calendar.

### AI setup

The app works without AI (search, manual entry, barcodes). To turn on describing and photographing, set a pay-as-you-go key:

```
npx wrangler secret put LLM_API_KEY
```

It talks to any OpenAI-compatible chat endpoint with vision. Defaults are LLM Gateway and `claude-haiku-5-5`
(`LLM_BASE_URL`, `LLM_MODEL` in `wrangler.jsonc`). A DevPass key can't be used: its terms forbid powering an app.

**There is no sign-in**, so a hard cap protects the bill: at most `AI_DAILY_CAP` AI calls per UTC day (default 60) across the whole
app. Barcode-only logs don't count. Anyone with the URL can still read and edit the log; the cap only limits spending.

Not built yet: a direct feed into the fitness dashboard (CSV export only for now), searching Open Food Facts by name, and amounts in
grams or cups (you log servings).

## Design

A quiet night: near-black plum with violet and rose glows, frosted cards, thin white Instrument Serif headings and Nunito for everything
else (both bundled). Behind the cards are hills, a few twinkling stars, mist and fireflies. Dark only. One column with a floating tab bar on
phones; from 1100px wide it adds a month calendar on the left and "Your usuals" plus a week summary on the right, and photos can be dropped
or pasted.

Motion: macro tiles fill like liquid, logging food sends out a ripple, buttons squish and spring back, and a small flower grows once protein
reaches its target. All of it switches off with the system's reduce-motion setting. `node e2e/demo.mjs` records a video of it.

It installs as an app (dark launch screens for iPhone) and opens offline; logging and reading your food still need a connection.

## Run locally

```
npm install
npm run db:migrate:local   # once: creates the local D1 tables in .wrangler/state
cp .dev.vars.example .dev.vars   # points the app at the fake AI + food database the tests use
npm run dev                # http://localhost:5173
```

Checks: `npm run build` (typecheck + build), `npm test` (unit tests), and `npm run test:e2e` (drives the real UI in Chrome at
iPhone size against a fake AI and fake Open Food Facts in `e2e/mock-ai.mjs`, so it costs nothing; needs the dev server running on
an **empty** local database with `.dev.vars` copied from the example, and refuses non-localhost URLs).

`npm run test:look` checks the design on phone, tablet and desktop sizes (real text contrast, tap sizes, overflow, animations; set
`SHOTS=<folder>` for screenshots) under the same conditions. `npm run test:offline` checks a production build: see the top of `e2e/offline.mjs`.

## Deploy (Cloudflare Workers + D1)

Live at https://macro-tracker.table-share.workers.dev (Worker `macro-tracker`, D1 database `macro-tracker`, id in `wrangler.jsonc`).

```
npx wrangler d1 create macro-tracker        # once; put the printed id in wrangler.jsonc
npm run db:migrate:remote                   # after adding anything to migrations/
npx wrangler secret put LLM_API_KEY         # optional: turns on describe/photo logging
npm run deploy
```

There is no sign-in; see "AI setup" above for the spending cap. A nightly job (`triggers.crons`) deletes photos older than 30 days.

On iPhone: open the site in Safari → Share → Add to Home Screen.

## Layout

- `server/` Worker API (`index.ts` routes, `db.ts` D1 queries, `rank.ts` search ranking, `ai.ts` describe/photo parsing and its checks,
  `off.ts` Open Food Facts, `photos.ts` photo storage and the 30-day purge)
- `src/` React UI (`components/LogPage.tsx` is the day view; `LogBar.tsx` + `ReviewSheet.tsx` are the describe/photo flow; `image.ts` resizes photos and reads barcodes)
- `migrations/` D1 schema. Add a new numbered file for any schema change; never edit an applied one.
- `public/sw.js` offline shell; it never caches `/api`
- `tests/` unit tests, `e2e/` browser tests and the fake AI, `scripts/make-icons.mjs` regenerates the app icons
