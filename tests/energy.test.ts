import assert from "node:assert/strict";
import { test } from "node:test";
import { energyPlan, recompPlan } from "../src/energy.ts";

test("goal and max sit the chosen deficits below what a rest day burns", () => {
  assert.deepEqual(energyPlan(1487, 1.35, 500, 150), { burn: 2007, kcal: 1507, kcal_max: 1857 });
});

test("recomp aims at what is burned, with room under and over", () => {
  assert.deepEqual(recompPlan(1487, 1.35, 250, 150), { burn: 2007, kcal: 2007, kcal_max: 2157, floor: 1757 });
});
