import type { DaySummary } from "./types.ts";

export type Standing = "within" | "near" | "over";

/** At or under the goal, above it but within the max, or past that. Rounded the same way as the calorie ring. */
export function standing(kcal: number, goal: number, max: number | null = null): Standing {
  const eaten = Math.round(kcal);
  if (eaten <= Math.round(goal)) return "within";
  return max !== null && eaten <= Math.round(max) ? "near" : "over";
}

const DOTS: Record<Standing, { className: string; words: string }> = {
  within: { className: "dot on", words: ", within the calorie goal" },
  near: { className: "dot on near", words: ", over the calorie goal, within the max" },
  over: { className: "dot on over", words: ", over the calorie max" },
};

/** The dot under a day: green, yellow or red by its standing, grey with no limit, none with nothing logged. */
export function dayDot(day: DaySummary | undefined): { className: string; words: string } {
  if (!day) return { className: "dot", words: "" };
  const gym = day.workout ? ", workout" : "";
  if (day.food === false) return { className: "dot", words: gym };
  const dot = day.limit === null ? { className: "dot on nogoal", words: ", food logged" } : DOTS[standing(day.kcal, day.limit, day.max)];
  return { className: dot.className, words: dot.words + gym };
}
