const pad = (n: number) => String(n).padStart(2, "0");

export const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toStr(new Date());

// Local noon keeps day arithmetic safe across daylight-saving changes.
const parse = (s: string) => new Date(`${s}T12:00:00`);

export function addDays(date: string, n: number): string {
  const d = parse(date);
  d.setDate(d.getDate() + n);
  return toStr(d);
}

/** Monday to Sunday of the week containing `date`. */
export function weekDates(date: string): string[] {
  const d = parse(date);
  const monday = addDays(date, -((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function nextWeekdays(from: string, count: number): string[] {
  const out: string[] = [];
  let d = from;
  while (out.length < count) {
    d = addDays(d, 1);
    const day = parse(d).getDay();
    if (day !== 0 && day !== 6) out.push(d);
  }
  return out;
}

export function label(date: string): string {
  const today = todayStr();
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  return parse(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export const weekdayLetter = (date: string) => parse(date).toLocaleDateString(undefined, { weekday: "narrow" });
export const dayOfMonth = (date: string) => parse(date).getDate();

/** Big header text for a day ("Today", "Yesterday", or the weekday), with the full date underneath. */
export function dayTitle(date: string): string {
  const l = label(date);
  return ["Today", "Yesterday", "Tomorrow"].includes(l) ? l : parse(date).toLocaleDateString(undefined, { weekday: "long" });
}

export function daySubtitle(date: string): string {
  const sameYear = date.slice(0, 4) === todayStr().slice(0, 4);
  const named = dayTitle(date) === label(date);
  return parse(date).toLocaleDateString(undefined, { weekday: named ? "long" : undefined, month: "long", day: "numeric", year: sameYear ? undefined : "numeric" });
}

/** "2026-12-29" moved by whole months, always landing on the 1st. */
export function addMonths(date: string, n: number): string {
  const d = parse(date.slice(0, 8) + "01");
  d.setMonth(d.getMonth() + n);
  return toStr(d);
}

export const monthTitle = (date: string) => parse(date).toLocaleDateString(undefined, { month: "long", year: "numeric" });

/** The six Monday-to-Sunday weeks that cover a month. */
export const monthGrid = (date: string) => {
  const first = weekDates(date.slice(0, 8) + "01")[0];
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
};

/** "Tue, Dec 29", with the year only when it is not this one. */
export const longDate = (date: string) =>
  parse(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: date.slice(0, 4) === todayStr().slice(0, 4) ? undefined : "numeric" });

export const fullDate = (date: string) => parse(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export const monthName = (date: string) => parse(date).toLocaleDateString(undefined, { month: "short" });
