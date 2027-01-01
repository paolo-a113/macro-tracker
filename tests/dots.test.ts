import assert from "node:assert/strict";
import { test } from "node:test";
import { dayDot } from "../src/dots.ts";

const day = (kcal: number, limit: number | null, max: number | null = null) => ({ date: "2026-12-01", kcal, limit, max, floor: null as number | null, food: true, workout: false, protein_g: 0, carbs_g: 0, fat_g: 0 });
const dot = (kcal: number, limit: number | null, max: number | null = null) => dayDot(day(kcal, limit, max)).className;

test("green up to the goal, yellow up to the max, red past that", () => {
  assert.equal(dot(1500, 1500, 1820), "dot on");
  assert.equal(dot(1500.4, 1500, 1820), "dot on");
  assert.equal(dot(1501, 1500, 1820), "dot on near");
  assert.equal(dot(1820, 1500, 1820), "dot on near");
  assert.equal(dot(1821, 1500, 1820), "dot on over");
});

test("with no max there is no yellow, with no goal it is grey, and an empty day has no dot", () => {
  assert.equal(dot(1501, 1500), "dot on over");
  assert.equal(dot(900, null), "dot on nogoal");
  assert.equal(dayDot(undefined).className, "dot");
});

test("a workout is read out, with or without food", () => {
  assert.match(dayDot({ ...day(1000, 1500), workout: true }).words, /goal, workout$/);
  assert.deepEqual(dayDot({ ...day(0, null), workout: true, food: false }), { className: "dot", words: ", workout" });
});

test("recomp: too little is yellow once the day is over, and never red", () => {
  const d = (kcal: number) => ({ ...day(kcal, 2007, 2157), floor: 1757 });
  assert.equal(dayDot(d(900)).className, "dot on near");
  assert.equal(dayDot(d(1757)).className, "dot on");
  assert.equal(dayDot(d(2007)).className, "dot on");
  assert.equal(dayDot(d(2100)).className, "dot on near");
  assert.equal(dayDot(d(2158)).className, "dot on over");
  assert.equal(dayDot(d(900), "2026-12-01").className, "dot on nogoal");
});
