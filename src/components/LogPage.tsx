import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { addDays, dayOfMonth, label, todayStr, weekDates, weekdayLetter } from "../dates.ts";
import { entryMacros, fmt, sum } from "../format.ts";
import { MEALS } from "../types.ts";
import type { DayData, DaySummary, Entry, Macros, Meal } from "../types.ts";
import { AddFood } from "./AddFood.tsx";
import { DatesDialog } from "./DatesDialog.tsx";
import { EntrySheet } from "./EntrySheet.tsx";

function Bar(props: { label: string; value: number; target?: number; unit: string; className?: string }) {
  const pct = props.target ? Math.min(100, (props.value / props.target) * 100) : 0;
  // Going over a protein target is fine, so only the other bars turn red.
  const over = props.target && props.className !== "p" ? props.value > props.target * 1.0001 : false;
  return (
    <div className="bar">
      <div className="bar-top">
        <span>{props.label}</span>
        <span>
          {fmt(props.value)}
          {props.target ? ` / ${fmt(props.target)}` : ""}
          {props.unit}
        </span>
      </div>
      <div className="track">
        <div className={`fill ${props.className ?? ""} ${over ? "over" : ""}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Totals(props: { totals: Macros; targets: Macros | null; onSettings: () => void }) {
  const { totals: t, targets: g } = props;
  const left = g ? g.kcal - t.kcal : null;
  return (
    <div className="card">
      <div className="kcal-line">
        <div>
          <div className="big">{fmt(t.kcal)}</div>
          <div className="muted">kcal eaten{g ? ` of ${fmt(g.kcal)}` : ""}</div>
        </div>
        {left !== null && (
          <div className={`left ${left < 0 ? "neg" : ""}`}>
            <div className="big">{fmt(Math.abs(left))}</div>
            <div className="muted">{left < 0 ? "over" : "left"}</div>
          </div>
        )}
      </div>
      <Bar label="Calories" value={t.kcal} target={g?.kcal} unit="" className="kcal" />
      <Bar label="Protein" value={t.protein_g} target={g?.protein_g} unit="g" className="p" />
      <Bar label="Carbs" value={t.carbs_g} target={g?.carbs_g} unit="g" className="c" />
      <Bar label="Fat" value={t.fat_g} target={g?.fat_g} unit="g" className="f" />
      {!g && (
        <p className="note">
          No targets for this day. <button className="link" onClick={props.onSettings}>Set targets</button>
        </p>
      )}
    </div>
  );
}

export function LogPage(props: { date: string; setDate: (d: string) => void; onSettings: () => void }) {
  const { date, setDate } = props;
  const [day, setDay] = useState<DayData | null>(null);
  const [week, setWeek] = useState<Map<string, DaySummary>>(new Map());
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState<Meal | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<"copy" | "move" | null>(null);
  const [wholeDay, setWholeDay] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const say = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3500);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const wd = weekDates(date);
        const [d, days] = await Promise.all([api.day(date), api.days(wd[0], wd[6])]);
        if (cancelled) return;
        setDay(d);
        setWeek(new Map(days.map((x) => [x.date, x])));
        setError("");
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load this day");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  useEffect(() => {
    setSelecting(false);
    setSelected(new Set());
  }, [date]);

  const entries = day?.entries ?? [];
  const toggle = (id: number) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  async function confirmDialog(dates: string[], meal?: Meal) {
    const ids = [...selected];
    if (dialog === "copy") {
      const r = await api.copy(ids, dates, meal);
      say(`Copied ${ids.length} ${ids.length === 1 ? "item" : "items"} to ${dates.length} ${dates.length === 1 ? "day" : "days"} (${r.created} entries)`);
    } else {
      await api.move(ids, dates[0], meal);
      say(`Moved ${ids.length} ${ids.length === 1 ? "item" : "items"} to ${label(dates[0])}`);
    }
    setDialog(null);
    setWholeDay(false);
    stopSelecting();
    reload();
  }

  async function deleteSelected() {
    if (!window.confirm(`Delete ${selected.size} selected ${selected.size === 1 ? "item" : "items"}?`)) return;
    try {
      await Promise.all([...selected].map((id) => api.deleteEntry(id)));
      say(`Deleted ${selected.size} ${selected.size === 1 ? "item" : "items"}`);
      stopSelecting();
      reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
      reload();
    }
  }

  const copyWholeDay = () => {
    setSelected(new Set(entries.map((e) => e.id)));
    setSelecting(true);
    setWholeDay(true);
    setDialog("copy");
  };

  const today = todayStr();
  return (
    <div className="page">
      <div className="datebar">
        <button className="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          ‹
        </button>
        <label className="date-label">
          <span>{label(date)}</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Pick a day" />
        </label>
        <button className="icon" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
          ›
        </button>
      </div>

      <div className="week">
        {weekDates(date).map((d) => (
          <button key={d} className={`${d === date ? "sel" : ""} ${d === today ? "today" : ""}`} onClick={() => setDate(d)}>
            <span className="wd">{weekdayLetter(d)}</span>
            <span className="dn">{dayOfMonth(d)}</span>
            <span className={`dot ${week.has(d) ? "on" : ""}`} />
          </button>
        ))}
      </div>
      {date !== today && (
        <button className="link jump" onClick={() => setDate(today)}>
          Jump to today
        </button>
      )}

      {error && <p className="error">{error}</p>}
      {day && <Totals totals={day.totals} targets={day.targets} onSettings={props.onSettings} />}

      <div className="toolbar">
        {!selecting ? (
          <>
            <button className="secondary" disabled={entries.length === 0} onClick={() => setSelecting(true)}>
              Select
            </button>
            <button className="secondary" disabled={entries.length === 0} onClick={copyWholeDay}>
              Copy day to…
            </button>
          </>
        ) : (
          <>
            <button className="secondary" onClick={() => setSelected(new Set(entries.map((e) => e.id)))}>
              All
            </button>
            <button className="secondary" onClick={stopSelecting}>
              Cancel
            </button>
          </>
        )}
      </div>

      {MEALS.map((meal) => {
        const items = entries.filter((e) => e.meal === meal);
        const total = sum(items.map(entryMacros));
        const ids = items.map((e) => e.id);
        const allOn = ids.length > 0 && ids.every((id) => selected.has(id));
        return (
          <section key={meal} className="meal">
            <div className="meal-head">
              {selecting && ids.length > 0 && (
                <input
                  type="checkbox"
                  checked={allOn}
                  aria-label={`Select all ${meal}`}
                  onChange={() => setSelected((s) => { const n = new Set(s); ids.forEach((id) => (allOn ? n.delete(id) : n.add(id))); return n; })}
                />
              )}
              <h3>{meal[0].toUpperCase() + meal.slice(1)}</h3>
              <span className="muted">{items.length > 0 ? `${fmt(total.kcal)} kcal` : ""}</span>
              <button className="link add" onClick={() => setAdding(meal)}>
                + Add
              </button>
            </div>
            {items.length === 0 && <p className="empty">Nothing logged</p>}
            <ul className="entries">
              {items.map((e) => {
                const m = entryMacros(e);
                return (
                  <li key={e.id}>
                    {selecting && <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} aria-label={`Select ${e.name}`} />}
                    <button className="row-main" onClick={() => (selecting ? toggle(e.id) : setEditing(e))}>
                      <span className="name">{e.name}</span>
                      <span className="sub">
                        {fmt(e.servings, 2)} × {e.serving || "serving"} · P {fmt(m.protein_g)} C {fmt(m.carbs_g)} F {fmt(m.fat_g)}
                      </span>
                    </button>
                    <span className="kcal">{fmt(m.kcal)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {selecting && (
        <div className="actionbar">
          <span>{selected.size} selected</span>
          <button className="secondary" disabled={selected.size === 0} onClick={() => setDialog("copy")}>
            Copy to…
          </button>
          <button className="secondary" disabled={selected.size === 0} onClick={() => setDialog("move")}>
            Move to…
          </button>
          <button className="danger-sm" disabled={selected.size === 0} onClick={deleteSelected}>
            Delete
          </button>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
      {adding && <AddFood date={date} meal={adding} onClose={() => setAdding(null)} onChanged={reload} />}
      {editing && <EntrySheet key={editing.id} entry={editing} onClose={() => setEditing(null)} onChanged={reload} />}
      {dialog && (
        <DatesDialog
          mode={dialog}
          count={selected.size}
          baseDate={date}
          onCancel={() => {
            setDialog(null);
            if (wholeDay) stopSelecting();
            setWholeDay(false);
          }}
          onConfirm={confirmDialog}
        />
      )}
    </div>
  );
}
