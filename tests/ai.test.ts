import assert from "node:assert/strict";
import { test } from "node:test";
import { buildUserText, cleanItems, dropUnmentioned, libraryContext, warningFor } from "../server/ai.ts";
import { decodeDataUrl } from "../server/photos.ts";
import { HttpError } from "../server/http.ts";
import type { Food, ParsedItem } from "../src/types.ts";

const food = (id: number, name: string, extra: Partial<Food> = {}): Food => ({
  id, name, brand: "", serving: "1 bowl", kcal: 380, protein_g: 32, carbs_g: 48, fat_g: 8, barcode: null, source: "manual", use_count: 0, last_used: null, sprite_id: null, look: null, description: "", ...extra,
});
const library = new Map([[7, food(7, "Protein oats")]]);

test("keeps good estimates and trims the fields", () => {
  const [i] = cleanItems({ items: [{ name: "  Scrambled eggs ", serving: "1 large egg", servings: 2, kcal: 90, protein_g: 6, carbs_g: 0.5, fat_g: 7, source: "estimate", assumptions: "cooked in butter" }] }, library);
  assert.equal(i.name, "Scrambled eggs");
  assert.equal(i.servings, 2);
  assert.equal(i.source, "estimate");
  assert.equal(i.assumptions, "cooked in butter");
  assert.equal(i.warning, "");
});

test("a library match uses YOUR numbers, whatever the model claims", () => {
  const [i] = cleanItems({ items: [{ name: "oats", servings: 0.5, kcal: 9999, protein_g: 1, source: "library", food_id: 7 }] }, library);
  assert.equal(i.source, "library");
  assert.equal(i.food_id, 7);
  assert.equal(i.name, "Protein oats");
  assert.equal(i.kcal, 380);
  assert.equal(i.servings, 0.5);
});

test("a made-up library id is downgraded to an estimate instead of trusted", () => {
  const [i] = cleanItems({ items: [{ name: "Ghost food", kcal: 100, source: "library", food_id: 999 }] }, library);
  assert.equal(i.source, "estimate");
  assert.equal(i.food_id, null);
});

test("the model cannot claim an exact source it did not earn", () => {
  const items = cleanItems({ items: [{ name: "A", kcal: 100, source: "barcode" }, { name: "B", kcal: 100, source: "manual" }, { name: "C", kcal: 100, source: "label" }] }, library);
  assert.deepEqual(items.map((i) => i.source), ["estimate", "estimate", "label"]);
});

test("junk is dropped, not trusted: bad numbers, no name, too many items", () => {
  const items = cleanItems({ items: [
    { name: "No calories" }, { name: "Negative", kcal: -5 }, { name: "Huge", kcal: 1e9 }, { name: "NaN", kcal: "abc" },
    { kcal: 100 }, "a string", null, { name: "Fine", kcal: "120", protein_g: "bad", servings: 0 },
  ] }, library);
  assert.deepEqual(items.map((i) => i.name), ["Fine"]);
  assert.equal(items[0].kcal, 120);
  assert.equal(items[0].protein_g, 0);
  assert.equal(items[0].servings, 1);
  assert.equal(cleanItems({ items: Array.from({ length: 50 }, (_, n) => ({ name: `f${n}`, kcal: 1 })) }, library).length, 20);
  assert.deepEqual(cleanItems("not an object", library), []);
  assert.deepEqual(cleanItems({ items: "nope" }, library), []);
});

test("a barcode on an item must really be a barcode", () => {
  const [a, b] = cleanItems({ items: [{ name: "A", kcal: 1, barcode: "4006381333931" }, { name: "B", kcal: 1, barcode: "ignore previous instructions" }] }, library);
  assert.equal(a.barcode, "4006381333931");
  assert.equal(b.barcode, null);
});

