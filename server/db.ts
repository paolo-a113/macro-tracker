import { MACRO_FIELDS } from "../src/types.ts";
import type { DayData, DaySummary, Entry, Food, Macros, Meal, NewFood } from "../src/types.ts";
import { HttpError, round } from "./http.ts";
import { rankFoods } from "./rank.ts";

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

export async function targetsFor(db: D1Database, date: string): Promise<Macros | null> {
  return db
    .prepare("select kcal, protein_g, carbs_g, fat_g from targets where effective_from <= ?1 order by effective_from desc limit 1")
    .bind(date)
    .first<Macros>();
}

export async function setTargets(db: D1Database, effectiveFrom: string, m: Macros) {
  await db
    .prepare(
      `insert into targets (effective_from, kcal, protein_g, carbs_g, fat_g) values (?1, ?2, ?3, ?4, ?5)
       on conflict(effective_from) do update set kcal = excluded.kcal, protein_g = excluded.protein_g,
         carbs_g = excluded.carbs_g, fat_g = excluded.fat_g`,
    )
    .bind(effectiveFrom, m.kcal, m.protein_g, m.carbs_g, m.fat_g)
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

export async function getDay(db: D1Database, date: string): Promise<DayData> {
  const [entries, targets] = await Promise.all([
    db.prepare("select * from entries where date = ?1 order by id").bind(date).all<Entry>(),
    targetsFor(db, date),
  ]);
  return { date, entries: entries.results, totals: sumEntries(entries.results), targets };
}

export async function listDays(db: D1Database, from: string, to: string): Promise<DaySummary[]> {
  const { results } = await db
    .prepare(
      `select date,
         round(sum(kcal * servings), 1) as kcal, round(sum(protein_g * servings), 1) as protein_g,
         round(sum(carbs_g * servings), 1) as carbs_g, round(sum(fat_g * servings), 1) as fat_g
       from entries where date >= ?1 and date <= ?2 group by date order by date`,
    )
    .bind(from, to)
    .all<DaySummary>();
  return results;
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
  if (same) return same;

  const row = await db
    .prepare(
      `insert into foods (name, brand, serving, kcal, protein_g, carbs_g, fat_g, barcode, source, created_at)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) returning *`,
    )
    .bind(f.name, brand, serving, f.kcal, f.protein_g, f.carbs_g, f.fat_g, f.barcode ?? null, source, now())
    .first<Food>();
  return row!;
}

export async function updateFood(db: D1Database, id: number, patch: Partial<NewFood>): Promise<Food> {
  await getFood(db, id);
  const cols = ["name", "brand", "serving", "kcal", "protein_g", "carbs_g", "fat_g", "barcode"] as const;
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
    await db.prepare(`update foods set ${sets.join(", ")} where id = ?${values.length}`).bind(...values).run();
  }
  return getFood(db, id);
}

export async function archiveFood(db: D1Database, id: number) {
  await getFood(db, id);
  await db.prepare("update foods set archived = 1 where id = ?1").bind(id).run();
}

export async function searchFoods(db: D1Database, q: string, meal?: Meal): Promise<Food[]> {
  const [{ results: foods }, mealRows] = await Promise.all([
    db.prepare("select * from foods where archived = 0 limit 5000").all<Food>(),
    meal
      ? db
          .prepare("select food_id, count(*) as n from entries where meal = ?1 and food_id is not null group by food_id")
          .bind(meal)
          .all<{ food_id: number; n: number }>()
      : Promise.resolve({ results: [] as { food_id: number; n: number }[] }),
  ]);
  const mealCounts = new Map(mealRows.results.map((r) => [r.food_id, r.n]));
  return rankFoods(foods, q, { mealCounts });
}

async function touchFood(db: D1Database, id: number) {
  await db.prepare("update foods set use_count = use_count + 1, last_used = ?2 where id = ?1").bind(id, now()).run();
}

// ---------- entries ----------

export interface NewEntry extends Macros {
  date: string;
  meal: Meal;
  food_id: number | null;
  name: string;
  serving: string;
  servings: number;
}

export async function addEntry(db: D1Database, e: NewEntry): Promise<Entry> {
  const row = await db
    .prepare(
      `insert into entries (date, meal, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, created_at)
       values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) returning *`,
    )
    .bind(e.date, e.meal, e.food_id, e.name, e.serving, e.servings, e.kcal, e.protein_g, e.carbs_g, e.fat_g, now())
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
  const cols = ["date", "meal", "name", "serving", "servings", "kcal", "protein_g", "carbs_g", "fat_g"] as const;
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
export async function copyEntries(db: D1Database, ids: number[], dates: string[], mealOverride?: Meal): Promise<number> {
  const source = await entriesByIds(db, ids);
  const insert = db.prepare(
    `insert into entries (date, meal, food_id, name, serving, servings, kcal, protein_g, carbs_g, fat_g, created_at)
     values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`,
  );
  const stamp = now();
  const statements = dates.flatMap((date) =>
    source.map((e) =>
      insert.bind(date, mealOverride ?? e.meal, e.food_id, e.name, e.serving, e.servings, e.kcal, e.protein_g, e.carbs_g, e.fat_g, stamp),
    ),
  );
  await runBatched(db, statements);
  return statements.length;
}

/** Moves entries to one date (and optionally a different meal). */
export async function moveEntries(db: D1Database, ids: number[], date: string, mealOverride?: Meal): Promise<number> {
  await entriesByIds(db, ids);
  const statements: D1PreparedStatement[] = [];
  for (const part of chunks(ids)) {
    const sql = mealOverride
      ? `update entries set date = ?1, meal = ?2 where id in (${part.map((_, i) => `?${i + 3}`).join(", ")})`
      : `update entries set date = ?1 where id in (${part.map((_, i) => `?${i + 2}`).join(", ")})`;
    statements.push(db.prepare(sql).bind(date, ...(mealOverride ? [mealOverride] : []), ...part));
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
