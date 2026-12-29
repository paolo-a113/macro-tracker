import { Download } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { addDays, todayStr } from "../dates.ts";
import { fmt } from "../format.ts";
import { soft, spring } from "../motion.tsx";
import type { Macros } from "../types.ts";

const FIELDS = [
  ["kcal", "Calories"],
  ["protein_g", "Protein (g)"],
  ["carbs_g", "Carbs (g)"],
  ["fat_g", "Fat (g)"],
] as const;

export function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({ kcal: "", protein_g: "", carbs_g: "", fat_g: "" });
  const [from, setFrom] = useState(todayStr());
  const [history, setHistory] = useState<(Macros & { effective_from: string })[]>([]);
  const [msg, setMsg] = useState("");
  const [exportFrom, setExportFrom] = useState(addDays(todayStr(), -89));
  const [exportTo, setExportTo] = useState(todayStr());

  const load = async () => {
    const r = await api.targets(todayStr());
    setHistory(r.history);
    if (r.current) setValues({ kcal: String(r.current.kcal), protein_g: String(r.current.protein_g), carbs_g: String(r.current.carbs_g), fat_g: String(r.current.fat_g) });
  };
  useEffect(() => {
    void load();
  }, []);

  async function save() {
    const m: Record<string, number> = {};
    for (const [k, label] of FIELDS) {
      const n = Number(values[k]);
      if (values[k].trim() === "" || !Number.isFinite(n) || n < 0) return setMsg(`${label} must be a number, 0 or more.`);
      m[k] = n;
    }
    try {
      await api.setTargets(from, m as unknown as Macros);
      setMsg(`Saved. These apply from ${from} onward; earlier days keep their old targets.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save");
    }
  }

  return (
    <motion.div className="stack narrow" {...soft} transition={spring}>
      <h1 className="title">Settings</h1>
      <div className="card form">
        <h3>Daily targets</h3>
        <div className="row4">
          {FIELDS.map(([k, label]) => (
            <label key={k}>
              {label}
              <input inputMode="decimal" value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <label>
          Applies from
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <button className="primary" onClick={save}>
          Save targets
        </button>
        {msg && <p className="note">{msg}</p>}
        {history.length > 0 && (
          <ul className="history">
            {history.map((h) => (
              <li key={h.effective_from}>
                <b>{h.effective_from}</b> · {fmt(h.kcal)} kcal · P {fmt(h.protein_g)} C {fmt(h.carbs_g)} F {fmt(h.fat_g)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card form">
        <h3>Export daily totals</h3>
        <p className="note">Date, calories, protein, carbs, fat per logged day. The same shape your fitness dashboard imports.</p>
        <div className="row2">
          <label>
            From
            <input type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)} />
          </label>
        </div>
        <a className="button secondary" href={`/api/export.csv?from=${exportFrom}&to=${exportTo}`} download>
          <Download /> Download CSV
        </a>
      </div>
    </motion.div>
  );
}
