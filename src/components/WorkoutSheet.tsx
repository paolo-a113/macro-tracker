import { Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "../api.ts";
import { todayStr } from "../dates.ts";
import type { Workout } from "../types.ts";
import { Sheet } from "./Sheet.tsx";

/** Adds a workout by hand for same-day credit, or corrects one. */
export function WorkoutSheet(props: { date: string; workout?: Workout; onClose: () => void; onChanged: () => void }) {
  const w = props.workout;
  const [kcal, setKcal] = useState(w ? String(w.kcal) : "");
  const [type, setType] = useState(w?.type ?? "");
  const [minutes, setMinutes] = useState(String(w?.minutes ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    try {
      await job();
      props.onChanged();
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setBusy(false);
    }
  }

  function save() {
    const n = Number(kcal);
    const m = minutes.trim() === "" ? null : Number(minutes);
    if (!(n > 0)) return setError("Enter the calories burned.");
    if (m !== null && !(m >= 0)) return setError("Minutes must be a number.");
    const fields = { kcal: n, type: type.trim() || "Workout", minutes: m };
    void run(() => (w ? api.updateWorkout(w.id, fields) : api.addWorkout({ date: props.date, ...fields })));
  }

  return (
    <Sheet
      title={w ? "Edit workout" : "Add workout"}
      onClose={props.onClose}
      footer={
        <>
          {error && <p className="error">{error}</p>}
          <div className="footrow">
            {w && (
              <button className="danger" aria-label="Delete workout" disabled={busy} onClick={() => void run(() => api.deleteWorkout(w.id))}>
                <Trash2 />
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
        <label>
          Calories burned
          <input inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="active calories from your watch" />
        </label>
        <div className="row2">
          <label>
            Workout
            <input value={type} onChange={(e) => setType(e.target.value)} placeholder="Run, strength…" maxLength={60} />
          </label>
          <label>
            Minutes
            <input inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="optional" />
          </label>
        </div>
        {!w && props.date === todayStr() && <p className="note">Your next import replaces this with your watch's numbers.</p>}
      </div>
    </Sheet>
  );
}
