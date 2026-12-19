import { useState } from "react";
import { addDays, label, nextWeekdays, todayStr } from "../dates.ts";
import { MEALS } from "../types.ts";
import type { Meal } from "../types.ts";
import { Sheet } from "./Sheet.tsx";

export function DatesDialog(props: {
  mode: "copy" | "move";
  count: number;
  baseDate: string;
  onCancel: () => void;
  onConfirm: (dates: string[], meal?: Meal) => Promise<void>;
}) {
  const single = props.mode === "move";
  const [dates, setDates] = useState<string[]>([]);
  const [meal, setMeal] = useState<Meal | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const today = todayStr();
  const pick = (list: string[]) => setDates(single ? list.slice(0, 1) : [...new Set(list)].sort());
  const toggle = (d: string) => (dates.includes(d) ? setDates(dates.filter((x) => x !== d)) : pick([...dates, d]));

  const quick: [string, string[]][] = [
    ["Yesterday", [addDays(today, -1)]],
    ["Today", [today]],
    ["Tomorrow", [addDays(today, 1)]],
  ];
  if (!single) quick.push(["Next 5 weekdays", nextWeekdays(props.baseDate, 5)], ["Next 7 days", Array.from({ length: 7 }, (_, i) => addDays(props.baseDate, i + 1))]);

  async function go() {
    setBusy(true);
    try {
      await props.onConfirm(dates, meal || undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
      setBusy(false);
    }
  }

  const noun = `${props.count} ${props.count === 1 ? "item" : "items"}`;
  return (
    <Sheet title={`${single ? "Move" : "Copy"} ${noun} to…`} onClose={props.onCancel}>
      <div className="form">
        <p className="muted">Any day works, including past days.</p>
        <div className="chips">
          {quick.map(([text, list]) => (
            <button key={text} className="chip" onClick={() => (single ? pick(list) : pick([...dates, ...list]))}>
              {text}
            </button>
          ))}
        </div>
        <label>
          Pick a date
          <input type="date" value="" onChange={(e) => e.target.value && (single ? pick([e.target.value]) : pick([...dates, e.target.value]))} />
        </label>
        <div className="chips">
          {dates.length === 0 && <span className="muted">No dates chosen yet.</span>}
          {dates.map((d) => (
            <button key={d} className="chip on" onClick={() => toggle(d)} title="Remove">
              {label(d)} ✕
            </button>
          ))}
        </div>
        <label>
          Meal
          <select value={meal} onChange={(e) => setMeal(e.target.value as Meal | "")}>
            <option value="">Keep each item’s meal</option>
            {MEALS.map((m) => (
              <option key={m} value={m}>
                Put all in {m}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy || dates.length === 0} onClick={go}>
          {single ? "Move" : "Copy"} to {dates.length || "…"} {dates.length === 1 ? "day" : "days"}
        </button>
      </div>
    </Sheet>
  );
}
