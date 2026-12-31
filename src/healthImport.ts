/**
 * Picks the workouts out of an Apple Health export, on the phone. The file holds far more (including medical records)
 * and unpacks to over a gigabyte, so it is read as a stream and only the workouts are kept.
 */
import type { NewWorkout } from "./types.ts";

const EXPORT_NAME = /(^|\/)export\.xml$/;

async function view(blob: Blob, start: number, end: number) {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

/** The decompressed bytes of export.xml inside a zip, found through the zip's central directory. */
async function openExportXml(zip: Blob): Promise<ReadableStream<Uint8Array>> {
  const notZip = () => new Error("That doesn't look like a complete zip file.");
  const tailStart = Math.max(0, zip.size - 66_000);
  const tail = await view(zip, tailStart, zip.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw notZip();

  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  const tooBig = () => new Error("This export is too large to read here.");
  if (offset === 0xffffffff) throw tooBig();
  const dir = await view(zip, offset, offset + size);
  for (let at = 0; at + 46 <= dir.byteLength; ) {
    if (dir.getUint32(at, true) !== 0x02014b50) throw notZip();
    const method = dir.getUint16(at + 10, true);
    const compressed = dir.getUint32(at + 20, true);
    const nameLength = dir.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, nameLength));
    if (EXPORT_NAME.test(name)) {
      if (compressed === 0xffffffff) throw tooBig();
      const local = dir.getUint32(at + 42, true);
      const header = await view(zip, local, local + 30);
      const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      const data = zip.slice(start, start + compressed).stream();
      if (method === 0) return data;
      if (method !== 8) throw new Error("Unsupported zip compression.");
      return data.pipeThrough(new DecompressionStream("deflate-raw"));
    }
    at += 46 + nameLength + dir.getUint16(at + 30, true) + dir.getUint16(at + 32, true);
  }
  throw new Error("That zip has no export.xml. Is it an Apple Health export?");
}

const attributes = (tag: string): Record<string, string> => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const round = (n: number, places = 0) => Math.round(n * 10 ** places) / 10 ** places;

/** "HKWorkoutActivityTypeTraditionalStrengthTraining" reads as "Traditional strength training". */
const typeName = (raw: string) => {
  const words = raw.replace("HKWorkoutActivityType", "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "Workout";
};

/** Feed it the export line by line; it collects the workouts on or after `since` that burned something. */
export function workoutCollector(since: string) {
  const found: NewWorkout[] = [];
  let open: (NewWorkout & { active: boolean }) | null = null;
  const finish = () => {
    if (open && open.kcal > 0) {
      const { active: _, ...w } = open;
      found.push({ ...w, kcal: round(w.kcal) });
    }
    open = null;
  };
  return {
    line(line: string) {
      if (line.includes("<Workout ")) {
        finish();
        const a = attributes(line);
        const date = a.startDate?.slice(0, 10) ?? "";
        if (date < since) return;
        const minutes = Number(a.duration) * (a.durationUnit === "hr" ? 60 : a.durationUnit === "s" ? 1 / 60 : 1);
        open = { date, start: a.startDate, type: typeName(a.workoutActivityType ?? ""), minutes: minutes > 0 ? round(minutes) : null, distance_mi: null, kcal: Number(a.totalEnergyBurned) || 0, source: a.sourceName ?? "", active: false };
        if (line.trimEnd().endsWith("/>")) finish();
      } else if (!open) return;
      else if (line.includes("<WorkoutStatistics ")) {
        const a = attributes(line);
        const sum = Number(a.sum);
        if (!Number.isFinite(sum)) return;
        // Active energy only: what was burned on top of resting.
        if (a.type === "HKQuantityTypeIdentifierActiveEnergyBurned") Object.assign(open, { kcal: a.unit === "kJ" ? sum / 4.184 : sum, active: true });
        else if (a.type === "HKQuantityTypeIdentifierDistanceWalkingRunning" || a.type === "HKQuantityTypeIdentifierDistanceCycling") {
          const miles = a.unit === "km" ? sum / 1.60934 : sum;
          if (miles > 0.05) open.distance_mi = round(miles, 1);
        }
      } else if (line.includes("</Workout>")) finish();
    },
    result() {
      finish();
      return found;
    },
  };
}

export async function readWorkouts(file: Blob, since: string, onProgress?: (bytes: number) => void): Promise<NewWorkout[]> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const bytes = head[0] === 0x50 && head[1] === 0x4b ? await openExportXml(file) : file.stream();
  const reader = bytes.getReader();
  const decoder = new TextDecoder();
  const collect = workoutCollector(since);
  let rest = "";
  let total = 0;
  let sawHealth = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    onProgress?.(total);
    const parts = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = parts.pop()!;
    sawHealth ||= parts.some((l) => l.includes("<HealthData"));
    for (const line of parts) collect.line(line);
  }
  collect.line(rest);
  if (!sawHealth) throw new Error("That file isn't an Apple Health export.");
  return collect.result();
}
