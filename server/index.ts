import * as store from "./db.ts";
import { energyPlan, recompPlan } from "../src/energy.ts";
import * as gym from "./workouts.ts";
import type { Env } from "./env.ts";
import { aiStatus, parseFood } from "./ai.ts";
import { HttpError, body, bodyLimited, date, ids, json, macros, num, str } from "./http.ts";
import { isBarcode } from "./off.ts";
import { photoResponse, purgeOldPhotos } from "./photos.ts";
import { ensureSprite, spriteResponse } from "./sprites.ts";
import { EXTRA_FIELDS } from "../src/types.ts";
import type { Extras, Food, Macros, NewFood, NewWorkout, Targets, ParsedItem, Source } from "../src/types.ts";

export type { Env };

const MAX_RANGE_DAYS = 400;
const NOTE_MAX = 200;
const DESCRIPTION_MAX = 600;
const MAX_PARSE_BYTES = 8_000_000;
const SOURCES: readonly Source[] = ["library", "label", "barcode", "estimate", "manual"];

function range(url: URL) {
  const from = date(url.searchParams.get("from"), "from");
  const to = date(url.searchParams.get("to"), "to");
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days < 0 || days > MAX_RANGE_DAYS) throw new HttpError(400, `Date range must be 0 to ${MAX_RANGE_DAYS} days`);
  return { from, to };
}

/** Sodium and sugar as sent: left out stays untouched, empty means unknown. */
function extras(raw: any): Extras {
  const out: Extras = {};
  for (const k of EXTRA_FIELDS) if (raw?.[k] !== undefined) out[k] = optional(raw[k], k);
  return out;
}

const optional = (v: unknown, label: string) => (v === null || v === "" || v === undefined ? null : num(v, label, { min: 0, max: 100000 }));

function foodFields(raw: any, partial: boolean): Partial<NewFood> {
  const out: Partial<NewFood> = { ...macros(raw, partial), ...extras(raw) };
  if (!partial || raw.name !== undefined) out.name = str(raw.name, "name", { required: true });
  if (raw.brand !== undefined) out.brand = str(raw.brand, "brand");
  if (raw.description !== undefined) out.description = str(raw.description, "description", { max: DESCRIPTION_MAX });
  if (raw.look !== undefined) out.look = str(raw.look, "look", { max: 500 });
  if (raw.serving !== undefined) out.serving = str(raw.serving, "serving", { max: 100 });
  if (raw.barcode !== undefined) out.barcode = raw.barcode ? str(raw.barcode, "barcode", { max: 32 }) : null;
  return out;
}

/** Items come back from the phone after the user edited them, so they get the same checks as any input. */
function cleanClientItem(raw: any): ParsedItem {
  const foodId = Number(raw?.food_id);
  return {
    ...(macros(raw, false) as Macros),
    ...extras(raw),
    name: str(raw?.name, "name", { required: true, max: 120 }),
    brand: str(raw?.brand, "brand", { max: 60 }),
    serving: str(raw?.serving, "serving", { max: 100 }),
    servings: num(raw?.servings ?? 1, "servings", { min: 0.01, max: 1000 }),
    source: SOURCES.includes(raw?.source) ? raw.source : "manual",
    food_id: Number.isInteger(foodId) && foodId > 0 ? foodId : null,
    barcode: typeof raw?.barcode === "string" && isBarcode(raw.barcode) ? raw.barcode : null,
    sprite_id: typeof raw?.sprite_id === "string" && /^[0-9a-f-]{36}$/.test(raw.sprite_id) ? raw.sprite_id : null,
    description: str(raw?.description, "description", { max: DESCRIPTION_MAX }),
    look: str(raw?.look, "look", { max: 500 }),
    assumptions: str(raw?.assumptions, "assumptions", { max: 200 }),
    warning: "",
  };
}

function cleanItemList(raw: unknown, label: string): ParsedItem[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) throw new HttpError(400, `${label} must list 1 to 20 items`);
  return raw.map(cleanClientItem);
}

