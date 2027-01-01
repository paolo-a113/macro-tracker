import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { api } from "../api.ts";
import { addDays, addMonths, dayOfMonth, fullDate, longDate, monthGrid, monthName, monthTitle, todayStr, weekdayLetter } from "../dates.ts";
import { dayDot } from "../dots.ts";
import { DayMarks } from "./DayMarks.tsx";
import { spring } from "../motion.tsx";
import type { DaySummary } from "../types.ts";
import { Sheet } from "./Sheet.tsx";

/** Daily totals for a range, keyed by date. Keeps the previous range on screen until the next one arrives. */
export function useDays(from: string, to: string, version = 0) {
  const [days, setDays] = useState<Map<string, DaySummary>>(new Map());
  useEffect(() => {
    let cancelled = false;
    api.days(from, to, true).then(
      (d) => !cancelled && setDays(new Map(d.map((x) => [x.date, x]))),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [from, to, version]);
  return days;
}

/** A month at a time, with a green or red dot under every logged day. Swipe, use the arrows, or tap the title to jump further. */
export function Calendar(props: {
  selected: string[];
  /** Shade everything between the first and last selected day. */
  range?: boolean;
  /** Month to open on; defaults to the first selected day, else today. */
  open?: string;
  version?: number;
  onPick: (d: string) => void;
}) {
  const { selected } = props;
  const anchor = props.open ?? selected[0] ?? todayStr();
  const [view, setView] = useState({ month: anchor.slice(0, 8) + "01", dir: 0 });
  const [jumping, setJumping] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const glide = useId();
  const { month } = view;
  const show = (m: string) => setView((v) => ({ month: m.slice(0, 8) + "01", dir: m > v.month ? 1 : -1 }));

  // Follow the outside world, for example the day arrows next to the desktop calendar.
  useEffect(() => setView((v) => (v.month.slice(0, 7) === anchor.slice(0, 7) ? v : { month: anchor.slice(0, 8) + "01", dir: anchor > v.month ? 1 : -1 })), [anchor]);

  useEffect(() => {
    if (focus) root.current?.querySelector<HTMLElement>(`.cal-days:last-of-type [data-date="${focus}"]`)?.focus();
  }, [focus, month]);

  const grid = monthGrid(month);
  const days = useDays(grid[0], grid[41], props.version);
  const today = todayStr();
  const inMonth = (d: string) => d.slice(0, 7) === month.slice(0, 7);
  // One day is reachable with Tab; the arrow keys move from there.
  const stop = [focus, ...selected, today].find((d) => d && inMonth(d)) ?? month;
  const [first, last] = [selected[0], selected[selected.length - 1]];

  function onKey(e: KeyboardEvent) {
    const from = (e.target as HTMLElement).dataset.date;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const to = from && step ? addDays(from, step) : from && e.key === "PageUp" ? addMonths(from, -1) : from && e.key === "PageDown" ? addMonths(from, 1) : null;
    if (!to) return;
    e.preventDefault();
    if (!inMonth(to)) show(to);
    setFocus(to);
  }

  return (
    <div
      ref={root}
      className="calendar"
      onKeyDown={onKey}
      onTouchStart={(e) => {
        e.stopPropagation();
        swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        e.stopPropagation();
        const from = swipe.current;
        swipe.current = null;
        if (!from || jumping) return;
        const dx = e.changedTouches[0].clientX - from.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(e.changedTouches[0].clientY - from.y)) show(addMonths(month, dx < 0 ? 1 : -1));
      }}
    >
      <div className="cal-head">
        <button type="button" className="round" aria-label={jumping ? "Previous year" : "Previous month"} onClick={() => show(addMonths(month, jumping ? -12 : -1))}>
          <ChevronLeft />
        </button>
        <button type="button" className="cal-title" aria-expanded={jumping} aria-label={`${monthTitle(month)}, choose month`} onClick={() => setJumping(!jumping)}>
          {jumping ? month.slice(0, 4) : monthTitle(month)} <ChevronDown />
        </button>
        <button type="button" className="round" aria-label={jumping ? "Next year" : "Next month"} onClick={() => show(addMonths(month, jumping ? 12 : 1))}>
          <ChevronRight />
        </button>
      </div>
      {jumping ? (
        <div className="cal-months">
          {Array.from({ length: 12 }, (_, i) => `${month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}-01`).map((m) => (
            <button key={m} type="button" className={`${m === month ? "sel" : ""} ${m.slice(0, 7) === today.slice(0, 7) ? "today" : ""}`} onClick={() => { show(m); setJumping(false); }}>
              {monthName(m)}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="cal" aria-hidden="true">
            {grid.slice(0, 7).map((d) => (
              <span key={d} className="wd">
                {weekdayLetter(d)}
              </span>
            ))}
          </div>
          <div className="cal-window">
            <AnimatePresence initial={false} mode="popLayout" custom={view.dir}>
              <motion.div
                key={month}
                className="cal cal-days"
                custom={view.dir}
                variants={{ enter: (d: number) => ({ x: `${d * 60}%`, opacity: 0 }), here: { x: 0, opacity: 1 }, leave: (d: number) => ({ x: `${d * -60}%`, opacity: 0 }) }}
                initial="enter"
                animate="here"
                exit="leave"
                transition={spring}
              >
                {grid.map((d) => {
                  const on = selected.includes(d);
                  const between = props.range && selected.length > 1 && d > first && d < last;
                  return (
                    <button
                      key={d}
                      type="button"
                      data-date={d}
                      tabIndex={d === stop ? 0 : -1}
                      className={`${inMonth(d) ? "" : "out"} ${d === today ? "today" : ""} ${on ? "sel" : ""} ${between ? "between" : ""}`}
                      aria-label={`${fullDate(d)}${dayDot(days.get(d), today).words}`}
                      aria-pressed={on}
                      onClick={() => props.onPick(d)}
                    >
                      {on && <motion.span className="glide" layoutId={selected.length === 1 ? `${glide}-day` : `${glide}-${d}`} transition={spring} />}
                      <span className="n">{dayOfMonth(d)}</span>
                      <DayMarks day={days.get(d)} />
                    </button>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        </>
      )}
    </div>
  );
}

const Shortcuts = (props: { onPick: (d: string) => void }) => (
  <div className="chips">
    {(
      [
        ["Yesterday", -1],
        ["Today", 0],
        ["Tomorrow", 1],
      ] as const
    ).map(([text, n]) => (
      <button key={text} type="button" className="chip" onClick={() => props.onPick(addDays(todayStr(), n))}>
        {text}
      </button>
    ))}
  </div>
);

/** Slides up to pick one day, and closes on the tap. */
export function DaySheet(props: { title: string; value: string; onPick: (d: string) => void; onClose: () => void }) {
  const pick = (d: string) => {
    props.onPick(d);
    props.onClose();
  };
  return (
    <Sheet title={props.title} onClose={props.onClose} footer={<Shortcuts onPick={pick} />}>
      <Calendar selected={[props.value]} onPick={pick} />
    </Sheet>
  );
}

/** A form field that unfolds the calendar in place, so nothing already typed is covered or lost. */
export function DateField(props: { label: string; value: string; onChange: (d: string) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (d: string) => {
    props.onChange(d);
    setOpen(false);
  };
  return (
    <div className="datefield">
      <span className="lab">{props.label}</span>
      <button type="button" className="datebtn" aria-expanded={open} aria-label={`${props.label}: ${fullDate(props.value)}`} onClick={() => setOpen(!open)}>
        {longDate(props.value)} <CalendarDays />
      </button>
      {open && (
        <Unfold>
          <Calendar selected={[props.value]} onPick={pick} />
        </Unfold>
      )}
    </div>
  );
}

/** Two taps on one calendar: the first day, then the last. */
export function RangeField(props: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const pick = (d: string) => {
    if (!start) return setStart(d);
    const [a, b] = [start, d].sort();
    props.onChange(a, b);
    setStart(null);
    setOpen(false);
  };
  return (
    <div className="datefield">
      <span className="lab">Days</span>
      <button type="button" className="datebtn" aria-expanded={open} aria-label={`Days: ${fullDate(props.from)} to ${fullDate(props.to)}`} onClick={() => { setOpen(!open); setStart(null); }}>
        {longDate(props.from)} – {longDate(props.to)} <CalendarDays />
      </button>
      {open && (
        <Unfold>
          <p className="note">{start ? "Now tap the last day." : "Tap the first day."}</p>
          <Calendar range open={start ?? props.to} selected={start ? [start] : [props.from, props.to]} onPick={pick} />
        </Unfold>
      )}
    </div>
  );
}

function Unfold(props: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <motion.div ref={box} className="unfold" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
      {props.children}
    </motion.div>
  );
}