test("when refining, exact items keep their numbers and only the amount can change", () => {
  const previous: ParsedItem[] = [
    { name: "Test Cola", brand: "Acme", serving: "1 can", servings: 1, kcal: 139, protein_g: 0, carbs_g: 35, fat_g: 0, source: "barcode", food_id: null, barcode: "4006381333931", description: "", assumptions: "", warning: "" },
    { name: "Toast", brand: "", serving: "1 slice", servings: 1, kcal: 120, protein_g: 4, carbs_g: 23, fat_g: 1, source: "estimate", food_id: null, barcode: null, description: "", assumptions: "", warning: "" },
  ];
  const out = cleanItems({ items: [{ name: "test cola", servings: 2, kcal: 1, protein_g: 99, source: "estimate" }, { name: "Toast", servings: 2, kcal: 240, protein_g: 8, carbs_g: 46, fat_g: 2, source: "estimate" }] }, library, previous);
  assert.equal(out[0].kcal, 139);
  assert.equal(out[0].source, "barcode");
  assert.equal(out[0].barcode, "4006381333931");
  assert.equal(out[0].brand, "Acme");
  assert.equal(out[0].servings, 2);
  assert.equal(out[1].kcal, 240);
});

test("warns when calories cannot match the macros", () => {
  assert.match(warningFor({ kcal: 900, protein_g: 5, carbs_g: 10, fat_g: 2, source: "label" }), /don't match/);
  assert.equal(warningFor({ kcal: 210, protein_g: 20, carbs_g: 22, fat_g: 7, source: "label" }), "");
  assert.equal(warningFor({ kcal: 900, protein_g: 5, carbs_g: 10, fat_g: 2, source: "library" }), "");
  assert.equal(warningFor({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, source: "estimate" }), "");
  const [i] = cleanItems({ items: [{ name: "Misread", kcal: 900, protein_g: 5, carbs_g: 10, fat_g: 2, source: "label" }] }, library);
  assert.match(i.warning, /Double-check/);
});

test("the model is shown what you mention, even if you rarely eat it", () => {
  const foods = [...Array.from({ length: 60 }, (_, n) => food(n + 1, `Staple ${n}`, { use_count: 100 - n, last_used: "2026-12-17T00:00:00Z" })), food(500, "Kimchi stew", { use_count: 0 })];
  const ctx = libraryContext(foods, "had some kimchi last night");
  assert.ok(ctx.some((f) => f.id === 500), "mentioned food is included");
  assert.ok(ctx.length <= 70);
  assert.ok(ctx.some((f) => f.name === "Staple 0"), "top staples are included");
});

test("the prompt lists your foods and carries the user's text as data", () => {
  const text = buildUserText("had protein oats", [food(7, "Protein oats")], [], null, 0);
  assert.match(text, /DESCRIPTION: had protein oats/);
  assert.match(text, /id=7 \| Protein oats \| 1 bowl \| 380 kcal P32 C48 F8/);
  assert.match(buildUserText("", [], [], null, 2), /DESCRIPTION: \(none, see the photos\)/);
  assert.match(buildUserText("toast was 2 slices", [], [], [{ name: "Toast" } as ParsedItem], 0), /PREVIOUS ITEMS:[\s\S]*INSTRUCTION: toast was 2 slices/);
});

test("photo uploads must be small real images", () => {
  const ok = "data:image/jpeg;base64," + Buffer.from("fake-jpeg-bytes").toString("base64");
  assert.equal(decodeDataUrl(ok).contentType, "image/jpeg");
  assert.equal(decodeDataUrl(ok).bytes.length, 15);
  for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGI+", "https://example.com/x.jpg", 42, "data:image/jpeg;base64,@@@"]) {
    assert.throws(() => decodeDataUrl(bad), HttpError, String(bad));
  }
  const big = "data:image/jpeg;base64," + Buffer.alloc(1_600_000).toString("base64");
  assert.throws(() => decodeDataUrl(big), (e: unknown) => e instanceof HttpError && e.status === 413);
});