const sameFood = (f: Food, i: ParsedItem) =>
  f.name === i.name && f.serving === i.serving && f.kcal === i.kcal && f.protein_g === i.protein_g && f.carbs_g === i.carbs_g && f.fat_g === i.fat_g;

async function logItems(db: D1Database, raw: any) {
  const entryDate = date(raw.date);
  const note = str(raw.note, "note", { max: NOTE_MAX });
  const photoId = typeof raw.photo_id === "string" && /^[0-9a-f-]{36}$/.test(raw.photo_id) ? raw.photo_id : null;
  const items = cleanItemList(raw.items, "items");

  const entries = [];
  for (const item of items) {
    let food: Food | null = null;
    let picture = { look: item.look ?? "", sprite_id: item.sprite_id ?? null };
    if (item.food_id) {
      // A library item the user did not touch stays linked to the same food; an edited one becomes its own food.
      try {
        const existing = await store.getFood(db, item.food_id);
        const known = existing.brand === item.brand && existing.description === item.description;
        const fillsGaps = (!existing.brand || existing.brand === item.brand) && (!existing.description || existing.description === item.description);
        if (sameFood(existing, item) && known) food = existing;
        // The same food, now with the brand or description it was missing.
        else if (sameFood(existing, item) && fillsGaps) food = await store.updateFood(db, existing.id, { brand: item.brand, description: item.description, look: item.look ?? "" });
        // Same food with corrected numbers: it still looks the same, so it keeps the picture.
        else if (existing.name === item.name && existing.brand === item.brand) picture = { look: existing.look ?? "", sprite_id: existing.sprite_id };
        else picture = { look: "", sprite_id: null };
      } catch {
        // The food was archived or removed since; fall through and save it again.
      }
    }
    food ??= await store.createFood(
      db,
      { name: item.name, brand: item.brand, serving: item.serving, kcal: item.kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g, barcode: item.barcode, description: item.description, sodium_mg: item.sodium_mg, sugar_g: item.sugar_g, ...picture },
      item.source === "library" ? "manual" : item.source,
    );
    entries.push(
      await store.addEntry(db, {
        date: entryDate,
        food_id: food.id,
        name: item.name,
        brand: item.brand,
        description: item.description,
        serving: item.serving,
        servings: item.servings,
        note,
        photo_id: photoId,
        kcal: item.kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        sodium_mg: item.sodium_mg,
        sugar_g: item.sugar_g,
      }),
    );
  }
  return entries;
}

async function createEntry(db: D1Database, raw: any) {
  const entryDate = date(raw.date);
  const note = str(raw.note, "note", { max: NOTE_MAX });
  const servings = num(raw.servings ?? 1, "servings", { min: 0.01, max: 1000 });

  // Logging an earlier entry again: its own numbers and picture, with whatever was changed on screen.
  if (raw.from !== undefined) {
    const source = await store.getEntry(db, num(raw.from, "from", { min: 1 }));
    const f = foodFields({ ...source, ...raw.food }, false) as NewFood;
    const brand = f.brand ?? "";
    const description = f.description ?? "";
    // Renamed or described differently, it is a different food and gets its own picture.
    const changed = f.name !== source.name || brand !== source.brand || description !== source.description;
    const food_id = changed ? (await store.createFood(db, f)).id : source.food_id;
    const { kcal, protein_g, carbs_g, fat_g, sodium_mg, sugar_g } = f;
    return store.addEntry(db, { date: entryDate, food_id, name: f.name, brand, description, serving: f.serving ?? "", servings, note, photo_id: null, kcal, protein_g, carbs_g, fat_g, sodium_mg, sugar_g });
  }

  if (raw.food_id !== undefined && raw.food_id !== null) {
    const food = await store.getFood(db, num(raw.food_id, "food_id", { min: 1 }));
    return store.addEntry(db, {
      date: entryDate,
      food_id: food.id,
      name: food.name,
      brand: food.brand,
      description: food.description,
      serving: food.serving,
      servings,
      note,
      photo_id: null,
      kcal: food.kcal,
      protein_g: food.protein_g,
      carbs_g: food.carbs_g,
      fat_g: food.fat_g,
      sodium_mg: food.sodium_mg,
      sugar_g: food.sugar_g,
    });
  }

  const f = foodFields(raw.food ?? {}, false) as NewFood;
  const saved = raw.save !== false ? await store.createFood(db, f) : null;
  return store.addEntry(db, {
    date: entryDate,
    food_id: saved?.id ?? null,
    name: f.name,
    brand: f.brand ?? "",
    description: f.description ?? "",
    serving: f.serving ?? "",
    servings,
    note,
    photo_id: null,
    kcal: f.kcal,
    protein_g: f.protein_g,
    carbs_g: f.carbs_g,
    fat_g: f.fat_g,
    sodium_mg: f.sodium_mg,
    sugar_g: f.sugar_g,
  });
}

