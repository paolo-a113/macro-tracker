import type { NewWorkout, Workout } from "../src/types.ts";

const COLUMNS = "id, date, start, type, minutes, distance_mi, kcal, source";
const isGarmin = (source: string) => /connect|garmin/i.test(source);

export async function workoutsOn(db: D1Database, date: string): Promise<Workout[]> {
  const { results } = await db.prepare(`select ${COLUMNS} from workouts where date = ?1 and deleted = 0 order by start, id`).bind(date).all<Workout>();
  return results;
}

const insert = (db: D1Database, w: NewWorkout, deleted = 0) =>
  db
    .prepare("insert or ignore into workouts (date, start, type, minutes, distance_mi, kcal, source, deleted) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)")
    .bind(w.date, w.start, w.type, w.minutes, w.distance_mi, w.kcal, w.source, deleted);

export async function addWorkout(db: D1Database, w: NewWorkout): Promise<Workout> {
  const { meta } = await insert(db, w).run();
  return (await db.prepare(`select ${COLUMNS} from workouts where id = ?1`).bind(meta.last_row_id).first<Workout>())!;
}

export async function updateWorkout(db: D1Database, id: number, patch: Partial<Pick<Workout, "type" | "kcal" | "minutes">>): Promise<boolean> {
  const cols = (["type", "kcal", "minutes"] as const).filter((c) => patch[c] !== undefined);
  if (!cols.length) return true;
  const { meta } = await db
    .prepare(`update workouts set ${cols.map((c, i) => `${c} = ?${i + 1}`).join(", ")} where id = ?${cols.length + 1} and deleted = 0`)
    .bind(...cols.map((c) => patch[c]), id)
    .run();
  return meta.changes > 0;
}

export async function deleteWorkout(db: D1Database, id: number) {
  await db.prepare("update workouts set deleted = 1 where id = ?1").bind(id).run();
}

interface Stored {
  id: number;
  date: string;
  start: string | null;
  kcal: number;
  source: string;
  deleted: number;
}

/**
 * Decides what an import changes. Garmin wins: on days it recorded something, other apps' workouts are copies. A
 * workout typed in by hand is replaced by an imported one that day with about the same calories.
 */
export function planImport(incoming: NewWorkout[], stored: Stored[]) {
  const known = new Set(stored.map((s) => s.start).filter(Boolean));
  const garminDays = new Set([...incoming, ...stored].filter((w) => w.start && isGarmin(w.source)).map((w) => w.date));
  const fresh: NewWorkout[] = [];
  for (const w of incoming) {
    if (!w.start || known.has(w.start)) continue;
    known.add(w.start);
    if (garminDays.has(w.date) && !isGarmin(w.source)) continue;
    fresh.push(w);
  }
  const remove = new Set(stored.filter((s) => s.start && !s.deleted && !isGarmin(s.source) && garminDays.has(s.date)).map((s) => s.id));
  const replaced: number[] = [];
  for (const w of fresh) {
    const typed = stored
      .filter((s) => !s.start && !s.deleted && s.date === w.date && !replaced.includes(s.id) && Math.abs(s.kcal - w.kcal) <= 0.35 * w.kcal)
      .sort((a, b) => Math.abs(a.kcal - w.kcal) - Math.abs(b.kcal - w.kcal))[0];
    if (typed) replaced.push(typed.id);
  }
  return { add: fresh, remove: [...remove], replaced };
}

export async function importWorkouts(db: D1Database, incoming: NewWorkout[]) {
  const { results } = await db.prepare("select id, date, start, kcal, source, deleted from workouts").all<Stored>();
  const plan = planImport(incoming, results);
  const statements = [...plan.add.map((w) => insert(db, w)), ...[...plan.remove, ...plan.replaced].map((id) => db.prepare("update workouts set deleted = 1 where id = ?1").bind(id))];
  for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
  return { found: incoming.length, added: plan.add.length, days: new Set(plan.add.map((w) => w.date)).size, replaced: plan.replaced.length };
}
