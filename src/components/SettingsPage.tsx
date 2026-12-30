import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { addDays, longDate, todayStr } from "../dates.ts";
import { fmt } from "../format.ts";
import type { Targets } from "../types.ts";
import { DateField, RangeField } from "./Calendar.tsx";
import { MacroIcon, Pcf } from "./Macros.tsx";

const FIELDS = [
  ["kcal", "Calories", "goal"],
  ["kcal_max", "Max kcal", "yellow up to"],
  ["protein_g", "Protein (g)", "at least"],
  ["carbs_g", "Carbs (g)", "at most"],
  ["fat_g", "Fat (g)", "at most"],
] as const;

export function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({ kcal: "", kcal_max: "", protein_g: "", carbs_g: "", fat_g: "" });
  const [from, setFrom] = useState(todayStr());
  const [history, setHistory] = useState<(Targets & { effective_from: string })[]>([]);
  const [msg, setMsg] = useState("");
  const [exportFrom, setExportFrom] = useState(addDays(todayStr(), -89));
  const [exportTo, setExportTo] = useState(todayStr());

  const load = async () => {
    const r = await api.targets(todayStr());
    setHistory(r.history);
    if (r.current) setValues({ kcal: String(r.current.kcal), kcal_max: String(r.current.kcal_max ?? ""), protein_g: String(r.current.protein_g), carbs_g: String(r.current.carbs_g), fat_g: String(r.current.fat_g) });
  };
  useEffect(() => {
    void load();
  }, []);

  async function save() {
    const m: Record<string, number | null> = {};
    for (const [k, label] of FIELDS) {
      // The max is optional: left empty, anything over the goal is simply over.
      if (k === "kcal_max" && values[k].trim() === "") {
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
        {[FIELDS.slice(0, 2), FIELDS.slice(2)].map((group) => (
          <div key={group[0][0]} className={group.length === 2 ? "row2" : "row3"}>
            {group.map(([k, label, rule]) => (
              <label key={k}>
                <span>
                  {!k.startsWith("kcal") && <MacroIcon kind={k[0] as "p" | "c" | "f"} />} {label} <em>{rule}</em>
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
