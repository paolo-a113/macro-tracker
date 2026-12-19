import { useState } from "react";
import { api } from "../api.ts";
import { fmt } from "../format.ts";
import { MEALS } from "../types.ts";
import type { Entry, Meal } from "../types.ts";
import { FoodForm, Stepper, parseFood, toValues } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { Sheet } from "./Sheet.tsx";

export function EntrySheet(props: { entry: Entry; onClose: () => void; onChanged: () => void }) {
  const e = props.entry;
  const [servings, setServings] = useState(String(e.servings));
  const [meal, setMeal] = useState<Meal>(e.meal);
  const [date, setDate] = useState(e.date);
  const [editMacros, setEditMacros] = useState(false);
  const [values, setValues] = useState<FoodValues>(toValues(e));
  const [alsoFood, setAlsoFood] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const n = Number(servings);
    if (!Number.isFinite(n) || n <= 0) return setError("Servings must be more than 0.");
    if (!date) return setError("Pick a date.");
    const patch: Record<string, unknown> = { servings: n, meal, date };
    let food = null;
    if (editMacros) {
      const parsed = parseFood(values);
      if (typeof parsed === "string") return setError(parsed);
      Object.assign(patch, { name: parsed.name, serving: parsed.serving ?? "", kcal: parsed.kcal, protein_g: parsed.protein_g, carbs_g: parsed.carbs_g, fat_g: parsed.fat_g });
      food = parsed;
    }
    setBusy(true);
    try {
      await api.updateEntry(e.id, patch);
      if (food && alsoFood && e.food_id) await api.updateFood(e.food_id, food);
      props.onChanged();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.deleteEntry(e.id);
      props.onChanged();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
      setBusy(false);
    }
  }

  const n = Number(servings);
  return (
    <Sheet title={e.name} onClose={props.onClose}>
      <div className="form">
        <label>
          Servings{e.serving ? ` of ${e.serving}` : ""}
          <Stepper value={servings} onChange={setServings} />
        </label>
        {Number.isFinite(n) && n > 0 && (
          <p className="big-line">
            {fmt(e.kcal * n)} kcal <span className="muted">· P {fmt(e.protein_g * n, 1)} · C {fmt(e.carbs_g * n, 1)} · F {fmt(e.fat_g * n, 1)}</span>
          </p>
        )}
        <label>
          Meal
          <select value={meal} onChange={(ev) => setMeal(ev.target.value as Meal)}>
            {MEALS.map((m) => (
              <option key={m} value={m}>
                {m[0].toUpperCase() + m.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Day
          <input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
        </label>

        {!editMacros ? (
          <button className="link" onClick={() => setEditMacros(true)}>
            Macros wrong? Fix them
          </button>
        ) : (
          <>
            <FoodForm values={values} onChange={setValues} />
            {e.food_id && (
              <label className="check">
                <input type="checkbox" checked={alsoFood} onChange={(ev) => setAlsoFood(ev.target.checked)} />
                Also fix it in My foods for next time
              </label>
            )}
          </>
        )}

        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy} onClick={save}>
          Save
        </button>
        <button className="danger" disabled={busy} onClick={remove}>
          Delete entry
        </button>
      </div>
    </Sheet>
  );
}
