import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { addDays, dayOfMonth, label, todayStr, weekDates, weekdayLetter } from "../dates.ts";
import { entryMacros, fmt, sum } from "../format.ts";
import type { DayData, DaySummary, Entry, Macros, ParseResult } from "../types.ts";
import { AddFood } from "./AddFood.tsx";
import { DatesDialog } from "./DatesDialog.tsx";
import { EntrySheet } from "./EntrySheet.tsx";
import { LogBar } from "./LogBar.tsx";
import { ReviewSheet } from "./ReviewSheet.tsx";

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
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState<ParseResult | null>(null);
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
  const plural = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

  async function confirmDialog(dates: string[]) {
    const ids = [...selected];
    if (dialog === "copy") {
      const r = await api.copy(ids, dates);
      say(`Copied ${plural(ids.length)} to ${dates.length} ${dates.length === 1 ? "day" : "days"} (${r.created} entries)`);
    } else {
      await api.move(ids, dates[0]);
      say(`Moved ${plural(ids.length)} to ${label(dates[0])}`);
    }
    setDialog(null);
    setWholeDay(false);
    stopSelecting();
    reload();
  }

  async function deleteSelected() {
    if (!window.confirm(`Delete ${plural(selected.size)}?`)) return;
    try {
      await Promise.all([...selected].map((id) => api.deleteEntry(id)));
      say(`Deleted ${plural(selected.size)}`);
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

      <LogBar onResult={setReview} onManual={() => setAdding(true)} />

      <div className="list-head">
        <h3>{entries.length === 0 ? "Nothing logged yet" : `Logged · ${entries.length}`}</h3>
        {!selecting ? (
          <span className="tools">
            <button className="link" disabled={entries.length === 0} onClick={() => setSelecting(true)}>
              Select
            </button>
            <button className="link" disabled={entries.length === 0} onClick={copyWholeDay}>
              Copy day to…
            </button>
          </span>
        ) : (
          <span className="tools">
            <button className="link" onClick={() => setSelected(new Set(entries.map((e) => e.id)))}>
              All
            </button>
            <button className="link" onClick={stopSelecting}>
              Cancel
            </button>
          </span>
        )}
      </div>

      <ul className="entries">
        {entries.map((e) => {
          const m = entryMacros(e);
          return (
            <li key={e.id}>
              {selecting && <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} aria-label={`Select ${e.name}`} />}
              {e.photo_id && <img className="thumb" src={`/api/photos/${e.photo_id}`} alt="" loading="lazy" onError={(ev) => (ev.currentTarget.style.display = "none")} />}
              <button className="row-main" onClick={() => (selecting ? toggle(e.id) : setEditing(e))}>
                <span className="name">{e.name}</span>
                <span className="sub">
                  {fmt(e.servings, 2)} × {e.serving || "serving"} · P {fmt(m.protein_g)} C {fmt(m.carbs_g)} F {fmt(m.fat_g)}
                </span>
                {e.note && <span className="note-line">{e.note}</span>}
              </button>
              <span className="kcal">{fmt(m.kcal)}</span>
            </li>
          );
        })}
      </ul>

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
      {review && <ReviewSheet date={date} initial={review} onClose={() => setReview(null)} onLogged={reload} />}
      {adding && <AddFood date={date} onClose={() => setAdding(false)} onChanged={reload} />}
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
