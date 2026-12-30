import assert from "node:assert/strict";
import { test } from "node:test";
import { moonPath, moonPhase, paletteFor, skyTime, sunAt } from "../src/sky.ts";

const SF = { lat: 37.77, lon: -122.42 };
const crossing = (from: string, up: boolean) => {
  for (let t = Date.parse(from), end = t + 14 * 3_600_000; t < end; t += 60_000) if (sunAt(t, SF).altitude > -0.833 === up) return t;
  return NaN;
};

test("sunrise and sunset match the almanac within a few minutes", () => {
  // San Francisco, 29 Dec 2026: 7:24 and 16:59 Pacific. 21 Jun 2026: 5:48 and 20:35.
  for (const [from, up, expected] of [["2026-12-29T12:00Z", true, "2026-12-29T15:24Z"], ["2026-12-29T20:00Z", false, "2026-12-30T00:59Z"], ["2026-06-21T09:00Z", true, "2026-06-21T12:48Z"], ["2026-06-21T20:00Z", false, "2026-06-22T03:35Z"]] as const) {
    assert.ok(Math.abs(crossing(from, up) - Date.parse(expected)) < 4 * 60_000, `${expected} got ${new Date(crossing(from, up)).toISOString()}`);
  }
});

test("day and night progress run from 0 to 1 and never overlap", () => {
  let last = -1;
  for (let m = 0; m < 1440; m += 10) {
    const s = sunAt(Date.parse("2026-12-29T08:00Z") + m * 60_000, SF);
    assert.equal((s.day === null) !== (s.night === null), true);
    const p = (s.day ?? s.night)!;
    assert.ok(p >= -1e-9 && p <= 1 + 1e-9, String(p));
    if (s.day !== null) (assert.ok(s.day > last), (last = s.day));
  }
  for (const lat of [-89, -60, 0, 60, 70, 89]) for (const day of ["2026-06-21", "2026-12-21"]) {
    const s = sunAt(Date.parse(day + "T12:00Z"), { lat, lon: 0 });
    assert.ok(Number.isFinite(s.altitude) && Number.isFinite((s.day ?? s.night)!), `${lat} ${day}`);
  }
});

test("the moon's phase is right on known dates", () => {
  assert.ok(Math.abs(moonPhase(Date.parse("2026-12-24T01:28Z")) - 0.5) < 0.03, "full moon");
  const dark = moonPhase(Date.parse("2027-01-07T20:24Z"));
  assert.ok(dark < 0.03 || dark > 0.97, "new moon");
  for (const p of [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9]) assert.match(moonPath(p, 14), /^M0 -14A[\d. ]+/);
});

test("the sky changes without jumps, and stays dark enough for pale text", () => {
  const lum = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const rising of [true, false]) {
    let prev = paletteFor(-20, rising);
    for (let a = -20; a <= 60; a += 0.25) {
      const p = paletteFor(a, rising);
      assert.ok(Math.abs(lum(p.bg) - lum(prev.bg)) < 0.004 && Math.abs(p.stars - prev.stars) < 0.05, `jump at ${a}`);
      assert.ok(lum(p.bg) < 0.03, `too bright at ${a}`);
      prev = p;
    }
  }
});

test("a time of day can be previewed", () => {
  const now = new Date(2026, 11, 29, 9, 0).getTime();
  assert.equal(new Date(skyTime(now, "18:30", 0)).getHours(), 18);
  assert.equal(skyTime(now, null, 0), now);
  assert.equal(skyTime(now, "junk", 0), now);
});
