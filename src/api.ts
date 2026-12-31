import type { DayData, DaySummary, Entry, Food, Macros, NewFood, ParsedItem, ParseResult, Targets, Workout, NewWorkout } from "./types.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error(navigator.onLine ? "Couldn't reach the app. Try again." : "You're offline. This will work again once you reconnect.");
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new ApiError(res.status, json.error ?? res.statusText);
  return json as T;
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export interface EntryInput {
  date: string;
  servings: number;
  note?: string;
  food_id?: number;
  food?: NewFood;
  save?: boolean;
}

export interface ParseRequest {
  text?: string;
  images?: string[];
  barcodes?: { code: string; image: number }[];
  previous?: ParsedItem[];
}

export const api = {
  config: () => request<{ ai: boolean; remaining: number; lat: number | null; lon: number | null }>("/api/config"),
  parse: (r: ParseRequest) => request<ParseResult>("/api/parse", send("POST", r)),
  log: (b: { date: string; items: ParsedItem[]; note?: string; photo_id?: string }) => request<{ entries: Entry[] }>("/api/log", send("POST", b)),

  day: (date: string) => request<DayData>(`/api/day/${date}`),
  /** `gymDays` includes days with a workout and no food, for the calendar's marks. */
  days: (from: string, to: string, gymDays = false) => request<DaySummary[]>(`/api/days?from=${from}&to=${to}${gymDays ? "&workouts" : ""}`),

  addWorkout: (w: { date: string; type: string; kcal: number; minutes: number | null }) => request<Workout>("/api/workouts", send("POST", w)),
  updateWorkout: (id: number, w: { type: string; kcal: number; minutes: number | null }) => request(`/api/workouts/${id}`, send("PATCH", w)),
  deleteWorkout: (id: number) => request(`/api/workouts/${id}`, send("DELETE")),
  importWorkouts: (workouts: NewWorkout[]) => request<{ found: number; added: number; days: number; replaced: number }>("/api/workouts/import", send("POST", { workouts })),
  setCreatine: (date: string, grams: number) => request(`/api/creatine/${date}`, send("PUT", { grams })),
  addEntry: (input: EntryInput) => request<Entry>("/api/entries", send("POST", input)),
  logAgain: (input: { from: number; date: string; servings: number; note: string; food: NewFood }) => request<Entry>("/api/entries", send("POST", input)),
  updateEntry: (id: number, patch: Partial<Entry>) => request<Entry>(`/api/entries/${id}`, send("PATCH", patch)),
  deleteEntry: (id: number) => request(`/api/entries/${id}`, send("DELETE")),
  copy: (ids: number[], dates: string[]) => request<{ created: number }>("/api/entries/copy", send("POST", { ids, dates })),
  move: (ids: number[], date: string) => request<{ moved: number }>("/api/entries/move", send("POST", { ids, date })),

  /** The best 40 matches, or with `all`, every one. */
  foods: (q: string, all = false) => request<Food[]>(`/api/foods?q=${encodeURIComponent(q)}${all ? "&all" : ""}`),
  /** Draws the food's picture if it has none (or again, on request). Null: someone else is already drawing it. */
  sprite: (id: number, again = false) => request<{ sprite_id: string | null }>(`/api/foods/${id}/sprite`, send("POST", { again })),
  createFood: (f: NewFood) => request<Food>("/api/foods", send("POST", f)),
  updateFood: (id: number, f: Partial<NewFood>) => request<Food>(`/api/foods/${id}`, send("PATCH", f)),
  deleteFood: (id: number) => request(`/api/foods/${id}`, send("DELETE")),

  targets: (date: string) => request<{ current: Targets | null; history: (Targets & { effective_from: string })[] }>(`/api/targets?date=${date}`),
  setTargets: (effective_from: string, m: Targets) => request("/api/targets", send("PUT", { effective_from, ...m })),
};
