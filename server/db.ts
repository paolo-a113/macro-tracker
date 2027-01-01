import { MACRO_FIELDS } from "../src/types.ts";
import { EXTRA_FIELDS } from "../src/types.ts";
import { workoutsOn } from "./workouts.ts";
import type { DayData, DaySummary, Entry, Food, Macros, NewFood, Targets, Extras, Trackers } from "../src/types.ts";
import { HttpError, round } from "./http.ts";
import { rankFoods } from "./rank.ts";
import { spriteKey, spriteSubject } from "./sprites.ts";

// D1 allows at most 100 bound parameters per query and limits statements per batch.
const CHUNK = 50;

const now = () => new Date().toISOString();

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function runBatched(db: D1Database, statements: D1PreparedStatement[]) {
  for (const part of chunks(statements)) await db.batch(part);
}

const marks = (n: number) => Array.from({ length: n }, (_, i) => `?${i + 1}`).join(", ");

// ---------- targets ----------

export async function targetsFor(db: D1Database, date: string): Promise<Targets | null> {
  return db
    .prepare("select kcal, protein_g, carbs_g, fat_g, kcal_max, sodium_max, sugar_max, creatine_min, workout_pct, bmr, activity, deficit_goal, deficit_min, mode, recomp_deficit, recomp_surplus from targets where effective_from <= ?1 order by effective_from desc limit 1")
    .bind(date)
    .first<Targets>();
}

export async function setTargets(db: D1Database, effectiveFrom: string, m: Targets) {
  await db
    .prepare(
      `insert into targets (effective_from, kcal, protein_g, carbs_g, fat_g, kcal_max, sodium_max, sugar_max, creatine_min, workout_pct, bmr, activity, deficit_goal, deficit_min, mode, recomp_deficit, recomp_surplus) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
       on conflict(effective_from) do update set kcal = excluded.kcal, protein_g = excluded.protein_g,
         carbs_g = excluded.carbs_g, fat_g = excluded.fat_g, kcal_max = excluded.kcal_max,
         sodium_max = excluded.sodium_max, sugar_max = excluded.sugar_max, creatine_min = excluded.creatine_min, workout_pct = excluded.workout_pct,
         bmr = excluded.bmr, activity = excluded.activity, deficit_goal = excluded.deficit_goal, deficit_min = excluded.deficit_min,
         mode = excluded.mode, recomp_deficit = excluded.recomp_deficit, recomp_surplus = excluded.recomp_surplus`,
    )
    .bind(effectiveFrom, m.kcal, m.protein_g, m.carbs_g, m.fat_g, m.kcal_max, m.sodium_max ?? null, m.sugar_max ?? null, m.creatine_min ?? null, m.workout_pct ?? null, m.bmr ?? null, m.activity ?? null, m.deficit_goal ?? null, m.deficit_min ?? null, m.mode ?? null, m.recomp_deficit ?? null, m.recomp_surplus ?? null)
    .run();
}

export async function listTargets(db: D1Database) {
  const { results } = await db.prepare("select * from targets order by effective_from desc").all();
  return results;
}

// ---------- days ----------

export function sumEntries(entries: Entry[]): Macros {
  const t: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const e of entries) for (const f of MACRO_FIELDS) t[f] += e[f] * e.servings;
  for (const f of MACRO_FIELDS) t[f] = round(t[f]);
  return t;
}

export function sumTrackers(entries: Entry[], creatine_g: number): Trackers {
  const sum = (k: "sodium_mg" | "sugar_g") => round(entries.reduce((t, e) => t + (e[k] ?? 0) * e.servings, 0));
  return { sodium_mg: sum("sodium_mg"), sodium_partial: entries.some((e) => e.sodium_mg == null), sugar_g: sum("sugar_g"), sugar_partial: entries.some((e) => e.sugar_g == null), creatine_g };
}

/** Zero clears the day. */
export async function setCreatine(db: D1Database, date: string, grams: number) {
  if (grams > 0) await db.prepare("insert into creatine (date, grams) values (?1, ?2) on conflict(date) do update set grams = excluded.grams").bind(date, grams).run();
  else await db.prepare("delete from creatine where date = ?1").bind(date).run();
}

/** Extra calories a day earned, rounded the same way for the day view and the calendar dots. */
export const workoutBonus = (burned: number, pct: number | null | undefined) => Math.round((burned * (pct ?? 0)) / 100);

export async function getDay(db: D1Database, date: string): Promise<DayData> {
  const [entries, targets, creatine, workouts] = await Promise.all([
    db.prepare("select e.*, f.sprite_id from entries e left join foods f on f.id = e.food_id where e.date = ?1 order by e.id").bind(date).all<Entry>(),
    targetsFor(db, date),
    db.prepare("select grams from creatine where date = ?1").bind(date).first<{ grams: number }>(),
    workoutsOn(db, date),
  ]);
  const bonus = targets ? workoutBonus(workouts.reduce((t, w) => t + w.kcal, 0), targets.workout_pct) : 0;
  if (targets && bonus) {
    targets.kcal += bonus;
    if (targets.kcal_max != null) targets.kcal_max += bonus;
  }
  return { date, entries: entries.results, totals: sumEntries(entries.results), targets, trackers: sumTrackers(entries.results, creatine?.grams ?? 0), workouts, bonus };
}

