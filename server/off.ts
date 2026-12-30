import type { Env } from "./env.ts";

export interface OffFood {
  name: string;
  brand: string;
  serving: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  barcode: string;
  sodium_mg: number | null;
  sugar_g: number | null;
}

const DEFAULT_BASE = "https://world.openfoodfacts.org";
const round1 = (n: number) => Math.round(n * 10) / 10;

export const isBarcode = (code: string) => /^\d{8}$|^\d{12,14}$/.test(code);

/** UPC-A is an EAN-13 with a leading zero, and databases are inconsistent about which they store. */
export function barcodeVariants(code: string): string[] {
  if (code.length === 12) return [code, "0" + code];
  if (code.length === 13 && code.startsWith("0")) return [code, code.slice(1)];
  return [code];
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Converts an Open Food Facts product into per-serving macros. Returns null when there are no usable calories. */
export function fromOff(code: string, json: any): OffFood | null {
  if (json?.status !== 1 || !json.product) return null;
  const p = json.product;
  const n = p.nutriments ?? {};

  const kcalServing = num(n["energy-kcal_serving"]);
  const kcal100 = num(n["energy-kcal_100g"]) ?? (num(n["energy_100g"]) !== undefined ? num(n["energy_100g"])! / 4.184 : undefined);

  let serving: string;
  let side = { sodium_mg: null as number | null, sugar_g: null as number | null };
  // Open Food Facts gives both in grams.
  const extra = (per: string, f: number) => {
    const [salt, sugars] = [num(n[`sodium_${per}`]), num(n[`sugars_${per}`])];
    return { sodium_mg: salt === undefined ? null : Math.round(salt * 1000 * f), sugar_g: sugars === undefined ? null : round1(sugars * f) };
  };
  let m: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  if (kcalServing !== undefined) {
    serving = String(p.serving_size ?? "").trim() || "1 serving";
    side = extra("serving", 1);
    m = {
      kcal: kcalServing,
      protein_g: num(n["proteins_serving"]) ?? 0,
      carbs_g: num(n["carbohydrates_serving"]) ?? 0,
      fat_g: num(n["fat_serving"]) ?? 0,
    };
  } else if (kcal100 !== undefined) {
    const grams = num(p.serving_quantity);
    const f = grams && grams > 0 && grams <= 2000 ? grams / 100 : 1;
    side = extra("100g", f);
    serving = f === 1 ? "100 g" : String(p.serving_size ?? "").trim() || `${grams} g`;
    m = {
      kcal: kcal100 * f,
      protein_g: (num(n["proteins_100g"]) ?? 0) * f,
      carbs_g: (num(n["carbohydrates_100g"]) ?? 0) * f,
      fat_g: (num(n["fat_100g"]) ?? 0) * f,
    };
  } else {
    return null;
  }
  if (m.kcal > 5000) return null;

  const name = String(p.product_name ?? p.generic_name ?? "").trim().slice(0, 120) || "Unknown product";
  const brand = String(p.brands ?? "").split(",")[0].trim().slice(0, 60);
  return { name, brand, serving: serving.slice(0, 100), kcal: round1(m.kcal), protein_g: round1(m.protein_g), carbs_g: round1(m.carbs_g), fat_g: round1(m.fat_g), barcode: code, ...side };
}

export async function lookupBarcode(env: Env, code: string): Promise<OffFood | null> {
  const base = (env.OFF_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
  for (const variant of barcodeVariants(code)) {
    try {
      const res = await fetch(`${base}/api/v2/product/${variant}.json?fields=product_name,generic_name,brands,serving_size,serving_quantity,nutriments`, {
        headers: { "user-agent": "MacroTracker/1.0 (personal use)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      const food = fromOff(code, await res.json());
      if (food) return food;
    } catch {
      // Network trouble is treated like "not found"; the caller tells the user to snap the label instead.
    }
  }
  return null;
}
