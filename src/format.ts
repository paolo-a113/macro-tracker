import type { Entry, Macros } from "./types.ts";

export const fmt = (n: number, places = 0) => {
  const f = 10 ** places;
  return String(Math.round(n * f) / f);
};

export const entryMacros = (e: Entry): Macros => ({
  kcal: e.kcal * e.servings,
  protein_g: e.protein_g * e.servings,
  carbs_g: e.carbs_g * e.servings,
  fat_g: e.fat_g * e.servings,
});

export const sum = (items: Macros[]): Macros =>
  items.reduce(
    (t, m) => ({ kcal: t.kcal + m.kcal, protein_g: t.protein_g + m.protein_g, carbs_g: t.carbs_g + m.carbs_g, fat_g: t.fat_g + m.fat_g }),
    { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  );
