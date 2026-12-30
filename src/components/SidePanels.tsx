import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { addMonths, dayOfMonth, label, monthGrid, monthTitle, todayStr, weekDates, weekdayLetter } from "../dates.ts";
import { fmt } from "../format.ts";
import { liquid } from "../motion.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import type { DaySummary, Food } from "../types.ts";

/** Daily totals for a range, keyed by date. Keeps the previous range on screen until the next one arrives. */
function useDays(from: string, to: string, version: number) {
  const [days, setDays] = useState<Map<string, DaySummary>>(new Map());
  useEffect(() => {
    let cancelled = false;
    api.days(from, to).then(
      (d) => !cancelled && setDays(new Map(d.map((x) => [x.date, x]))),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [from, to, version]);
  return days;
}

export function MonthCalendar(props: { date: string; version: number; onPick: (d: string) => void }) {
  const [month, setMonth] = useState(props.date);
  useEffect(() => setMonth(props.date), [props.date]);
  const grid = monthGrid(month);
  const days = useDays(grid[0], grid[41], props.version);
  const today = todayStr();
  return (
    <section className="card side-cal" aria-label="Calendar">
      <div className="cal-head">
        <button className="round" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft />
        </button>
        <h3>{monthTitle(month)}</h3>
        <button className="round" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight />
        </button>
      </div>
      <div className="cal">
        {grid.slice(0, 7).map((d) => (
          <span key={d} className="wd">
            {weekdayLetter(d)}
          </span>
        ))}
        {grid.map((d) => (
          <button
            key={d}
            className={`${d.slice(0, 7) === month.slice(0, 7) ? "" : "out"} ${d === today ? "today" : ""} ${d === props.date ? "sel" : ""}`}
            aria-label={`${label(d)}${days.has(d) ? ", logged" : ""}`}
            aria-pressed={d === props.date}
            onClick={() => props.onPick(d)}
          >
            {dayOfMonth(d)}
            <span className={`dot ${days.has(d) ? "on" : ""}`} />
          </button>
        ))}
      </div>
    </section>
  );
}

export function WeekCard(props: { date: string; version: number }) {
  const week = weekDates(props.date);
  const days = useDays(week[0], week[6], props.version);
  const logged = week.flatMap((d) => days.get(d) ?? []);
  const max = Math.max(1, ...logged.map((d) => d.kcal));
  const avg = (key: "kcal" | "protein_g") => logged.reduce((t, d) => t + d[key], 0) / logged.length;
  return (
    <section className="card" aria-label="This week">
      <h3>The week</h3>
      <div className="bars" aria-hidden="true">
        {week.map((d) => (
          <div key={d} className={d === props.date ? "sel" : ""}>
            <motion.span initial={false} animate={{ height: `${((days.get(d)?.kcal ?? 0) / max) * 100}%` }} transition={liquid} />
          </div>
        ))}
      </div>
      <div className="barlabels" aria-hidden="true">
        {week.map((d) => (
          <span key={d}>{weekdayLetter(d)}</span>
        ))}
      </div>
      <p className="note">
        {logged.length === 0
          ? "Nothing logged this week yet."
          : `About ${fmt(avg("kcal"))} kcal and ${fmt(avg("protein_g"))}g protein a day, over ${logged.length} logged ${logged.length === 1 ? "day" : "days"}.`}
      </p>
    </section>
  );
}

export function QuickFoods(props: { date: string; version: number; reload: () => void; say: (msg: string) => void }) {
  const [foods, setFoods] = useState<Food[]>([]);
  useEffect(() => {
    let cancelled = false;
    api.foods("").then(
      (f) => !cancelled && setFoods(f.slice(0, 6)),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [props.version]);

  async function add(f: Food) {
    try {
      await api.addEntry({ date: props.date, servings: 1, food_id: f.id });
      props.say(`Added ${f.name}`);
      props.reload();
    } catch (e) {
      props.say(e instanceof Error ? e.message : "Could not add");
    }
  }

  return (
    <section className="card" aria-label="Your usuals">
      <h3>Your usuals</h3>
      {foods.length === 0 && <p className="note">Foods you log show up here for one-click adding.</p>}
      <ul className="list">
        {foods.map((f) => (
          <li key={f.id}>
            <FoodSprite foodId={f.id} spriteId={f.sprite_id} />
            <div className="row-main">
              <span className="name">{f.name}</span>
              {f.brand && <span className="brand-name">{f.brand}</span>}
              <span className="sub">
                {fmt(f.kcal)} kcal · {f.serving || "serving"}
              </span>
            </div>
            <button className="plus" aria-label={`Log ${f.name}`} onClick={() => void add(f)}>
              <Plus />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
