import { Check, ChevronDown, ChevronLeft, ChevronRight, Copy, CopyPlus, Ellipsis, ListChecks, MoveRight, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api.ts";
import { addDays, dayOfMonth, daySubtitle, dayTitle, label, todayStr, weekDates, weekdayLetter } from "../dates.ts";
import { dayDot, standing } from "../dots.ts";
import { DayMarks } from "./DayMarks.tsx";
import { entryMacros, fmt } from "../format.ts";
import { Num, liquid, soft, spring } from "../motion.tsx";
import { Bloom } from "./Bloom.tsx";
import type { ToastAction } from "../App.tsx";
import type { Workout, Targets, Trackers, DayData, DaySummary, Entry, Macros, ParseResult } from "../types.ts";
import { AddFood } from "./AddFood.tsx";
import { DaySheet } from "./Calendar.tsx";
import { DatesDialog } from "./DatesDialog.tsx";
import { MacroIcon, Pcf } from "./Macros.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import { EntrySheet } from "./EntrySheet.tsx";
import { DESKTOP, useMedia } from "../useMedia.ts";
import { WorkoutSheet } from "./WorkoutSheet.tsx";
import { LogBar } from "./LogBar.tsx";
import { ReviewSheet } from "./ReviewSheet.tsx";

const RING = 2 * Math.PI * 64;

/** Calories are a limit, so the ring starts full and empties as you eat. Without a target it just counts. */
function Ring(props: { eaten: number; target?: number; max?: number | null; bonus: number; glow: number }) {
  const { eaten, target } = props;
  // From the rounded figures on screen, so "eaten" and "left" always add up to the target.
  const left = target ? Math.round(target) - Math.round(eaten) : null;
  const over = left !== null && left < 0;
  // Over the goal but within the max warns in yellow rather than rose.
  const near = over && standing(eaten, target!, props.max) === "near";
  const part = !target ? 0 : over ? 1 : left! / target;
  // Where the arc last stood, so restarting it for the glow continues from there. Zero on first open: it draws itself.
  const drawn = useRef(0);
  return (
    <div className="ring">
      <svg viewBox="0 0 144 144" aria-hidden="true">
        <circle className="bg" cx="72" cy="72" r="64" />
        <motion.circle
          key={props.glow}
          className={`fg ${near ? "near" : over ? "over" : ""} ${props.glow ? "glow" : ""}`}
          cx="72"
          cy="72"
          r="64"
          strokeDasharray={RING}
          initial={{ strokeDashoffset: RING * (1 - drawn.current) }}
          animate={{ strokeDashoffset: RING * (1 - part), opacity: part > 0 ? 1 : 0 }}
          onAnimationComplete={() => (drawn.current = part)}
          transition={liquid}
        />
      </svg>
      <div className={`ring-in ${left === null ? "" : "left"} ${near ? "near" : over ? "neg" : ""}`}>
        <div className={left === null ? "big eaten" : "big"}>
          <Num value={left === null ? eaten : Math.abs(left)} from={left === null ? 0 : Math.round(target!)} />
        </div>
        <div className="muted">{left === null ? "kcal eaten" : over ? "kcal over" : "kcal left"}</div>
        {left !== null && props.bonus > 0 && <div className="bonus">+{props.bonus} workout</div>}
      </div>
    </div>
  );
}

/**
 * Protein is a goal to reach: the bucket fills up, and passing the target is good news.
 * Carbs and fat are limits to stay under: the bucket starts full and drains, then warns.
 */
function Macro(props: { label: string; value: number; target?: number; kind: "p" | "c" | "f" }) {
  const { target, kind } = props;
  const goal = kind === "p";
  const eaten = Math.round(props.value);
  const rest = target ? Math.round(target) - eaten : 0;
  const done = goal && !!target && rest <= 0;
  const over = !goal && !!target && rest < 0;
  const low = !goal && !!target && !over && rest <= target * 0.1;
  const level = !target ? 0 : goal ? Math.min(1, props.value / target) : Math.max(0, 1 - props.value / target);
  const words = !target ? "eaten" : done ? "done" : goal ? "to go" : over ? "over" : "left";
  return (
    <div className={`macro ${kind} ${done ? "done" : over ? "over" : low ? "low" : ""}`}>
      <motion.div className="liquid" initial={{ y: "90%" }} animate={{ y: level > 0 ? `${(level < 1 ? Math.max(0.12, 1 - level) : 0) * 77}%` : "90%" }} transition={liquid} aria-hidden="true">
        <svg className="wave" viewBox="0 0 200 8" preserveAspectRatio="none">
          <path d="M0 8V4Q12.5 0 25 4T50 4T75 4T100 4T125 4T150 4T175 4T200 4V8Z" />
        </svg>
      </motion.div>
      <AnimatePresence>{done && <Bloom />}</AnimatePresence>
      <MacroIcon kind={kind} />
      <div className="lbl">{props.label}</div>
      <div className="val">
        {done ? (
          <Check />
        ) : (
          <>
            <Num value={target ? Math.abs(rest) : eaten} from={goal || !target ? 0 : Math.round(target)} />
            <small>g</small>
          </>
        )}
      </div>
      <div className="of">{words}</div>
    </div>
  );
}

/** The whole pane in words, for screen readers. */
function summary(t: Macros, g: Macros): string {
  const rest = (eaten: number, target: number, under: string, past: string, unit: string) => {
    const n = Math.round(target) - Math.round(eaten);
    return `${Math.abs(n)} ${unit} ${n < 0 ? past : under}`;
  };
  return `${rest(t.kcal, g.kcal, "left", "over", "calories")}. Protein: ${rest(t.protein_g, g.protein_g, "to go", "past the goal", "grams")}. Carbs: ${rest(t.carbs_g, g.carbs_g, "left", "over", "grams")}. Fat: ${rest(t.fat_g, g.fat_g, "left", "over", "grams")}. Amounts eaten`;
}

/** A small side tracker under the macro buckets: a number and a thin bar. */
function Mini(props: { kind: string; label: string; text: string; part: number; state: "" | "over" | "done"; say: string; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`mini ${props.kind} ${props.state}`} aria-label={props.say} aria-pressed={props.pressed} onClick={props.onClick}>
      <b>
        {props.state === "done" && <Check />}
        {props.text}
      </b>
      <span>{props.label}</span>
      <i style={{ "--part": props.part } as React.CSSProperties} />
    </button>
  );
}

