import assert from "node:assert/strict";
import { test } from "node:test";
import { rankFoods } from "../server/rank.ts";
import type { Food } from "../src/types.ts";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

let nextId = 1;
const food = (name: string, extra: Partial<Food> = {}): Food => ({
  id: nextId++, name, brand: "", serving: "1 serving", kcal: 100, protein_g: 0, carbs_g: 0, fat_g: 0,
  barcode: null, source: "manual", use_count: 0, last_used: null, ...extra,
});
const names = (foods: Food[]) => foods.map((f) => f.name);

test("foods you eat often and recently beat alphabetical order", () => {
  const foods = [food("Chicken breast"), food("Chicken salad wrap"), food("Chicken thigh", { use_count: 12, last_used: daysAgo(1) })];
  assert.equal(rankFoods(foods, "chicken", { now: NOW })[0].name, "Chicken thigh");
});

test("recent use outranks the same count a long time ago", () => {
  const foods = [food("Old rice", { use_count: 5, last_used: daysAgo(200) }), food("New rice", { use_count: 5, last_used: daysAgo(2) })];
  assert.deepEqual(names(rankFoods(foods, "rice", { now: NOW })), ["New rice", "Old rice"]);
});

test("a food you usually log for this meal rises", () => {
  const a = food("Eggs", { use_count: 3, last_used: daysAgo(5) });
  const b = food("Toast", { use_count: 3, last_used: daysAgo(5) });
  const ranked = rankFoods([a, b], "", { now: NOW, mealCounts: new Map([[b.id, 5]]) });
  assert.equal(ranked[0].name, "Toast");
});

test("every word must match the name or brand", () => {
  const foods = [food("Chicken salad wrap"), food("Chicken breast"), food("Greek yogurt", { brand: "Fage" })];
  assert.deepEqual(names(rankFoods(foods, "chick wrap")), ["Chicken salad wrap"]);
  assert.deepEqual(names(rankFoods(foods, "fage yog")), ["Greek yogurt"]);
  assert.deepEqual(rankFoods(foods, "zzz"), []);
});

test("matching is case-insensitive and, between equally used foods, an exact name wins", () => {
  const foods = [food("Rice cakes"), food("Rice")];
  assert.equal(rankFoods(foods, "RICE", { now: NOW })[0].name, "Rice");
});

test("what you actually eat beats a never-used exact match", () => {
  const foods = [food("Rice"), food("Rice cakes", { use_count: 9, last_used: daysAgo(1) })];
  assert.equal(rankFoods(foods, "rice", { now: NOW })[0].name, "Rice cakes");
});

test("empty search lists everything, used foods first", () => {
  const foods = [food("Apple"), food("Zucchini", { use_count: 4, last_used: daysAgo(1) })];
  assert.deepEqual(names(rankFoods(foods, "", { now: NOW })), ["Zucchini", "Apple"]);
});

test("limit is respected", () => {
  const foods = Array.from({ length: 100 }, (_, i) => food(`Food ${i}`));
  assert.equal(rankFoods(foods, "", {}, 40).length, 40);
});
