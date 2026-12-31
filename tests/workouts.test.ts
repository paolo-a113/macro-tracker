import assert from "node:assert/strict";
import { test } from "node:test";
import { planImport } from "../server/workouts.ts";
import { workoutCollector } from "../src/healthImport.ts";

const w = (date: string, time: string, kcal: number, source = "Connect") => ({ date, start: `${date} ${time} -0800`, type: "Running", minutes: 30, distance_mi: null, kcal, source });

test("reads active calories, distance and type from the export, and skips the rest", () => {
  const c = workoutCollector("2026-12-01");
  for (const line of [
    ' <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30.2" durationUnit="min" sourceName="Connect" startDate="2026-12-23 18:48:00 -0800">',
    '  <WorkoutStatistics type="HKQuantityTypeIdentifierBasalEnergyBurned" sum="43" unit="Cal"/>',
    '  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="366.4" unit="Cal"/>',
    '  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="3.33" unit="mi"/>',
    " </Workout>",
    ' <Workout workoutActivityType="HKWorkoutActivityTypeTraditionalStrengthTraining" duration="30" durationUnit="min" sourceName="Old" startDate="2026-01-01 10:00:00 -0800" totalEnergyBurned="99"/>',
  ]) c.line(line);
  assert.deepEqual(c.result(), [{ date: "2026-12-23", start: "2026-12-23 18:48:00 -0800", type: "Running", minutes: 30, distance_mi: 3.3, kcal: 366, source: "Connect" }]);
});

test("Garmin wins over another app's copy, and other apps count on days it has nothing", () => {
  const plan = planImport([w("2026-12-18", "21:14", 183), w("2026-12-18", "22:13", 183, "Cal AI"), w("2026-11-17", "23:59", 139, "Cal AI")], []);
  assert.deepEqual(plan.add.map((x) => [x.date, x.source]), [["2026-12-18", "Connect"], ["2026-11-17", "Cal AI"]]);
});

test("importing again changes nothing, including what was deleted", () => {
  const stored = [{ id: 1, ...w("2026-12-18", "21:14", 183), deleted: 1 }];
  assert.deepEqual(planImport([w("2026-12-18", "21:14", 183)], stored), { add: [], remove: [], replaced: [] });
});

test("a typed workout is replaced by the watch's similar one, but a different one stays", () => {
  const typed = (id: number, kcal: number) => ({ id, date: "2026-12-23", start: null, kcal, source: "", deleted: 0 });
  assert.deepEqual(planImport([w("2026-12-23", "18:48", 366)], [typed(1, 350), typed(2, 120)]).replaced, [1]);
});
