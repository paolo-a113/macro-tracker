import { Minus, Plus } from "lucide-react";
import type { NewFood } from "../types.ts";
import { MacroIcon } from "./Macros.tsx";

export interface FoodValues {
  name: string;
  brand: string;
  serving: string;
  description: string;
  kcal: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
  sodium_mg: string;
  sugar_g: string;
}

export const emptyFood: FoodValues = { name: "", brand: "", serving: "", description: "", kcal: "", protein_g: "", carbs_g: "", fat_g: "", sodium_mg: "", sugar_g: "" };

export const toValues = (f: { name: string; brand?: string; serving?: string; description?: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; sodium_mg?: number | null; sugar_g?: number | null }): FoodValues => ({
  name: f.name,
  brand: f.brand ?? "",
  serving: f.serving ?? "",
  description: f.description ?? "",
  kcal: String(f.kcal),
  protein_g: String(f.protein_g),
  carbs_g: String(f.carbs_g),
  fat_g: String(f.fat_g),
  sodium_mg: String(f.sodium_mg ?? ""),
  sugar_g: String(f.sugar_g ?? ""),
});

/** Returns the food, or an error message to show the user. */
export function parseFood(v: FoodValues, opts: { nameRequired?: boolean } = {}): NewFood | string {
  const name = v.name.trim();
  if (opts.nameRequired !== false && !name) return "Give the food a name.";
  const nums: Record<string, number> = {};
  for (const [key, label, required] of [["kcal", "Calories", true], ["protein_g", "Protein", false], ["carbs_g", "Carbs", false], ["fat_g", "Fat", false]] as const) {
    const raw = v[key].trim();
    if (raw === "") {
      if (required) return `${label} is required.`;
      nums[key] = 0;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return `${label} must be a number, 0 or more.`;
    nums[key] = n;
  }
  // Empty stays unknown rather than becoming zero.
  const side: Record<string, number | null> = {};
  for (const [key, label] of [["sodium_mg", "Sodium"], ["sugar_g", "Sugar"]] as const) {
    const raw = v[key].trim();
    const n = raw === "" ? null : Number(raw);
    if (n !== null && (!Number.isFinite(n) || n < 0)) return `${label} must be a number, 0 or more.`;
    side[key] = n;
  }
  return { ...side, name, brand: v.brand.trim(), serving: v.serving.trim(), description: v.description.trim(), kcal: nums.kcal, protein_g: nums.protein_g, carbs_g: nums.carbs_g, fat_g: nums.fat_g };
}

export function FoodForm(props: { values: FoodValues; onChange: (v: FoodValues) => void; hideName?: boolean }) {
  const { values: v, onChange } = props;
  const set = (key: keyof FoodValues) => (e: { target: { value: string } }) => onChange({ ...v, [key]: e.target.value });
  return (
    <div className="form">
      {!props.hideName && (
        <>
          <label>
            Name
            <input value={v.name} onChange={set("name")} placeholder="e.g. Chicken rice bowl" maxLength={120} />
          </label>
          <div className="row2">
            <label>
              Brand
              <input value={v.brand} onChange={set("brand")} placeholder="Shop or maker" maxLength={60} />
            </label>
            <label>
              Serving size
              <input value={v.serving} onChange={set("serving")} placeholder="1 bowl" maxLength={100} />
            </label>
          </div>
        </>
      )}
      <div className="numbers">
        <label>
          <span>Calories</span>
          <input inputMode="decimal" value={v.kcal} onChange={set("kcal")} />
        </label>
        {(
          [
            ["protein_g", "Protein", "p"],
            ["carbs_g", "Carbs", "c"],
            ["fat_g", "Fat", "f"],
          ] as const
        ).map(([key, text, kind]) => (
          <label key={key}>
            <span>
              <MacroIcon kind={kind} /> {text}
            </span>
            <input inputMode="decimal" aria-label={`${text} g`} value={v[key]} onChange={set(key)} />
          </label>
        ))}
      </div>
      <div className="row2">
        <label>
          Sodium (mg)
          <input inputMode="decimal" aria-label="Sodium mg" value={v.sodium_mg} onChange={set("sodium_mg")} placeholder="unknown" />
        </label>
        <label>
          Sugar (g)
          <input inputMode="decimal" aria-label="Sugar g" value={v.sugar_g} onChange={set("sugar_g")} placeholder="unknown" />
        </label>
      </div>
      <p className="note">Per serving; protein, carbs and fat in grams.</p>
      {!props.hideName && (
        <label>
          Description
          <textarea aria-label="Description" rows={3} value={v.description} onChange={set("description")} placeholder="Ingredients, size, changes. The picture is drawn from this." maxLength={600} />
        </label>
      )}
    </div>
  );
}

export function Stepper(props: { value: string; onChange: (v: string) => void }) {
  const n = Number(props.value);
  const bump = (d: number) => props.onChange(String(Math.max(0.25, Math.round(((Number.isFinite(n) ? n : 1) + d) * 100) / 100)));
  return (
    <div className="stepper">
      <button type="button" onClick={() => bump(-0.5)} aria-label="Fewer servings">
        <Minus />
      </button>
      <input inputMode="decimal" value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-label="Servings" />
      <button type="button" onClick={() => bump(0.5)} aria-label="More servings">
        <Plus />
      </button>
    </div>
  );
}