/** One row per day with food. `gymDays` adds days that only have a workout, which exports and syncs do not want. */
export async function listDays(db: D1Database, from: string, to: string, gymDays = false): Promise<DaySummary[]> {
  const gym = await db.prepare("select distinct date from workouts where deleted = 0 and date >= ?1 and date <= ?2").bind(from, to).all<{ date: string }>();
  const worked = new Set(gym.results.map((w) => w.date));
  const { results } = await db
    .prepare(
      `select date,
         round(sum(kcal * servings), 1) as kcal, round(sum(protein_g * servings), 1) as protein_g,
         round(sum(carbs_g * servings), 1) as carbs_g, round(sum(fat_g * servings), 1) as fat_g,
         (select kcal from targets where effective_from <= entries.date order by effective_from desc limit 1) as "limit",
         (select kcal_max from targets where effective_from <= entries.date order by effective_from desc limit 1) as "max",
         (select workout_pct from targets where effective_from <= entries.date order by effective_from desc limit 1) as pct,
         (select case when mode = 'recomp' then recomp_deficit end from targets where effective_from <= entries.date order by effective_from desc limit 1) as room,
         (select coalesce(sum(kcal), 0) from workouts where workouts.date = entries.date and deleted = 0) as burned
       from entries where date >= ?1 and date <= ?2 group by date order by date`,
    )
    .bind(from, to)
    .all<DaySummary & { pct: number | null; room: number | null; burned: number }>();
  const days: DaySummary[] = results.map(({ pct, room, burned, ...day }) => {
    const bonus = workoutBonus(burned, pct);
    return { ...day, limit: day.limit === null ? null : day.limit + bonus, max: day.max === null ? null : day.max + bonus, floor: room === null || day.limit === null ? null : day.limit + bonus - room, workout: worked.delete(day.date), food: true };
  });
  if (!gymDays) return days;
  const rest = [...worked].map((date) => ({ date, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, limit: null, max: null, floor: null, workout: true, food: false }));
  return [...days, ...rest].sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- foods ----------

export async function getFood(db: D1Database, id: number): Promise<Food> {
  const food = await db.prepare("select * from foods where id = ?1 and archived = 0").bind(id).first<Food>();
  if (!food) throw new HttpError(404, "Food not found");
  return food;
}

export async function createFood(db: D1Database, f: NewFood, source = "manual"): Promise<Food> {
  const brand = f.brand ?? "";
  const serving = f.serving || "1 serving";
  const same = await db
    .prepare(
      `select * from foods where archived = 0 and lower(name) = lower(?1) and lower(brand) = lower(?2) and lower(serving) = lower(?3)
         and kcal = ?4 and protein_g = ?5 and carbs_g = ?6 and fat_g = ?7`,
    )
    .bind(f.name, brand, serving, f.kcal, f.protein_g, f.carbs_g, f.fat_g)
    .first<Food>();
  if (same) {
    // Fill in what the saved food was missing.
    const patch: Partial<NewFood> = !same.description && f.description ? { description: f.description, look: f.look } : {};
    for (const k of EXTRA_FIELDS) if (same[k] == null && f[k] != null) patch[k] = f[k];
    return Object.keys(patch).length ? updateFood(db, same.id, patch) : same;
  }

  const row = await db
    .prepare(
      `insert into foods (name, brand, serving, kcal, protein_g, carbs_g, fat_g, barcode, source, created_at, look, sprite_id, description, sodium_mg, sugar_g)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15) returning *`,
    )
    .bind(f.name, brand, serving, f.kcal, f.protein_g, f.carbs_g, f.fat_g, f.barcode ?? null, source, now(), f.look || null, f.sprite_id ?? null, f.description ?? "", f.sodium_mg ?? null, f.sugar_g ?? null)
    .first<Food>();
  return row!;
}

export async function updateFood(db: D1Database, id: number, patch: Partial<NewFood>): Promise<Food> {
  const before = await getFood(db, id);
  const cols = ["name", "brand", "serving", "kcal", "protein_g", "carbs_g", "fat_g", "barcode", "description", "look", ...EXTRA_FIELDS] as const;
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const c of cols) {
    if (patch[c] !== undefined) {
      values.push(patch[c]);
      sets.push(`${c} = ?${values.length}`);
    }
  }
  // Described differently now: draw it again. Changing only numbers, amounts or serving keeps the picture.
  const after = { name: patch.name ?? before.name, brand: patch.brand ?? before.brand, description: patch.description ?? before.description };
  if (spriteKey(spriteSubject(after)) !== spriteKey(spriteSubject({ ...before, look: null }))) {
    sets.push("sprite_id = null", "sprite_tried = null");
    if (patch.look === undefined) sets.push("look = null");
  }
  if (sets.length) {
    values.push(id);
    await db.prepare(`update foods set ${sets.join(", ")} where id = ?${values.length}`).bind(...values).run();
  }
  return getFood(db, id);
}

