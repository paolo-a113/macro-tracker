import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { addDays, longDate, todayStr } from "../dates.ts";
import { fmt } from "../format.ts";
import type { Targets } from "../types.ts";
import { energyPlan, recompPlan } from "../energy.ts";
import { DateField, RangeField } from "./Calendar.tsx";
import { ImportCard } from "./ImportCard.tsx";
import { MacroIcon, Pcf } from "./Macros.tsx";

const FIELDS = [
  ["bmr", "BMR", "kcal at rest"],
  ["activity", "Activity", "multiplier"],
  ["deficit_goal", "Target deficit", "green"],
  ["deficit_min", "Min. deficit", "or red"],
  ["recomp_deficit", "Max deficit", "green"],
  ["recomp_surplus", "Max surplus", "yellow"],
  ["protein_g", "Protein (g)", "at least"],
  ["carbs_g", "Carbs (g)", "at most"],
  ["fat_g", "Fat (g)", "at most"],
  ["creatine_min", "Creatine g", "at least"],
  ["sodium_max", "Sodium mg", "at most"],
  ["sugar_max", "Sugar g", "at most"],
  ["workout_pct", "Workout credit %", "of the burn is added"],
] as const;

const OPTIONAL = new Set<string>(["creatine_min", "sodium_max", "sugar_max", "workout_pct"]);

export function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({ bmr: "", activity: "1.35", deficit_goal: "500", deficit_min: "150", recomp_deficit: "250", recomp_surplus: "150", protein_g: "", carbs_g: "", fat_g: "", creatine_min: "", sodium_max: "", sugar_max: "", workout_pct: "" });
  const [from, setFrom] = useState(todayStr());
  const [history, setHistory] = useState<(Targets & { effective_from: string })[]>([]);
  const [msg, setMsg] = useState("");
  const [mode, setMode] = useState<"cut" | "recomp">("cut");
  const [exportFrom, setExportFrom] = useState(addDays(todayStr(), -89));
  const [exportTo, setExportTo] = useState(todayStr());

  const load = async () => {
    const r = await api.targets(todayStr());
    setHistory(r.history);
    setMode(r.current?.mode === "recomp" ? "recomp" : "cut");
    if (r.current) setValues({ bmr: String(r.current.bmr ?? ""), activity: String(r.current.activity ?? 1.35), deficit_goal: String(r.current.deficit_goal ?? 500), deficit_min: String(r.current.deficit_min ?? 150), recomp_deficit: String(r.current.recomp_deficit ?? 250), recomp_surplus: String(r.current.recomp_surplus ?? 150), protein_g: String(r.current.protein_g), carbs_g: String(r.current.carbs_g), fat_g: String(r.current.fat_g), creatine_min: String(r.current.creatine_min ?? ""), sodium_max: String(r.current.sodium_max ?? ""), sugar_max: String(r.current.sugar_max ?? ""), workout_pct: String(r.current.workout_pct ?? "") });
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
    if (mode === "cut" && m.deficit_min! > m.deficit_goal!) return setMsg("The minimum deficit can't be more than the target deficit.");
    const { kcal, kcal_max } = mode === "recomp" ? recompPlan(m.bmr!, m.activity!, m.recomp_deficit!, m.recomp_surplus!) : energyPlan(m.bmr!, m.activity!, m.deficit_goal!, m.deficit_min!);
    Object.assign(m, { kcal, kcal_max, mode });
    try {
      await api.setTargets(from, m as unknown as Targets);
      setMsg(`Saved. These apply from ${longDate(from)} onward; earlier days keep their old targets.`);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save");
    }
  }

  const n = (k: string) => (values[k].trim() === "" ? NaN : Number(values[k]));
  const [bmr, activity, goal, min, under, over] = ["bmr", "activity", "deficit_goal", "deficit_min", "recomp_deficit", "recomp_surplus"].map(n);
  const base = bmr > 0 && activity >= 1;
  const cut = base && mode === "cut" && goal >= 0 && min >= 0 && min <= goal ? energyPlan(bmr, activity, goal, min) : null;
  const recomp = base && mode === "recomp" && under >= 0 && over >= 0 ? recompPlan(bmr, activity, under, over) : null;
  // Each mode shows its own two calorie rules.
  const hidden: string[] = mode === "cut" ? ["recomp_deficit", "recomp_surplus"] : ["deficit_goal", "deficit_min"];

  return (
    <div className="stack narrow rise">
      <h1 className="title">Settings</h1>
      <div className="card form">
        <h3>Daily targets</h3>
        <div className="seg" role="group" aria-label="Goal">
          {(
            [
              ["cut", "Lose weight"],
              ["recomp", "Recomp"],
            ] as const
          ).map(([id, text]) => (
            <button key={id} type="button" className={mode === id ? "active" : ""} aria-pressed={mode === id} onClick={() => setMode(id)}>
              {text}
            </button>
          ))}
        </div>
        {[FIELDS.slice(0, 2), FIELDS.slice(2, 6).filter(([k]) => !hidden.includes(k)), FIELDS.slice(6, 9), FIELDS.slice(9, 12), FIELDS.slice(12)].map((group) => (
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
        {cut && (
          <p className="note plan">
            A rest day burns about <b>{fmt(cut.burn)}</b>. Your goal is <b>{fmt(cut.kcal)}</b>, and over <b>{fmt(cut.kcal_max)}</b> is red.
          </p>
        )}
        {recomp && (
          <p className="note plan">
            A rest day burns about <b>{fmt(recomp.burn)}</b>. Green is <b>{fmt(recomp.floor)}</b> to <b>{fmt(recomp.kcal)}</b>, and over <b>{fmt(recomp.kcal_max)}</b> is red.
          </p>
        )}
        <DateField label="Applies from" value={from} onChange={setFrom} />
        <button className="primary" onClick={save}>
          Save targets
        </button>
        {msg && <p className="note">{msg}</p>}
        {history.length > 0 && (
          <ul className="history">
            {history.map((h) => (
              <li key={h.effective_from}>
                <b>{longDate(h.effective_from)}</b> · {h.mode === "recomp" ? "Recomp " : ""}{fmt(h.kcal)}{h.kcal_max ? `–${fmt(h.kcal_max)}` : ""} kcal · <Pcf p={h.protein_g} c={h.carbs_g} f={h.fat_g} />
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