function cleanWorkout(raw: any, imported: boolean): NewWorkout {
  return {
    date: date(raw?.date),
    start: imported ? str(raw?.start, "start", { required: true, max: 40 }) : null,
    type: str(raw?.type, "type", { max: 60 }) || "Workout",
    minutes: optional(raw?.minutes, "minutes"),
    distance_mi: optional(raw?.distance_mi, "distance_mi"),
    kcal: num(raw?.kcal, "kcal", { min: 1, max: 20000 }),
    source: imported ? str(raw?.source, "source", { max: 60 }) : "",
  };
}

async function handle(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const { method } = req;
  const path = url.pathname;
  const db = env.DB;

  let m: RegExpMatchArray | null;

  if (method === "GET" && path === "/api/config") {
    // Roughly where this phone is (city level, from Cloudflare), so the sky follows the real sunset. Never stored.
    const near = (v: unknown) => (Number.isFinite(Number(v ?? NaN)) ? Math.round(Number(v)) : null);
    return json(200, { ...(await aiStatus(env, db)), lat: near(req.cf?.latitude), lon: near(req.cf?.longitude) });
  }

  if (method === "GET" && (m = path.match(/^\/api\/photos\/([0-9a-f-]{36})$/))) return photoResponse(db, m[1]);

  if (method === "GET" && (m = path.match(/^\/api\/sprites\/([0-9a-f-]{36})$/))) return spriteResponse(db, m[1]);

  if (method === "POST" && (m = path.match(/^\/api\/foods\/(\d+)\/sprite$/))) {
    const { again } = await body(req);
    const work = ensureSprite(env, db, await store.getFood(db, Number(m[1])), again === true);
    // Finish (and keep) a drawing that is already paid for, even if the phone goes away meanwhile.
    ctx.waitUntil(work.catch(() => {}));
    return json(200, { sprite_id: await work });
  }

  if (method === "POST" && path === "/api/parse") {
    const b = await bodyLimited(req, MAX_PARSE_BYTES);
    const images: unknown[] = Array.isArray(b.images) ? b.images : [];
    if (images.some((i) => typeof i !== "string")) throw new HttpError(400, "images must be a list of photos");
    const barcodes = (Array.isArray(b.barcodes) ? b.barcodes : [])
      .map((x: any) => ({ code: String(x?.code ?? ""), image: Number(x?.image) }))
      .filter((x: { code: string; image: number }) => Number.isInteger(x.image) && x.image >= 0 && x.image < images.length);
    const previous = b.previous === undefined || b.previous === null ? null : cleanItemList(b.previous, "previous");
    await purgeOldPhotos(db);
    return json(200, await parseFood(env, db, { text: typeof b.text === "string" ? b.text : "", images: images as string[], barcodes, previous }));
  }

  if (method === "POST" && path === "/api/log") return json(201, { entries: await logItems(db, await body(req)) });

  if (method === "GET" && (m = path.match(/^\/api\/day\/([^/]+)$/))) return json(200, await store.getDay(db, date(m[1])));
  if (method === "PUT" && (m = path.match(/^\/api\/creatine\/([^/]+)$/))) {
    const { grams } = await body(req);
    await store.setCreatine(db, date(m[1]), num(grams, "grams", { min: 0, max: 100 }));
    return json(200, { ok: true });
  }
  if (method === "POST" && path === "/api/workouts") return json(201, await gym.addWorkout(db, cleanWorkout(await body(req), false)));
  if (method === "POST" && path === "/api/workouts/import") {
    const { workouts } = await bodyLimited(req, 1_000_000);
    if (!Array.isArray(workouts) || workouts.length > 2000) throw new HttpError(400, "workouts must be a list of at most 2000");
    return json(200, await gym.importWorkouts(db, workouts.map((w) => cleanWorkout(w, true))));
  }
  if ((m = path.match(/^\/api\/workouts\/(\d+)$/))) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body(req);
      const patch = {
        ...(b.kcal !== undefined && { kcal: num(b.kcal, "kcal", { min: 1, max: 20000 }) }),
        ...(b.type !== undefined && { type: str(b.type, "type", { max: 60 }) || "Workout" }),
        ...(b.minutes !== undefined && { minutes: optional(b.minutes, "minutes") }),
      };
      if (!(await gym.updateWorkout(db, id, patch))) throw new HttpError(404, "Workout not found");
      return json(200, { ok: true });
    }
    if (method === "DELETE") {
      await gym.deleteWorkout(db, id);
      return json(200, { ok: true });
    }
  }
  if (method === "GET" && path === "/api/days") {
    const { from, to } = range(url);
    return json(200, await store.listDays(db, from, to, url.searchParams.has("workouts")));
  }

  if (method === "POST" && path === "/api/entries") return json(201, await createEntry(db, await body(req)));

  if (method === "POST" && path === "/api/entries/copy") {
    const b = await body(req);
    const dates = [...new Set((Array.isArray(b.dates) ? b.dates : []).map((d: unknown) => date(d, "dates[]")))] as string[];
    if (dates.length === 0 || dates.length > 60) throw new HttpError(400, "dates must list 1 to 60 dates");
    const created = await store.copyEntries(db, ids(b.ids), dates);
    return json(200, { created });
  }
  if (method === "POST" && path === "/api/entries/move") {
    const b = await body(req);
    const moved = await store.moveEntries(db, ids(b.ids), date(b.date));
    return json(200, { moved });
  }

  if ((m = path.match(/^\/api\/entries\/(\d+)$/))) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body(req);
      const patch: Record<string, unknown> = { ...macros(b, true), ...extras(b) };
      if (b.date !== undefined) patch.date = date(b.date);
      if (b.note !== undefined) patch.note = str(b.note, "note", { max: NOTE_MAX });
      if (b.name !== undefined) patch.name = str(b.name, "name", { required: true });
      if (b.brand !== undefined) patch.brand = str(b.brand, "brand", { max: 60 });
      if (b.description !== undefined) patch.description = str(b.description, "description", { max: DESCRIPTION_MAX });
      if (b.serving !== undefined) patch.serving = str(b.serving, "serving", { max: 100 });
      if (b.servings !== undefined) patch.servings = num(b.servings, "servings", { min: 0.01, max: 1000 });
      return json(200, await store.updateEntry(db, id, patch));
    }
    if (method === "DELETE") {
      await store.deleteEntry(db, id);
      return json(200, { ok: true });
    }
  }

  if (method === "GET" && path === "/api/foods") {
    return json(200, await store.searchFoods(db, url.searchParams.get("q") ?? "", url.searchParams.has("all") ? 5000 : undefined));
  }
  if (method === "POST" && path === "/api/foods") {
    return json(201, await store.createFood(db, foodFields(await body(req), false) as NewFood));
  }
  if ((m = path.match(/^\/api\/foods\/(\d+)$/))) {
    const id = Number(m[1]);
    if (method === "PATCH") return json(200, await store.updateFood(db, id, foodFields(await body(req), true)));
    if (method === "DELETE") {
      await store.archiveFood(db, id);
      return json(200, { ok: true });
    }
  }

  if (method === "GET" && path === "/api/targets") {
    const today = url.searchParams.get("date");
    return json(200, {
      current: today ? await store.targetsFor(db, date(today)) : null,
      history: await store.listTargets(db),
    });
  }
  if (method === "PUT" && path === "/api/targets") {
    const b = await body(req);
    // With a BMR, the goal and max follow from it; without one they are taken as sent.
    let energy: Pick<Targets, "bmr" | "activity" | "deficit_goal" | "deficit_min" | "mode" | "recomp_deficit" | "recomp_surplus"> = {};
    if (b.bmr !== undefined && b.bmr !== null) {
      energy = {
        bmr: num(b.bmr, "bmr", { min: 500, max: 5000 }),
        activity: num(b.activity, "activity", { min: 1, max: 2.5 }),
        deficit_goal: num(b.deficit_goal, "deficit_goal", { min: 0, max: 2000 }),
        deficit_min: num(b.deficit_min, "deficit_min", { min: 0, max: 2000 }),
        mode: b.mode === "recomp" ? "recomp" : "cut",
        recomp_deficit: num(b.recomp_deficit ?? 250, "recomp_deficit", { min: 0, max: 2000 }),
        recomp_surplus: num(b.recomp_surplus ?? 150, "recomp_surplus", { min: 0, max: 2000 }),
      };
      if (energy.deficit_min! > energy.deficit_goal!) throw new HttpError(400, "The minimum deficit can't be more than the target deficit");
      const plan =
        energy.mode === "recomp"
          ? recompPlan(energy.bmr!, energy.activity!, energy.recomp_deficit!, energy.recomp_surplus!)
          : energyPlan(energy.bmr!, energy.activity!, energy.deficit_goal!, energy.deficit_min!);
      Object.assign(b, { kcal: plan.kcal, kcal_max: plan.kcal_max });
    }
    const t = macros(b, false) as Macros;
    const kcal_max = b.kcal_max === undefined || b.kcal_max === null ? null : num(b.kcal_max, "kcal_max", { min: 0, max: 100000 });
    if (kcal_max !== null && kcal_max < t.kcal) throw new HttpError(400, "The calorie max can't be lower than the goal");
    const from = date(b.effective_from, "effective_from");
    // A phone still running the previous version does not send these, so they carry over.
    const before = await store.targetsFor(db, from);
    const side = (k: "sodium_max" | "sugar_max" | "creatine_min") => (b[k] === undefined ? (before?.[k] ?? null) : optional(b[k], k));
    await store.setTargets(db, from, { ...t, ...energy, kcal_max, sodium_max: side("sodium_max"), sugar_max: side("sugar_max"), creatine_min: side("creatine_min"), workout_pct: b.workout_pct === undefined ? (before?.workout_pct ?? 80) : optional(b.workout_pct, "workout_pct") });
    return json(200, { ok: true });
  }

  // Daily totals in the CSV shape the fitness dashboard already imports.
  if (method === "GET" && path === "/api/export.csv") {
    const { from, to } = range(url);
    return new Response(await store.dailyCsv(db, from, to), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="macros-${from}-to-${to}.csv"`, "cache-control": "no-store" },
    });
  }

  return json(404, { error: "Not found" });
}

export default {
  async scheduled(_event, env) {
    await purgeOldPhotos(env.DB);
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return json(404, { error: "Not found" });
    try {
      return await handle(req, env, url, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      console.error(err);
      return json(500, { error: "Something went wrong" });
    }
  },
} satisfies ExportedHandler<Env>;
