import { isAuthed, login, logout } from "./auth.ts";
import * as store from "./db.ts";
import type { Env } from "./env.ts";
import { HttpError, body, date, ids, json, macros, meal, num, str } from "./http.ts";
import type { Macros, NewFood } from "../src/types.ts";

export type { Env };

const MAX_RANGE_DAYS = 400;

function range(url: URL) {
  const from = date(url.searchParams.get("from"), "from");
  const to = date(url.searchParams.get("to"), "to");
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days < 0 || days > MAX_RANGE_DAYS) throw new HttpError(400, `Date range must be 0 to ${MAX_RANGE_DAYS} days`);
  return { from, to };
}

function foodFields(raw: any, partial: boolean): Partial<NewFood> {
  const out: Partial<NewFood> = { ...macros(raw, partial) };
  if (!partial || raw.name !== undefined) out.name = str(raw.name, "name", { required: true });
  if (raw.brand !== undefined) out.brand = str(raw.brand, "brand");
  if (raw.serving !== undefined) out.serving = str(raw.serving, "serving", { max: 100 });
  if (raw.barcode !== undefined) out.barcode = raw.barcode ? str(raw.barcode, "barcode", { max: 32 }) : null;
  return out;
}

async function createEntry(db: D1Database, raw: any) {
  const entryDate = date(raw.date);
  const entryMeal = meal(raw.meal);
  const servings = num(raw.servings ?? 1, "servings", { min: 0.01, max: 1000 });

  if (raw.food_id !== undefined && raw.food_id !== null) {
    const food = await store.getFood(db, num(raw.food_id, "food_id", { min: 1 }));
    return store.addEntry(db, {
      date: entryDate,
      meal: entryMeal,
      food_id: food.id,
      name: food.brand ? `${food.name} (${food.brand})` : food.name,
      serving: food.serving,
      servings,
      kcal: food.kcal,
      protein_g: food.protein_g,
      carbs_g: food.carbs_g,
      fat_g: food.fat_g,
    });
  }

  const f = foodFields(raw.food ?? {}, false) as NewFood;
  const saved = raw.save !== false ? await store.createFood(db, f) : null;
  return store.addEntry(db, {
    date: entryDate,
    meal: entryMeal,
    food_id: saved?.id ?? null,
    name: f.brand ? `${f.name} (${f.brand})` : f.name,
    serving: f.serving ?? "",
    servings,
    kcal: f.kcal,
    protein_g: f.protein_g,
    carbs_g: f.carbs_g,
    fat_g: f.fat_g,
  });
}

async function handle(req: Request, env: Env, url: URL): Promise<Response> {
  const { method } = req;
  const path = url.pathname;
  const db = env.DB;

  if (method === "POST" && path === "/api/login") return login(req, env);
  if (method === "POST" && path === "/api/logout") return logout(req, env);
  if (method === "GET" && path === "/api/session") return json(200, { authed: await isAuthed(req, env) });

  if (!(await isAuthed(req, env))) return json(401, { error: "Sign in required" });

  let m: RegExpMatchArray | null;

  if (method === "GET" && (m = path.match(/^\/api\/day\/([^/]+)$/))) return json(200, await store.getDay(db, date(m[1])));
  if (method === "GET" && path === "/api/days") {
    const { from, to } = range(url);
    return json(200, await store.listDays(db, from, to));
  }

  if (method === "POST" && path === "/api/entries") return json(201, await createEntry(db, await body(req)));

  if (method === "POST" && path === "/api/entries/copy") {
    const b = await body(req);
    const dates = [...new Set((Array.isArray(b.dates) ? b.dates : []).map((d: unknown) => date(d, "dates[]")))] as string[];
    if (dates.length === 0 || dates.length > 60) throw new HttpError(400, "dates must list 1 to 60 dates");
    const created = await store.copyEntries(db, ids(b.ids), dates, b.meal ? meal(b.meal) : undefined);
    return json(200, { created });
  }
  if (method === "POST" && path === "/api/entries/move") {
    const b = await body(req);
    const moved = await store.moveEntries(db, ids(b.ids), date(b.date), b.meal ? meal(b.meal) : undefined);
    return json(200, { moved });
  }

  if ((m = path.match(/^\/api\/entries\/(\d+)$/))) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body(req);
      const patch: Record<string, unknown> = { ...macros(b, true) };
      if (b.date !== undefined) patch.date = date(b.date);
      if (b.meal !== undefined) patch.meal = meal(b.meal);
      if (b.name !== undefined) patch.name = str(b.name, "name", { required: true });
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
    const mealParam = url.searchParams.get("meal");
    return json(200, await store.searchFoods(db, url.searchParams.get("q") ?? "", mealParam ? meal(mealParam) : undefined));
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
    const t = macros(b, false) as Macros;
    await store.setTargets(db, date(b.effective_from, "effective_from"), t);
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
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return json(404, { error: "Not found" });
    try {
      return await handle(req, env, url);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      console.error(err);
      return json(500, { error: "Something went wrong" });
    }
  },
} satisfies ExportedHandler<Env>;
