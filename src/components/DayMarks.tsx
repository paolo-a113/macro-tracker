import { Dumbbell } from "lucide-react";
import { todayStr } from "../dates.ts";
import { dayDot } from "../dots.ts";
import type { DaySummary } from "../types.ts";

/** Under a day's number: how its calories went, and a dumbbell if there was a workout. */
export function DayMarks({ day }: { day: DaySummary | undefined }) {
  return (
    <span className="marks" aria-hidden="true">
      <span className={dayDot(day, todayStr()).className} />
      {day?.workout && <Dumbbell className="lift" />}
    </span>
  );
}
