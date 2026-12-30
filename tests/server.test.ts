import assert from "node:assert/strict";
import { test } from "node:test";
import { sumEntries } from "../server/db.ts";
import { HttpError, date, ids, isDate, macros, num, str } from "../server/http.ts";
import type { Entry } from "../src/types.ts";

const entry = (servings: number, kcal: number, p = 0): Entry => ({
  id: 1, date: "2026-12-18", food_id: null, name: "x", serving: "", servings, note: "", brand: "", description: "", photo_id: null, kcal, protein_g: p, carbs_g: 0, fat_g: 0,
});

test("day totals multiply per-serving macros by servings", () => {
  assert.deepEqual(sumEntries([entry(1.5, 380, 32), entry(1, 620, 48)]), { kcal: 1190, protein_g: 96, carbs_g: 0, fat_g: 0 });
  assert.deepEqual(sumEntries([]), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
});

test("totals do not drift on fractional servings", () => {
  assert.equal(sumEntries([entry(0.1, 3), entry(0.2, 3)]).kcal, 0.9);
});

test("dates must be real calendar days", () => {
  assert.ok(isDate("2028-02-29"));
  assert.ok(!isDate("2027-02-29"));
  assert.ok(!isDate("2026-13-01"));
  assert.ok(!isDate("2026-1-1"));
  assert.ok(!isDate(20261218));
  assert.throws(() => date("nope"), HttpError);
});

test("numbers are bounded and must be numeric", () => {
  assert.equal(num("12.5", "x"), 12.5);
  assert.throws(() => num(-1, "x"), HttpError);
  assert.throws(() => num("abc", "x"), HttpError);
  assert.throws(() => num(Infinity, "x"), HttpError);
  assert.throws(() => num("", "x"), HttpError);
});

test("food macros need calories; other macros default to 0", () => {
  assert.deepEqual(macros({ kcal: 100 }), { kcal: 100, protein_g: 0, carbs_g: 0, fat_g: 0 });
  assert.throws(() => macros({ protein_g: 5 }), HttpError);
  assert.deepEqual(macros({ protein_g: 5 }, true), { protein_g: 5 });
});

test("an optional note can be empty, free text, and is length limited", () => {
  assert.equal(str(undefined, "note", { max: 200 }), "");
  assert.equal(str("  pre-workout, shared with Sam ", "note", { max: 200 }), "pre-workout, shared with Sam");
  assert.throws(() => str("n".repeat(201), "note", { max: 200 }), HttpError);
});

test("text is trimmed and length limited", () => {
  assert.equal(str("  hi ", "x"), "hi");
  assert.throws(() => str("a".repeat(201), "x"), HttpError);
  assert.throws(() => str("   ", "x", { required: true }), HttpError);
});

test("id lists are deduplicated and capped", () => {
  assert.deepEqual(ids([3, 3, 4]), [3, 4]);
  assert.throws(() => ids([]), HttpError);
  assert.throws(() => ids(Array.from({ length: 201 }, (_, i) => i + 1)), HttpError);
  assert.throws(() => ids([1, "x"]), HttpError);
});
