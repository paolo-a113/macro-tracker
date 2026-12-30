import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../api.ts";
import { todayStr } from "../dates.ts";
import { fmt } from "../format.ts";
import type { Entry } from "../types.ts";
import { DateField } from "./Calendar.tsx";
import { FoodForm, Stepper, parseFood, toValues } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import { Pcf } from "./Macros.tsx";
import { Sheet } from "./Sheet.tsx";

export function EntrySheet(props: { entry: Entry; onClose: () => void; onChanged: () => void; onLoggedToday: () => void }) {
  const e = props.entry;
  const [servings, setServings] = useState(String(e.servings));
  const [note, setNote] = useState(e.note);
  const [date, setDate] = useState(e.date);
  const [values, setValues] = useState<FoodValues>(toValues(e));
  const [alsoFood, setAlsoFood] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const original = toValues(e);
  const foodChanged = (Object.keys(original) as (keyof FoodValues)[]).some((k) => values[k].trim() !== original[k]);

  async function save() {
    const n = Number(servings);
    if (!Number.isFinite(n) || n <= 0) return setError("Servings must be more than 0.");
    const food = parseFood(values);
    if (typeof food === "string") return setError(food);
    setBusy(true);
    try {
      await api.updateEntry(e.id, { ...food, servings: n, note, date } as Partial<Entry>);
      if (foodChanged && alsoFood && e.food_id) await api.updateFood(e.food_id, food);
      props.onChanged();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setBusy(false);
    }
  }

  /** Logs what is on screen under today, leaving this entry as it was. A note about that day stays with it. */
  async function logToday() {
    const n = Number(servings);
    if (!Number.isFinite(n) || n <= 0) return setError("Servings must be more than 0.");
    const food = parseFood(values);
    if (typeof food === "string") return setError(food);
    setBusy(true);
    try {
      await api.logAgain({ from: e.id, date: todayStr(), servings: n, note: note === e.note ? "" : note, food });
      props.onChanged();
      props.onLoggedToday();
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add it");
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
  const live = parseFood(values);
  return (
    <Sheet
      title="Edit food"
      onClose={props.onClose}
      footer={
        <>
          {foodChanged && e.food_id && (
            <label className="check">
              <input type="checkbox" checked={alsoFood} onChange={(ev) => setAlsoFood(ev.target.checked)} />
              Update in My foods too
            </label>
          )}
          {error && <p className="error">{error}</p>}
          <div className="footrow">
            <button className="danger" aria-label="Delete entry" disabled={busy} onClick={remove}>
              <Trash2 />
            </button>
            {e.date !== todayStr() && (
              <button className="secondary" disabled={busy} onClick={logToday}>
                <Plus /> Log today
              </button>
            )}
            <button className="primary" disabled={busy} onClick={save}>
              Save
            </button>
          </div>
        </>
      }
    >
      <div className="form">
        {e.photo_id && <img className="ephoto" src={`/api/photos/${e.photo_id}`} alt="" onError={(ev) => (ev.currentTarget.style.display = "none")} />}
        <div className="edit-top">
          <FoodSprite foodId={e.food_id} spriteId={e.sprite_id} big />
          <div className="amount">
            <label>
              Servings
              <Stepper value={servings} onChange={setServings} />
            </label>
            {Number.isFinite(n) && n > 0 && typeof live !== "string" && (
              <p className="big-line">
                {fmt(live.kcal * n)} kcal
                <span className="muted">
                  <Pcf p={live.protein_g * n} c={live.carbs_g * n} f={live.fat_g * n} />
                </span>
              </p>
            )}
          </div>
        </div>
        <FoodForm values={values} onChange={setValues} />
        <label>
          Note
          <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="pre-workout, shared, anything…" maxLength={200} />
        </label>
        <DateField label="Day" value={date} onChange={setDate} />
      </div>
    </Sheet>
  );
}
