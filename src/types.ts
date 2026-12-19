export const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Meal = (typeof MEALS)[number];

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Food extends Macros {
  id: number;
  name: string;
  brand: string;
  serving: string;
  barcode: string | null;
  source: string;
  use_count: number;
  last_used: string | null;
}

/** A logged item. Macros are per serving and frozen at log time. */
export interface Entry extends Macros {
  id: number;
  date: string;
  meal: Meal;
  food_id: number | null;
  name: string;
  serving: string;
  servings: number;
}

export interface DayData {
  date: string;
  entries: Entry[];
  totals: Macros;
  targets: Macros | null;
}

export interface DaySummary extends Macros {
  date: string;
}

export interface NewFood extends Macros {
  name: string;
  brand?: string;
  serving?: string;
  barcode?: string | null;
}

export const EMPTY_MACROS: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

export const MACRO_FIELDS = ["kcal", "protein_g", "carbs_g", "fat_g"] as const;
