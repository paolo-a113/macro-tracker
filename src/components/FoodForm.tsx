import { Minus, Plus } from "lucide-react";
import type { NewFood } from "../types.ts";

export interface FoodValues {
  name: string;
  brand: string;
  serving: string;
  kcal: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
}

export const emptyFood: FoodValues = { name: "", brand: "", serving: "", kcal: "", protein_g: "", carbs_g: "", fat_g: "" };

export const toValues = (f: { name: string; brand?: string; serving?: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }): FoodValues => ({
  name: f.name,
  brand: f.brand ?? "",
  serving: f.serving ?? "",
  kcal: String(f.kcal),
  protein_g: String(f.protein_g),
  carbs_g: String(f.carbs_g),
  fat_g: String(f.fat_g),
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
  return { name, brand: v.brand.trim(), serving: v.serving.trim(), kcal: nums.kcal, protein_g: nums.protein_g, carbs_g: nums.carbs_g, fat_g: nums.fat_g };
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
            <input value={v.name} onChange={set("name")} placeholder="e.g. Chicken rice bowl" />
          </label>
          <div className="row2">
            <label>
              Brand (optional)
              <input value={v.brand} onChange={set("brand")} />
            </label>
            <label>
              Serving size
              <input value={v.serving} onChange={set("serving")} placeholder="1 bowl, 100 g…" />
            </label>
          </div>
        </>
      )}
      <p className="note">Macros per serving</p>
      <div className="row4">
        <label>
          Calories
          <input inputMode="decimal" value={v.kcal} onChange={set("kcal")} />
        </label>
        <label>
          Protein g
          <input inputMode="decimal" value={v.protein_g} onChange={set("protein_g")} />
        </label>
        <label>
          Carbs g
          <input inputMode="decimal" value={v.carbs_g} onChange={set("carbs_g")} />
        </label>
        <label>
          Fat g
          <input inputMode="decimal" value={v.fat_g} onChange={set("fat_g")} />
        </label>
      </div>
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
