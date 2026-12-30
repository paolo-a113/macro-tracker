import type { DaySummary } from "./types.ts";

/** The dot under a day: green within the calorie limit, red over it, grey with no limit, none with nothing logged. */
export function dayDot(day: DaySummary | undefined): { className: string; words: string } {
  if (!day) return { className: "dot", words: "" };
  if (day.limit === null) return { className: "dot on nogoal", words: ", food logged" };
  // Rounded the same way as the calorie ring, so a red dot always means it said "over".
  const over = Math.round(day.kcal) > Math.round(day.limit);
  return over ? { className: "dot on over", words: ", over the calorie limit" } : { className: "dot on", words: ", within the calorie limit" };
}
