import type { DaySummary } from "./types.ts";

export type Standing = "within" | "near" | "over";

/**
 * At or under the goal, above it but within the max, or past that. Rounded the same way as the calorie ring. Recomp
 * sets a floor too: eating under it is only ever "near", since it may just mean something was not logged.
 */
export function standing(kcal: number, goal: number, max: number | null = null, floor: number | null = null): Standing {
  const eaten = Math.round(kcal);
  if (floor !== null && eaten < Math.round(floor)) return "near";
  if (eaten <= Math.round(goal)) return "within";
  return max !== null && eaten <= Math.round(max) ? "near" : "over";
}

const DOTS: Record<Standing, { className: string; words: string }> = {
  within: { className: "dot on", words: ", within the calorie goal" },
  near: { className: "dot on near", words: ", over the calorie goal, within the max" },
  over: { className: "dot on over", words: ", over the calorie max" },
};

const SHORT = { className: "dot on near", words: ", under the calorie goal" };

/** The dot under a day: green, yellow or red by its standing, grey with no limit, none with nothing logged. */
export function dayDot(day: DaySummary | undefined, today?: string): { className: string; words: string } {
  if (!day) return { className: "dot", words: "" };
  const gym = day.workout ? ", workout" : "";
  if (day.food === false) return { className: "dot", words: gym };
  const short = day.limit !== null && day.floor !== null && Math.round(day.kcal) < Math.round(day.floor);
  // Today is not short of anything until it is over.
  const waiting = day.limit === null || (short && day.date === today);
  const dot = waiting ? { className: "dot on nogoal", words: ", food logged" } : short ? SHORT : DOTS[standing(day.kcal, day.limit!, day.max)];
  return { className: dot.className, words: dot.words + gym };
}
