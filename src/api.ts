import type { DayData, DaySummary, Entry, Food, Macros, Meal, NewFood } from "./types.ts";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (res.status === 401 && path !== "/api/login") {
    window.dispatchEvent(new Event("signed-out"));
    throw new Error("Sign in required");
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(json.error ?? res.statusText);
  return json as T;
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export interface EntryInput {
  date: string;
  meal: Meal;
  servings: number;
  food_id?: number;
  food?: NewFood;
  save?: boolean;
}

export const api = {
  session: () => request<{ authed: boolean }>("/api/session"),
  login: (passcode: string) => request("/api/login", send("POST", { passcode })),
  logout: () => request("/api/logout", send("POST")),

  day: (date: string) => request<DayData>(`/api/day/${date}`),
  days: (from: string, to: string) => request<DaySummary[]>(`/api/days?from=${from}&to=${to}`),

  addEntry: (input: EntryInput) => request<Entry>("/api/entries", send("POST", input)),
  updateEntry: (id: number, patch: Partial<Entry>) => request<Entry>(`/api/entries/${id}`, send("PATCH", patch)),
  deleteEntry: (id: number) => request(`/api/entries/${id}`, send("DELETE")),
  copy: (ids: number[], dates: string[], meal?: Meal) => request<{ created: number }>("/api/entries/copy", send("POST", { ids, dates, meal })),
  move: (ids: number[], date: string, meal?: Meal) => request<{ moved: number }>("/api/entries/move", send("POST", { ids, date, meal })),

  foods: (q: string, meal?: Meal) => request<Food[]>(`/api/foods?q=${encodeURIComponent(q)}${meal ? `&meal=${meal}` : ""}`),
  createFood: (f: NewFood) => request<Food>("/api/foods", send("POST", f)),
  updateFood: (id: number, f: Partial<NewFood>) => request<Food>(`/api/foods/${id}`, send("PATCH", f)),
  deleteFood: (id: number) => request(`/api/foods/${id}`, send("DELETE")),

  targets: (date: string) => request<{ current: Macros | null; history: (Macros & { effective_from: string })[] }>(`/api/targets?date=${date}`),
  setTargets: (effective_from: string, m: Macros) => request("/api/targets", send("PUT", { effective_from, ...m })),
};
