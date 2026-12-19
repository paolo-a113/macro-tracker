import { MACRO_FIELDS } from "../src/types.ts";
import type { Macros } from "../src/types.ts";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function json(status: number, body: unknown, headers?: HeadersInit) {
  const h = new Headers(headers);
  h.set("cache-control", "no-store");
  return Response.json(body, { status, headers: h });
}

export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function date(v: unknown, label = "date"): string {
  if (!isDate(v)) throw new HttpError(400, `${label} must be a real date (YYYY-MM-DD)`);
  return v;
}

export function num(v: unknown, label: string, opts: { min?: number; max?: number } = {}): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  const { min = 0, max = 100_000 } = opts;
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${label} must be a number from ${min} to ${max}`);
  return n;
}

export function str(v: unknown, label: string, opts: { max?: number; required?: boolean } = {}): string {
  const { max = 200, required = false } = opts;
  if (v === undefined || v === null) {
    if (required) throw new HttpError(400, `${label} is required`);
    return "";
  }
  if (typeof v !== "string") throw new HttpError(400, `${label} must be text`);
  const s = v.trim();
  if (required && !s) throw new HttpError(400, `${label} is required`);
  if (s.length > max) throw new HttpError(400, `${label} is too long (max ${max} characters)`);
  return s;
}

export function macros(raw: any, partial = false): Partial<Macros> {
  const out: Partial<Macros> = {};
  for (const f of MACRO_FIELDS) {
    if (raw?.[f] === undefined || raw?.[f] === null || raw?.[f] === "") {
      if (!partial && f === "kcal") throw new HttpError(400, "kcal is required");
      if (!partial) out[f] = 0;
      continue;
    }
    out[f] = num(raw[f], f);
  }
  return out;
}

export function ids(v: unknown, max = 200): number[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > max) throw new HttpError(400, `ids must be a list of 1 to ${max} entries`);
  const out = v.map((x) => Number(x));
  if (out.some((x) => !Number.isInteger(x) || x <= 0)) throw new HttpError(400, "ids must be positive integers");
  return [...new Set(out)];
}

export async function body(req: Request): Promise<any> {
  try {
    const data = await req.json();
    if (data === null || typeof data !== "object") throw new Error();
    return data;
  } catch {
    throw new HttpError(400, "Request body must be a JSON object");
  }
}

/** Reads a JSON body but refuses anything over `maxBytes` (photos make these requests large). */
export async function bodyLimited(req: Request, maxBytes: number): Promise<any> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "That request is too large. Try fewer or smaller photos.");
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== "object") throw new Error();
    return data;
  } catch {
    throw new HttpError(400, "Request body must be a JSON object");
  }
}

export const round = (n: number, places = 1) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};
