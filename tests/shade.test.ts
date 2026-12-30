import assert from "node:assert/strict";
import { test } from "node:test";
import { N, PAD, restingShadow } from "../src/shade.ts";

const SIZE = N + 2 * PAD;
const draw = (inside: (x: number, y: number) => boolean) => Uint8Array.from({ length: N * N }, (_, i) => (inside(i % N, Math.floor(i / N)) ? 255 : 0));
const at = (s: ArrayLike<number>, x: number, y: number) => s[(y + PAD) * SIZE + x + PAD];

test("a cup is shaded under its base only, not down its sides or behind it", () => {
  // Tapered: 40 wide at the top (y 6), 24 wide at the bottom (y 56).
  const cup = restingShadow(draw((x, y) => y >= 6 && y <= 56 && Math.abs(x - 32) < 20 - ((y - 6) / 50) * 8));
  assert.ok(at(cup, 32, 57) > 120, "dark at the base");
  assert.equal(at(cup, 32, 30), 0, "nothing behind the cup");
  assert.equal(at(cup, 32, 2), 0, "nothing above");
  assert.ok(at(cup, 54, 30) === 0 && at(cup, 10, 30) === 0, "nothing beside it");
  assert.ok(at(cup, 32, 63) < 30, "fades out quickly");
});

test("two dishes each get their own shadow at their own height", () => {
  const oval = (cx: number, cy: number, rx: number, ry: number) => (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const [bowl, dish] = [oval(24, 28, 22, 16), oval(54, 48, 8, 7)];
  const s = restingShadow(draw((x, y) => bowl(x, y) || dish(x, y)));
  assert.ok(at(s, 24, 45) > 90, "under the bowl");
  assert.ok(at(s, 54, 56) > 90, "under the dish");
  assert.ok(at(s, 26, 56) < 20, "not at the dish's height under the bowl");
});

test("an empty picture casts nothing", () => assert.ok(restingShadow(new Uint8Array(N * N)).every((v) => v === 0)));

test("a mug's handle does not cast a floating shadow", () => {
  const s = restingShadow(draw((x, y) => (y >= 10 && y <= 54 && x >= 12 && x <= 42) || (y >= 18 && y <= 36 && x >= 43 && x <= 49)));
  assert.ok(at(s, 27, 55) > 120);
  assert.ok(at(s, 47, 38) < 12, String(at(s, 47, 38)));
});
