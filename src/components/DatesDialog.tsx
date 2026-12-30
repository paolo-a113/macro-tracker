import { useState } from "react";
import { addDays, nextWeekdays, todayStr } from "../dates.ts";
import { Calendar } from "./Calendar.tsx";
import { Sheet } from "./Sheet.tsx";

export function DatesDialog(props: {
  mode: "copy" | "move";
  count: number;
  baseDate: string;
  onCancel: () => void;
  onConfirm: (dates: string[]) => Promise<void>;
}) {
  const single = props.mode === "move";
  const [dates, setDates] = useState<string[]>([]);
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
      await props.onConfirm(dates);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
      setBusy(false);
    }
  }

  const noun = `${props.count} ${props.count === 1 ? "item" : "items"}`;
  return (
    <Sheet title={`${single ? "Move" : "Copy"} ${noun} to…`}
      onClose={props.onCancel}
      footer={
        <>
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy || dates.length === 0} onClick={go}>
            {dates.length === 0 ? "Pick a day first" : `${single ? "Move" : "Copy"} to ${dates.length} ${dates.length === 1 ? "day" : "days"}`}
          </button>
        </>
      }
    >
      <div className="form">
        <p className="muted">{single ? "Tap any day, past or future." : "Tap every day you want it on, past or future."}</p>
        <div className="chips">
          {quick.map(([text, list]) => (
            <button key={text} className="chip" onClick={() => (single ? pick(list) : pick([...dates, ...list]))}>
              {text}
            </button>
          ))}
        </div>
        <Calendar selected={dates} open={dates.length ? undefined : props.baseDate} onPick={(d) => (single ? pick([d]) : toggle(d))} />
      </div>
    </Sheet>
  );
}
