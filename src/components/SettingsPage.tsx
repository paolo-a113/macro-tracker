import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { addDays, longDate, todayStr } from "../dates.ts";
import { fmt } from "../format.ts";
import type { Targets } from "../types.ts";
import { DateField, RangeField } from "./Calendar.tsx";
import { ImportCard } from "./ImportCard.tsx";
import { MacroIcon, Pcf } from "./Macros.tsx";

const FIELDS = [
  ["kcal", "Calories", "goal"],
  ["kcal_max", "Max kcal", "yellow up to"],
  ["protein_g", "Protein (g)", "at least"],
  ["carbs_g", "Carbs (g)", "at most"],
  ["fat_g", "Fat (g)", "at most"],
  ["creatine_min", "Creatine g", "at least"],
  ["sodium_max", "Sodium mg", "at most"],
  ["sugar_max", "Sugar g", "at most"],
  ["workout_pct", "Workout credit %", "of the burn is added"],
] as const;

const OPTIONAL = new Set<string>(["kcal_max", "creatine_min", "sodium_max", "sugar_max", "workout_pct"]);

export function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({ kcal: "", kcal_max: "", protein_g: "", carbs_g: "", fat_g: "", creatine_min: "", sodium_max: "", sugar_max: "", workout_pct: "" });
  const [from, setFrom] = useState(todayStr());
  const [history, setHistory] = useState<(Targets & { effective_from: string })[]>([]);
  const [msg, setMsg] = useState("");
  const [exportFrom, setExportFrom] = useState(addDays(todayStr(), -89));
  const [exportTo, setExportTo] = useState(todayStr());

  const load = async () => {
    const r = await api.targets(todayStr());
    setHistory(r.history);
    if (r.current) setValues({ kcal: String(r.current.kcal), kcal_max: String(r.current.kcal_max ?? ""), protein_g: String(r.current.protein_g), carbs_g: String(r.current.carbs_g), fat_g: String(r.current.fat_g), creatine_min: String(r.current.creatine_min ?? ""), sodium_max: String(r.current.sodium_max ?? ""), sugar_max: String(r.current.sugar_max ?? ""), workout_pct: String(r.current.workout_pct ?? "") });
  };
  useEffect(() => {
    void load();
  }, []);

  async function save() {
    const m: Record<string, number | null> = {};
    for (const [k, label] of FIELDS) {
      // Optional: left empty, there is no max or tracker target.
      if (OPTIONAL.has(k) && values[k].trim() === "") {
        m[k] = null;
        continue;
      }
      const n = Number(values[k]);
      if (values[k].trim() === "" || !Number.isFinite(n) || n < 0) return setMsg(`${label} must be a number, 0 or more.`);
      m[k] = n;
    }
    if (m.kcal_max !== null && m.kcal_max! < m.kcal!) return setMsg("The max can't be lower than the calorie goal.");
    try {
      await api.setTargets(from, m as unknown as Targets);
      setMsg(`Saved. These apply from ${longDate(from)} onward; earlier days keep their old targets.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save");
    }
  }

  return (
    <div className="stack narrow rise">
      <h1 className="title">Settings</h1>
      <div className="card form">
        <h3>Daily targets</h3>
        {[FIELDS.slice(0, 2), FIELDS.slice(2, 5), FIELDS.slice(5, 8), FIELDS.slice(8)].map((group) => (
          <div key={group[0][0]} className={group.length === 3 ? "row3" : group.length === 2 ? "row2" : "form"}>
            {group.map(([k, label, rule]) => (
              <label key={k}>
                <span>
                  {(k === "protein_g" || k === "carbs_g" || k === "fat_g") && <MacroIcon kind={k[0] as "p" | "c" | "f"} />} {label} <em>{rule}</em>
                </span>
                <input inputMode="decimal" value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
              </label>
            ))}
          </div>
        ))}
        <DateField label="Applies from" value={from} onChange={setFrom} />
        <button className="primary" onClick={save}>
          Save targets
        </button>
        {msg && <p className="note">{msg}</p>}
        {history.length > 0 && (
          <ul className="history">
            {history.map((h) => (
              <li key={h.effective_from}>
                <b>{longDate(h.effective_from)}</b> · {fmt(h.kcal)}{h.kcal_max ? `–${fmt(h.kcal_max)}` : ""} kcal · <Pcf p={h.protein_g} c={h.carbs_g} f={h.fat_g} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <ImportCard />

      <div className="card form">
        <h3>Export daily totals</h3>
        <p className="note">Date, calories, protein, carbs, fat per logged day. The same shape your fitness dashboard imports.</p>
        <RangeField
          from={exportFrom}
          to={exportTo}
          onChange={(a, b) => {
            setExportFrom(a);
            setExportTo(b);
          }}
        />
        <a className="button secondary" href={`/api/export.csv?from=${exportFrom}&to=${exportTo}`} download>
          <Download /> Download CSV
        </a>
      </div>
    </div>
  );
}