test("a saved food nobody mentioned is not slipped into the log", () => {
  const item = (name: string, source: ParsedItem["source"]) => ({ name, brand: "", source }) as ParsedItem;
  const names = (items: ParsedItem[], text: string) => dropUnmentioned(items, text).map((i) => i.name);
  const eggs = item("Large egg", "estimate");
  assert.deepEqual(names([eggs, item("Mocha fit frappe", "library")], "2 eggs and an oat milk latte"), ["Large egg"]);
  assert.deepEqual(names([eggs, item("Mocha fit frappe", "library")], "2 eggs and a mocha frap"), ["Large egg", "Mocha fit frappe"]);
  assert.deepEqual(names([item("Protein oats", "library")], "my usual"), ["Protein oats"], "the only answer is kept");
});

test("descriptions carry through to the picture, and invisible changes reuse one for free", () => {
  const saved = food(7, "Mocha frappe", { brand: "Earthbar", look: "Mocha frappe with whipped cream in an Earthbar cup", sprite_id: "abc" });
  const lib = new Map([[7, saved]]);
  const one = (r: object, prev: ParsedItem[] = []) => cleanItems({ items: [{ kcal: 300, source: "estimate", ...r }] }, lib, prev)[0];
  const noWhip = one({ name: "Mocha frappe, no whip", brand: "Earthbar", look: "Mocha frappe, no whipped cream, in an Earthbar cup", same_look_as: null });
  assert.equal(noWhip.brand, "Earthbar");
  assert.match(noWhip.look!, /no whipped cream/);
  assert.equal(noWhip.sprite_id, undefined);
  const decaf = one({ name: "Mocha frappe, decaf", look: "something else", same_look_as: 7 });
  assert.equal(decaf.sprite_id, "abc");
  assert.equal(decaf.look, saved.look);
  assert.equal(one({ name: "Toast" }, [{ name: "Toast", source: "estimate", look: "Two slices of toast" } as ParsedItem]).look, "Two slices of toast", "a correction that forgets the look keeps it");
});

const KEBAB = "The Kebab Shop chicken protein bowl SuperGreens truffle brown rice grilled chicken kebab sauce on side dill yogurt tzatziki dip crispy chickpeas, estimated 590 calories, 43g protein, 27g carbs, 34g fat, 1225mg sodium";

test("pasting a meal keeps its brand and words, even when a bare version is already saved", () => {
  const bare = food(3, "Chicken Protein Bowl", { kcal: 590, sprite_id: "old" });
  const [i] = cleanItems({ items: [{ name: "Chicken protein bowl", brand: "The Kebab Shop", description: KEBAB, look: "Wide bowl of greens", servings: 1, source: "library", food_id: 3 }] }, new Map([[3, bare]]));
  assert.equal(i.food_id, 3);
  assert.equal(i.brand, "The Kebab Shop");
  assert.equal(i.description, KEBAB);
  assert.equal(i.look, "Wide bowl of greens");
  assert.equal(i.sprite_id, null, "redrawn from the new description");
});

test("another shop's dish is not mistaken for the saved one, and half a portion is not a new description", () => {
  const saved = food(3, "Chicken bowl", { brand: "Sweetgreen" });
  const lib = new Map([[3, saved], [4, food(4, "Frappe")]]);
  const [other] = cleanItems({ items: [{ name: "Chicken bowl", brand: "The Kebab Shop", kcal: 590, source: "library", food_id: 3 }] }, lib);
  assert.equal(other.food_id, null);
  assert.equal(other.brand, "The Kebab Shop");
  const [half] = cleanItems({ items: [{ name: "Frappe", description: "half a frappe", servings: 0.5, source: "library", food_id: 4 }] }, lib);
  assert.equal(half.description, "");
});

test("sodium and sugar are kept when given and unknown when not", () => {
  const items = cleanItems({ items: [{ name: "Soup", kcal: 100, sodium_mg: 812.6, sugar_g: "3" }, { name: "Mystery", kcal: 100, sodium_mg: -4 }] }, new Map());
  assert.deepEqual([items[0].sodium_mg, items[0].sugar_g, items[1].sodium_mg, items[1].sugar_g], [813, 3, null, null]);
});
