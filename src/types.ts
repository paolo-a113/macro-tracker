export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** Tracked on the side, per serving like the macros. Missing or null means unknown, not zero. */
export interface Extras {
  sodium_mg?: number | null;
  sugar_g?: number | null;
}

export const EXTRA_FIELDS = ["sodium_mg", "sugar_g"] as const;

export interface Food extends Macros, Extras {
  id: number;
  name: string;
  brand: string;
  serving: string;
  barcode: string | null;
  source: string;
  use_count: number;
  last_used: string | null;
  /** What the user wrote about it, in their words. */
  description: string;
  /** Visible description used to draw it. */
  look: string | null;
  /** Its picture, once drawn. */
  sprite_id: string | null;
}

/** A logged item. Macros are per serving and frozen at log time. */
export interface Entry extends Macros, Extras {
  id: number;
  date: string;
  food_id: number | null;
  name: string;
  brand: string;
  description: string;
  serving: string;
  servings: number;
  /** Free text, never required: "pre-workout", "shared", anything. */
  note: string;
  /** A photo taken while logging; deleted after 30 days, so it may be gone. */
  photo_id: string | null;
  /** The linked food's illustration, once drawn. */
  sprite_id?: string | null;
}

/** A day's targets. Calories have an optional max above the goal; up to it is only "a little over". */
export interface Targets extends Macros {
  kcal_max: number | null;
  sodium_max?: number | null;
  sugar_max?: number | null;
  creatine_min?: number | null;
  /** How much of a workout's calories are added to the day, in percent. */
  workout_pct?: number | null;
  /** What the goal and max are worked out from. */
  bmr?: number | null;
  activity?: number | null;
  deficit_goal?: number | null;
  deficit_min?: number | null;
  mode?: "cut" | "recomp" | null;
  /** Recomp only: how far under the goal is still green, and how far over is still yellow. */
  recomp_deficit?: number | null;
  recomp_surplus?: number | null;
}

export interface NewWorkout {
  date: string;
  /** When it started, as the export wrote it; null for one typed in. */
  start: string | null;
  type: string;
  minutes: number | null;
  distance_mi: number | null;
  /** Active calories: burned on top of resting. */
  kcal: number;
  source: string;
}

export interface Workout extends NewWorkout {
  id: number;
}

/** A day's side totals. "partial" means some food that day has no number, so the total is a floor. */
export interface Trackers {
  sodium_mg: number;
  sodium_partial: boolean;
  sugar_g: number;
  sugar_partial: boolean;
  creatine_g: number;
}

export interface DayData {
  date: string;
  entries: Entry[];
  totals: Macros;
  targets: Targets | null;
  trackers: Trackers;
  workouts: Workout[];
  /** Calories the workouts added; the targets above already include them. */
  bonus: number;
}

export interface DaySummary extends Macros {
  date: string;
  /** The calorie goal and max in force that day, if set. */
  limit: number | null;
  max: number | null;
  /** In recomp, eating less than this is short of the goal. */
  floor: number | null;
  workout: boolean;
  /** False for a day with a workout and nothing eaten, which is only listed when asked for. */
  food: boolean;
}

export interface NewFood extends Macros, Extras {
  name: string;
  brand?: string;
  serving?: string;
  barcode?: string | null;
  description?: string;
  look?: string | null;
  sprite_id?: string | null;
}

export const EMPTY_MACROS: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

export const MACRO_FIELDS = ["kcal", "protein_g", "carbs_g", "fat_g"] as const;

/** Where a logged item's numbers came from. */
export type Source = "library" | "label" | "barcode" | "estimate" | "manual";

/** One proposed item in the review step, before anything is logged. Macros are per serving. */
export interface ParsedItem extends Macros, Extras {
  name: string;
  brand: string;
  serving: string;
  servings: number;
  source: Source;
  food_id: number | null;
  barcode: string | null;
  /** What the AI assumed ("~150 g cooked rice"), so an estimate can be judged at a glance. */
  assumptions: string;
  sprite_id?: string | null;
  /** The user's own words for this item. */
  description: string;
  /** What it looks like, including details such as "no whipped cream". */
  look?: string;
  /** Set when the numbers look inconsistent. */
  warning: string;
}

export interface ParseResult {
  items: ParsedItem[];
  message: string;
  photo_ids: string[];
}
