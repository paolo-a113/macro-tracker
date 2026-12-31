import { Upload } from "lucide-react";
import { useState } from "react";
import { api } from "../api.ts";
import { addDays, todayStr } from "../dates.ts";
import { readWorkouts } from "../healthImport.ts";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ImportCard() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(file: File) {
    setBusy(true);
    setStatus("Reading your export…");
    // Reading takes a while; try to stop the screen sleeping part way through.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    try {
      const logged = await api.days(addDays(todayStr(), -399), todayStr());
      let shown = 0;
      const found = await readWorkouts(file, logged[0]?.date ?? addDays(todayStr(), -60), (bytes) => {
        const mb = Math.floor(bytes / 50e6) * 50;
        if (mb > shown) setStatus(`Reading your export… ${(shown = mb)} MB`);
      });
      const r = await api.importWorkouts(found);
      setStatus(
        r.added
          ? `${count(r.added, "new workout")} on ${count(r.days, "day")}.${r.replaced ? ` ${count(r.replaced, "typed entry").replace("entrys", "entries")} replaced by your watch's numbers.` : ""}`
          : "No new workouts. You're up to date.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not read that file");
    } finally {
      void awake?.release();
      setBusy(false);
    }
  }

  return (
    <div className="card form">
      <h3>Import workouts</h3>
      <p className="note">In the Health app, tap your picture, then Export All Health Data, and save it to Files. The file is read here on your device; only workouts are sent. Keep this screen open while it reads.</p>
      <label className={`filebtn ${busy ? "breathe" : ""}`}>
        <Upload /> {busy ? "Reading…" : "Choose export.zip"}
        <input
          type="file"
          accept=".zip,.xml"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(file);
          }}
        />
      </label>
      {status && (
        <p className="note" role="status">
          {status}
        </p>
      )}
    </div>
  );
}