/** Creatine's exact amount, for when it was not the usual dose. */
function CreatineAmount(props: { value: number; onSave: (g: number) => void }) {
  const [text, setText] = useState(String(props.value));
  useEffect(() => setText(String(props.value)), [props.value]);
  const save = () => {
    const n = Number(text);
    if (text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 100) n !== props.value && props.onSave(n);
    else setText(String(props.value));
  };
  return (
    <label className="creatine-amount">
      Creatine taken (g)
      <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
    </label>
  );
}

/** Estimated burn less what was eaten. The burn already includes the day's workout credit. */
function Deficit({ date, burn, eaten }: { date: string; burn: number; eaten: number }) {
  const gap = burn - eaten;
  return (
    <p className="deficit">
      {gap >= 0 ? "Deficit" : "Surplus"}
      {date === todayStr() ? " so far" : ""} <b>{fmt(Math.abs(gap))} kcal</b>
      <small>
        about {fmt(burn)} burned, {fmt(eaten)} eaten
      </small>
    </p>
  );
}

function Totals(props: { workouts: Workout[]; bonus: number; onWorkout: (w: Workout | null) => void; trackers: Trackers; onCreatine: (g: number) => void; date: string; totals: Macros; targets: Targets | null; onSettings: () => void }) {
  const { totals: t, targets: g, trackers: side } = props;
  const dose = g?.creatine_min || 5;
  // Counts the times food was added while looking at this day; each one sends out a ripple.
  const [ripples, setRipples] = useState(0);
  const [open, setOpen] = useState(false);
  const before = useRef({ date: props.date, kcal: t.kcal });
  useEffect(() => {
    if (before.current.date === props.date && t.kcal > before.current.kcal) setRipples((n) => n + 1);
    before.current = { date: props.date, kcal: t.kcal };
  }, [props.date, t.kcal]);
  return (
    <section className="card totals" aria-label="Day totals">
      <div className="clip" aria-hidden="true">
        {ripples > 0 && <span key={ripples} className="splash" />}
      </div>
      <div className="panegrid">
        <button type="button" className="pane" disabled={!g} aria-expanded={g ? open : undefined} aria-label={g ? summary(t, g) + (props.bonus ? `, including ${props.bonus} from workouts` : "") : undefined} onClick={() => setOpen(!open)}>
          <Ring eaten={t.kcal} target={g?.kcal} max={g?.kcal_max} bonus={props.bonus} glow={ripples} />
        </button>
        {/* The same switch as the ring, for fingers; keyboards and screen readers use the ring. */}
        <div className="macros" onClick={() => g && setOpen(!open)}>
          <Macro label="Protein" value={t.protein_g} target={g?.protein_g} kind="p" />
          <Macro label="Carbs" value={t.carbs_g} target={g?.carbs_g} kind="c" />
          <Macro label="Fat" value={t.fat_g} target={g?.fat_g} kind="f" />
        </div>
        <div className="minis">
          <Mini
            kind="creatine"
            label="Creatine"
            text={side.creatine_g > 0 ? `${fmt(side.creatine_g)}g` : `0/${fmt(dose)}g`}
            part={Math.min(1, side.creatine_g / dose)}
            state={side.creatine_g >= dose ? "done" : ""}
            pressed={side.creatine_g > 0}
            say={side.creatine_g > 0 ? `Creatine: ${fmt(side.creatine_g)} grams taken. Tap to undo` : `Log ${fmt(dose)} grams of creatine`}
            onClick={() => props.onCreatine(side.creatine_g > 0 ? 0 : dose)}
          />
          {(
            [
              ["sodium", "Sodium", side.sodium_mg, side.sodium_partial, g?.sodium_max, "mg", ""],
              ["sugar", "Sugar", side.sugar_g, side.sugar_partial, g?.sugar_max, "g", "g"],
            ] as const
          ).map(([kind, name, value, partial, max, unit, short]) => (
            <Mini
              key={kind}
              kind={kind}
              label={name}
              text={`${Math.round(value)}${short}${partial ? "+" : ""}`}
              part={max ? Math.min(1, value / max) : 0}
              state={max != null && Math.round(value) > max ? "over" : ""}
              say={`${name}: ${partial ? "at least " : ""}${Math.round(value)}${unit}${max != null ? ` of ${fmt(max)}${unit}` : ""}`}
              onClick={() => g && setOpen(!open)}
            />
          ))}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {g && open && (
          <motion.div key="details" className="details" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring}>
            <dl>
              {(
                [
                  ["Calories", t.kcal, g.kcal, ""],
                  ["Protein", t.protein_g, g.protein_g, "g"],
                  ["Carbs", t.carbs_g, g.carbs_g, "g"],
                  ["Fat", t.fat_g, g.fat_g, "g"],
                  ["Sodium", side.sodium_mg, g.sodium_max, "mg"],
                  ["Sugar", side.sugar_g, g.sugar_max, "g"],
                ] as const
              ).map(([name, eaten, target, unit]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <b className={unit ? "" : "eaten"}>{Math.round(eaten)}</b>
                    {target != null ? ` of ${Math.round(target)}` : ""}
                    {unit}
                  </dd>
                </div>
              ))}
            </dl>
            {g.deficit_goal != null && t.kcal > 0 && <Deficit date={props.date} burn={Math.round(g.kcal) + (g.mode === "recomp" ? 0 : g.deficit_goal)} eaten={Math.round(t.kcal)} />}
            <div className="workouts">
              {props.bonus > 0 && (
                <p className="note">
                  Goal {Math.round(g.kcal) - props.bonus} + {props.bonus} from workouts ({fmt(g.workout_pct ?? 0)}% of {Math.round(props.workouts.reduce((n, w) => n + w.kcal, 0))} burned).
                </p>
              )}
              {props.workouts.map((w) => (
                <button key={w.id} type="button" className="workout" onClick={() => props.onWorkout(w)}>
                  <span>
                    {w.type}
                    <small>{[w.minutes && `${fmt(w.minutes)} min`, w.distance_mi && `${fmt(w.distance_mi, 1)} mi`].filter(Boolean).join(" · ")}</small>
                  </span>
                  <b>{Math.round(w.kcal)} kcal</b>
                </button>
              ))}
              <button type="button" className="link" onClick={() => props.onWorkout(null)}>
                <Plus /> Add workout
              </button>
            </div>
            <CreatineAmount value={side.creatine_g} onSave={props.onCreatine} />
            {(side.sodium_partial || side.sugar_partial) && <p className="note">A “+” means some food that day has no sodium or sugar number.</p>}
          </motion.div>
        )}
      </AnimatePresence>
      {!g && (
        <p className="note">
          No targets for this day. <button className="link" onClick={props.onSettings}>Set targets</button>
        </p>
      )}
    </section>
  );
}

