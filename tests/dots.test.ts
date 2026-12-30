import assert from "node:assert/strict";
import { test } from "node:test";
import { dayDot } from "../src/dots.ts";

const day = (kcal: number, limit: number | null) => ({ date: "2026-12-01", kcal, limit, protein_g: 0, carbs_g: 0, fat_g: 0 });

test("green up to the limit, red over it, grey without one, nothing when nothing is logged", () => {
  assert.equal(dayDot(day(1850, 1850)).className, "dot on");
  assert.equal(dayDot(day(1850.4, 1850)).className, "dot on");
  assert.equal(dayDot(day(1851, 1850)).className, "dot on over");
  assert.equal(dayDot(day(900, null)).className, "dot on nogoal");
  assert.equal(dayDot(undefined).className, "dot");
});
