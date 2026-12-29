import { Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../api.ts";
import { fmt } from "../format.ts";
import type { Entry } from "../types.ts";
import { FoodForm, Stepper, parseFood, toValues } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import { Sheet } from "./Sheet.tsx";

export function EntrySheet(props: { entry: Entry; onClose: () => void; onChanged: () => void }) {
  const e = props.entry;
  const [servings, setServings] = useState(String(e.servings));
  const [note, setNote] = useState(e.note);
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
    const patch: Record<string, unknown> = { servings: n, note, date };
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
    <Sheet
      title={e.name}
      onClose={props.onClose}
      footer={
        <>
          {error && <p className="error">{error}</p>}
          <div className="footrow">
            <button className="danger" aria-label="Delete entry" disabled={busy} onClick={remove}>
              <Trash2 />
            </button>
            <button className="primary" disabled={busy} onClick={save}>
              Save
            </button>
          </div>
        </>
      }
    >
      <div className="form">
        {!e.photo_id && <FoodSprite foodId={e.food_id} spriteId={e.sprite_id} big />}
        {e.photo_id && <img className="ephoto" src={`/api/photos/${e.photo_id}`} alt="" onError={(ev) => (ev.currentTarget.style.display = "none")} />}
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
          Note (optional)
          <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="pre-workout, shared, anything…" maxLength={200} />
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

      </div>
    </Sheet>
  );
}