export function LogPage(props: {
  date: string;
  setDate: (d: string) => void;
  /** Goes up whenever anything is logged or changed, here or in the side panels. */
  version: number;
  reload: () => void;
  say: (msg: string, action?: ToastAction) => void;
  onSettings: () => void;
}) {
  const { date, setDate, version, reload, say } = props;
  const [day, setDay] = useState<DayData | null>(null);
  const [week, setWeek] = useState<Map<string, DaySummary>>(new Map());
  const [adding, setAdding] = useState(false);
  const [review, setReview] = useState<ParseResult | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<"copy" | "move" | null>(null);
  const [wholeDay, setWholeDay] = useState(false);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  // null adds a new one; undefined means the sheet is closed.
  const [workout, setWorkout] = useState<Workout | null | undefined>(undefined);
  const desktop = useMedia(DESKTOP);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const wd = weekDates(date);
        const [d, days] = await Promise.all([api.day(date), api.days(wd[0], wd[6], true)]);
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

  // Which way the day changed, so the list can arrive from that side.
  const shown = useRef({ date: "", direction: 0 });
  if (day && day.date !== shown.current.date) shown.current = { date: day.date, direction: shown.current.date ? (day.date > shown.current.date ? 1 : -1) : 0 };
  const direction = shown.current.direction;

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
    <div
      className="stack rise"
      onTouchStart={(e) => {
        const t = e.touches[0];
        // The screen edges belong to the phone's own back gesture.
        const usable = e.touches.length === 1 && t.clientX > 28 && t.clientX < window.innerWidth - 28;
        touch.current = usable && e.currentTarget.contains(e.target as Node) ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from || selecting) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) / 2) setDate(addDays(date, dx < 0 ? 1 : -1));
      }}
    >
      <header className="datebar">
        <button className="date-label" aria-label={`${dayTitle(date)}, ${daySubtitle(date)}. Pick a day`} onClick={() => setPicking(true)}>
          <span>{dayTitle(date)}</span>
          <small>
            {daySubtitle(date)} <ChevronDown />
          </small>
        </button>
        <button className="round" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </button>
        <button className="round" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
          <ChevronRight />
        </button>
      </header>

      <div className="week">
        {weekDates(date).map((d) => (
          <button key={d} className={`${d === date ? "sel" : ""} ${d === today ? "today" : ""}`} aria-label={`${label(d)}${dayDot(week.get(d), today).words}`} aria-pressed={d === date} onClick={() => setDate(d)}>
            {d === date && <motion.span className="glide" layoutId="day" transition={spring} />}
            <span className="wd">{weekdayLetter(d)}</span>
            <span className="dn">{dayOfMonth(d)}</span>
            <DayMarks day={week.get(d)} />
          </button>
        ))}
      </div>
      {date !== today && (
        <button className="link jump" onClick={() => setDate(today)}>
          Jump to today
        </button>
      )}

      {error && <p className="card error">{error}</p>}
      {day && (
        <Totals
          date={day.date}
          totals={day.totals}
          targets={day.targets}
          trackers={day.trackers}
          workouts={day.workouts}
          bonus={day.bonus}
          onWorkout={setWorkout}
          onSettings={props.onSettings}
          onCreatine={(grams) => void api.setCreatine(day.date, grams).then(reload, (e) => say(e instanceof Error ? e.message : "Could not save"))}
        />
      )}

      {desktop ? (
        <LogBar onResult={setReview} onManual={() => setAdding(true)} onWorkout={() => setWorkout(null)} />
      ) : (
        createPortal(<LogBar pinned hidden={selecting} onResult={setReview} onManual={() => setAdding(true)} onWorkout={() => setWorkout(null)} />, document.body)
      )}

      {day && (
        <div>
        <motion.section key={day.date} className="card day" aria-label="Logged food" initial={{ opacity: 0, x: direction * 36 }} animate={{ opacity: 1, x: 0 }} transition={spring}>
          <div className="list-head">
            <h3>{entries.length === 0 ? "Nothing logged yet" : `Logged · ${entries.length}`}</h3>
            {entries.length > 0 && selecting && (
              <span className="tools">
                <button className="link" onClick={() => setSelected(new Set(entries.map((e) => e.id)))}>
                  All
                </button>
                <button className="link" onClick={stopSelecting}>
                  Cancel
                </button>
              </span>
            )}
            {entries.length > 0 && !selecting && (
              <span className="menu-wrap">
                <button className="round plain" aria-label="Day options" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                  <Ellipsis />
                </button>
                <AnimatePresence>
                  {menu && (
                    <>
                      {createPortal(<div className="menu-away" onClick={() => setMenu(false)} />, document.body)}
                      <motion.div className="menu" {...soft} transition={spring}>
                        <button onClick={() => { setMenu(false); setSelecting(true); }}>
                          <ListChecks /> Select
                        </button>
                        <button onClick={() => { setMenu(false); copyWholeDay(); }}>
                          <CopyPlus /> Copy day to…
                        </button>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </span>
            )}
          </div>
          {entries.length === 0 && <p className="note">Type it, snap it, or pick one of your foods.</p>}

          <ul className="entries">
            <AnimatePresence initial={false}>
              {entries.map((e) => {
                const m = entryMacros(e);
                return (
                  <motion.li key={e.id} layout="position" {...soft} transition={spring}>
                    {selecting && <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} aria-label={`Select ${e.name}`} />}
                    <FoodSprite foodId={e.food_id} spriteId={e.sprite_id} />
                    <button className="row-main" onClick={() => (selecting ? toggle(e.id) : setEditing(e))}>
                      <span className="name">{e.name}</span>
                      {e.brand && <span className="brand-name">{e.brand}</span>}
                      <span className="sub">
                        {e.servings === 1 && e.serving ? e.serving : `${fmt(e.servings, 2)} × ${e.serving || "serving"}`} · <Pcf p={m.protein_g} c={m.carbs_g} f={m.fat_g} />
                      </span>
                      {e.note && <span className="note-line">{e.note}</span>}
                    </button>
                    <span className="kcal">
                      <Num value={m.kcal} />
                    </span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </motion.section>
        </div>
      )}

      {createPortal(
        <AnimatePresence>
          {selecting && (
            <motion.div key="actions" className="actionbar" {...soft} transition={spring}>
              <span>{selected.size} selected</span>
              <button className="secondary" disabled={selected.size === 0} onClick={() => setDialog("copy")}>
                <Copy /> Copy to…
              </button>
              <button className="secondary" disabled={selected.size === 0} onClick={() => setDialog("move")}>
                <MoveRight /> Move to…
              </button>
              <button className="danger" aria-label="Delete" disabled={selected.size === 0} onClick={deleteSelected}>
                <Trash2 />
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      <AnimatePresence>
        {picking && <DaySheet key="day" title="Pick a day" value={date} onPick={setDate} onClose={() => setPicking(false)} />}
        {workout !== undefined && <WorkoutSheet key="workout" date={date} workout={workout ?? undefined} onClose={() => setWorkout(undefined)} onChanged={reload} />}
        {review && <ReviewSheet key="review" date={date} initial={review} onClose={() => setReview(null)} onLogged={reload} />}
        {adding && <AddFood key="add" date={date} onClose={() => setAdding(false)} onChanged={reload} />}
        {editing && (
          <EntrySheet
            key={`entry-${editing.id}`}
            entry={editing}
            onClose={() => setEditing(null)}
            onChanged={reload}
            onLoggedToday={() => say("Added to today", { label: "View", run: () => setDate(todayStr()) })}
          />
        )}
        {dialog && (
          <DatesDialog
            key="dates"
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
      </AnimatePresence>
    </div>
  );
}
