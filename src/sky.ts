/** Works out what the sky should look like right now. Pure functions, no browser needed. */

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const SYNODIC_MONTH = 29.530588853;

export interface Place {
  lat: number;
  lon: number;
}

export interface Sun {
  /** Degrees above the horizon. */
  altitude: number;
  /** 0 at sunrise, 1 at sunset; null at night. */
  day: number | null;
  /** 0 at sunset, 1 at the next sunrise; null by day. */
  night: number | null;
  rising: boolean;
}

/** Sun position from the usual low-precision almanac formulas: good to a fraction of a degree. */
export function sunAt(time: number, { lat, lon }: Place): Sun {
  const d = (time - Date.UTC(2000, 0, 1, 12)) / DAY_MS;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const tilt = 23.439 * RAD;
  const dec = Math.asin(Math.sin(tilt) * Math.sin(L));
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(L), Math.cos(L)) / RAD;
  const sidereal = (18.697374558 + 24.06570982441908 * d) * 15;
  const hour = ((((sidereal + lon - ra + 180) % 360) + 360) % 360) - 180;
  const phi = lat * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hour * RAD)) / RAD;
  // Hour angle of sunrise and sunset. Clamped, so polar summers and winters still get an answer.
  const c = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  const half = Math.min(179, Math.max(1, Math.acos(Math.min(1, Math.max(-1, c))) / RAD));
  const isDay = Math.abs(hour) <= half;
  return {
    altitude,
    day: isDay ? (hour + half) / (2 * half) : null,
    night: isDay ? null : ((hour > 0 ? hour : hour + 360) - half) / (360 - 2 * half),
    rising: hour < 0,
  };
}

/** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonPhase(time: number): number {
  const age = (time - Date.UTC(2000, 0, 6, 18, 14)) / DAY_MS / SYNODIC_MONTH;
  return age - Math.floor(age);
}

/** The lit part of a moon of radius r centred on 0,0. */
export function moonPath(phase: number, r: number): string {
  const waxing = phase < 0.5;
  const p = waxing ? phase : 1 - phase;
  const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r;
  const outer = waxing ? 1 : 0;
  const inner = p < 0.25 ? 1 - outer : outer;
  return `M0 ${-r}A${r} ${r} 0 0 ${outer} 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${inner} 0 ${-r}Z`;
}

/** Colours are #rrggbbaa. Always dark enough for the pale text that sits straight on the sky. */
interface Palette {
  bg: string;
  left: string;
  right: string;
  low: string;
  hill1: string;
  hill2: string;
  hill3: string;
  tint: string;
  sun: string;
  stars: number;
  mist: number;
  flies: number;
  clouds: number;
}

const NIGHT: Palette = { bg: "#150c1eff", left: "#8c46c85c", right: "#e65aa03d", low: "#5a32aa66", hill1: "#2d1b43ff", hill2: "#231436ff", hill3: "#180d25ff", tint: "#ffffffff", sun: "#ff9d6eff", stars: 1, mist: 1, flies: 1, clouds: 0 };
const DUSK: Palette = { bg: "#1d1030ff", left: "#7a3fc066", right: "#e8508f5c", low: "#d8507f73", hill1: "#3b2152ff", hill2: "#2c1840ff", hill3: "#1c0f2bff", tint: "#ffb3d0ff", sun: "#ff8a62ff", stars: 0.55, mist: 0.9, flies: 0.7, clouds: 0.25 };
const SUNSET: Palette = { bg: "#2a1535ff", left: "#8a4a9e61", right: "#f0705c5c", low: "#ff94588c", hill1: "#4d2a4fff", hill2: "#38203fff", hill3: "#22132cff", tint: "#ffb48fff", sun: "#ff9a5eff", stars: 0.12, mist: 0.7, flies: 0.15, clouds: 0.7 };
const GOLDEN: Palette = { bg: "#2a1c38ff", left: "#6f5aa85c", right: "#e896524d", low: "#ffb46a73", hill1: "#4a3350ff", hill2: "#37263fff", hill3: "#231729ff", tint: "#ffd2a0ff", sun: "#ffc27dff", stars: 0, mist: 0.4, flies: 0, clouds: 0.8 };
const DAWN: Palette = { bg: "#1a1434ff", left: "#5a4fc05c", right: "#e0789c52", low: "#f099a06b", hill1: "#352650ff", hill2: "#281c40ff", hill3: "#1a122cff", tint: "#ffc4d4ff", sun: "#ffb08cff", stars: 0.5, mist: 1, flies: 0.4, clouds: 0.3 };
const SUNRISE: Palette = { bg: "#271a3cff", left: "#6f5ab05c", right: "#ee907f52", low: "#ffbd947a", hill1: "#463058ff", hill2: "#342344ff", hill3: "#211630ff", tint: "#ffd0bcff", sun: "#ffc09aff", stars: 0.08, mist: 1, flies: 0, clouds: 0.6 };
const MORNING: Palette = { bg: "#262040ff", left: "#6470b852", right: "#d8a87a42", low: "#ffcf9c57", hill1: "#40365eff", hill2: "#30284aff", hill3: "#201a34ff", tint: "#ffe2c0ff", sun: "#ffdcb0ff", stars: 0, mist: 0.6, flies: 0, clouds: 0.8 };
const DAY: Palette = { bg: "#222446ff", left: "#5f74c452", right: "#7f98de45", low: "#7d8fd65c", hill1: "#363a63ff", hill2: "#2a2d50ff", hill3: "#1d1e38ff", tint: "#cfdcffff", sun: "#ffeccfff", stars: 0, mist: 0.25, flies: 0, clouds: 1 };

const evening: [number, Palette][] = [[-14, NIGHT], [-5, DUSK], [0, SUNSET], [9, GOLDEN], [24, DAY]];
const morning: [number, Palette][] = [[-14, NIGHT], [-5, DAWN], [0, SUNRISE], [9, MORNING], [24, DAY]];

function mixColor(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 9; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16);
    const y = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(x + (y - x) * t)
      .toString(16)
      .padStart(2, "0");
  }
  return out;
}

export function paletteFor(altitude: number, rising: boolean): Palette {
  const stops = rising ? morning : evening;
  if (altitude <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [top, to] = stops[i];
    const [bottom, from] = stops[i - 1];
    if (altitude > top) continue;
    const t = (altitude - bottom) / (top - bottom);
    return Object.fromEntries(
      (Object.keys(from) as (keyof Palette)[]).map((k) => {
        const [a, b] = [from[k], to[k]];
        return [k, typeof a === "string" ? mixColor(a, b as string, t) : a + ((b as number) - a) * t];
      }),
    ) as unknown as Palette;
  }
  return DAY;
}

/** Height along the arc, 0 at the horizon and 1 at the top. It climbs fast, so most of the day is spent up high. */
export const arc = (progress: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, progress))) ** 0.4;

/** Where the sun is likely overhead for this clock, until the server says better. */
export const guessPlace = (time: number): Place => ({ lat: 37, lon: -new Date(time).getTimezoneOffset() / 4 });

/** `?sky=18:30` shows that time of day, `?sky=cycle` plays a whole day in 30 seconds. Handy for a look around. */
export function skyTime(now: number, param: string | null, since: number): number {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const hm = /^(\d{1,2}):(\d{2})$/.exec(param ?? "");
  if (hm) return midnight + (Number(hm[1]) * 60 + Number(hm[2])) * 60_000;
  if (param === "cycle") return midnight + (((now - since) / 30_000 + 0.2) % 1) * DAY_MS;
  return now;
}
