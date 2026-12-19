import type { Food } from "../src/types.ts";

const DAY_MS = 86_400_000;

export interface RankContext {
  /** How many times each food was logged for the meal being searched (food id -> count). */
  mealCounts?: Map<number, number>;
  now?: number;
}

function score(food: Food, tokens: string[], query: string, ctx: RankContext): number {
  const now = ctx.now ?? Date.now();
  let s = Math.log(1 + food.use_count);
  if (food.last_used) {
    const days = Math.max(0, (now - Date.parse(food.last_used)) / DAY_MS);
    s += 2 / (1 + days / 7);
  }
  s += Math.min(ctx.mealCounts?.get(food.id) ?? 0, 5) * 0.4;

  if (query) {
    const name = food.name.toLowerCase();
    if (name === query) s += 4;
    else if (name.startsWith(query)) s += 3;
    const words = `${name} ${food.brand.toLowerCase()}`.split(/[^a-z0-9]+/);
    for (const t of tokens) if (words.some((w) => w.startsWith(t))) s += 1.5;
  }
  return s;
}

/** Your own foods, best first: what you eat often and recently (and for this meal) beats alphabetical. */
export function rankFoods(foods: Food[], q: string, ctx: RankContext = {}, limit = 40): Food[] {
  const query = q.trim().toLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean);
  const matches = foods.filter((f) => {
    const hay = `${f.name} ${f.brand}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  return matches
    .map((f) => ({ f, s: score(f, tokens, query, ctx) }))
    .sort((a, b) => b.s - a.s || a.f.name.localeCompare(b.f.name))
    .slice(0, limit)
    .map((x) => x.f);
}