export async function archiveFood(db: D1Database, id: number) {
  await getFood(db, id);
  await db.prepare("update foods set archived = 1 where id = ?1").bind(id).run();
}

export async function searchFoods(db: D1Database, q: string, limit?: number): Promise<Food[]> {
  const { results: foods } = await db.prepare("select * from foods where archived = 0 limit 5000").all<Food>();
  return rankFoods(foods, q, {}, limit);
}

async function touchFood(db: D1Database, id: number) {
  await db.prepare("update foods set use_count = use_count + 1, last_used = ?2 where id = ?1").bind(id, now()).run();
}

// ---------- entries ----------

export interface NewEntry extends Macros, Extras {
  date: string;
  food_id: number | null;
  name: string;
  brand: string;
  description: string;
  serving: string;
  servings: number;
  note: string;
  photo_id: string | null;
}

export async function addEntry(db: D1Database, e: NewEntry): Promise<Entry> {
  const row = await db
    .prepare(
      `insert into entries (date, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, note, photo_id, created_at, brand, description, sodium_mg, sugar_g)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) returning *`,
    )
    .bind(e.date, e.food_id, e.name, e.serving, e.servings, e.kcal, e.protein_g, e.carbs_g, e.fat_g, e.note, e.photo_id, now(), e.brand, e.description, e.sodium_mg ?? null, e.sugar_g ?? null)
    .first<Entry>();
  if (e.food_id) await touchFood(db, e.food_id);
  return row!;
}

export async function getEntry(db: D1Database, id: number): Promise<Entry> {
  const e = await db.prepare("select * from entries where id = ?1").bind(id).first<Entry>();
  if (!e) throw new HttpError(404, "Entry not found");
  return e;
}

export async function updateEntry(db: D1Database, id: number, patch: Partial<NewEntry>): Promise<Entry> {
  await getEntry(db, id);
  const cols = ["date", "name", "brand", "description", "serving", "servings", "kcal", "protein_g", "carbs_g", "fat_g", "note", ...EXTRA_FIELDS] as const;
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const c of cols) {
    if (patch[c] !== undefined) {
      values.push(patch[c]);
      sets.push(`${c} = ?${values.length}`);
    }
  }
  if (sets.length) {
    values.push(id);
    await db.prepare(`update entries set ${sets.join(", ")} where id = ?${values.length}`).bind(...values).run();
  }
  return getEntry(db, id);
}

export async function deleteEntry(db: D1Database, id: number) {
  await getEntry(db, id);
  await db.prepare("delete from entries where id = ?1").bind(id).run();
}

async function entriesByIds(db: D1Database, ids: number[]): Promise<Entry[]> {
  const found: Entry[] = [];
  for (const part of chunks(ids)) {
    const { results } = await db.prepare(`select * from entries where id in (${marks(part.length)}) order by id`).bind(...part).all<Entry>();
    found.push(...results);
  }
  if (found.length !== ids.length) throw new HttpError(404, "Some of those entries no longer exist");
  return found.sort((a, b) => a.id - b.id);
}

/** Copies entries onto every given date (any date, past or future). Returns how many entries were created. */
export async function copyEntries(db: D1Database, ids: number[], dates: string[]): Promise<number> {
  const source = await entriesByIds(db, ids);
  const insert = db.prepare(
    `insert into entries (date, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, note, photo_id, created_at, brand, description, sodium_mg, sugar_g)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)`,
  );
  const stamp = now();
  const statements = dates.flatMap((date) =>
    source.map((e) => insert.bind(date, e.food_id, e.name, e.serving, e.servings, e.kcal, e.protein_g, e.carbs_g, e.fat_g, e.note, e.photo_id, stamp, e.brand, e.description, e.sodium_mg ?? null, e.sugar_g ?? null)),
  );
  await runBatched(db, statements);
  return statements.length;
}

/** Moves entries to one date. */
export async function moveEntries(db: D1Database, ids: number[], date: string): Promise<number> {
  await entriesByIds(db, ids);
  const statements: D1PreparedStatement[] = [];
  for (const part of chunks(ids)) {
    statements.push(db.prepare(`update entries set date = ?1 where id in (${part.map((_, i) => `?${i + 2}`).join(", ")})`).bind(date, ...part));
  }
  await runBatched(db, statements);
  return ids.length;
}

export async function dailyCsv(db: D1Database, from: string, to: string): Promise<string> {
  const days = await listDays(db, from, to);
  const lines = ["Date,Calories,Protein (g),Carbs (g),Fat (g)"];
  for (const d of days) lines.push([d.date, d.kcal, d.protein_g, d.carbs_g, d.fat_g].join(","));
  return lines.join("\n") + "\n";
}
