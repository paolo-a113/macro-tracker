import { Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api.ts";
import { fmt } from "../format.ts";
import { soft, spring } from "../motion.tsx";
import type { Food } from "../types.ts";
import { FoodForm, parseFood, toValues } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { Sheet } from "./Sheet.tsx";

function EditFood(props: { food: Food; onClose: () => void; onChanged: () => void }) {
  const [values, setValues] = useState<FoodValues>(toValues(props.food));
  const [error, setError] = useState("");

  async function save() {
    const parsed = parseFood(values);
    if (typeof parsed === "string") return setError(parsed);
    try {
      await api.updateFood(props.food.id, parsed);
      props.onChanged();
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  async function archive() {
    if (!window.confirm(`Remove “${props.food.name}” from My foods? Your logged history keeps it.`)) return;
    try {
      await api.deleteFood(props.food.id);
      props.onChanged();
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove");
    }
  }

  return (
    <Sheet title={props.food.name} onClose={props.onClose}>
      <div className="form">
        <FoodForm values={values} onChange={setValues} />
        <p className="note">Changing a food does not change what you already logged.</p>
        {error && <p className="error">{error}</p>}
        <button className="primary" onClick={save}>
          Save
        </button>
        <button className="danger" onClick={archive}>
          Remove from My foods
        </button>
      </div>
    </Sheet>
  );
}

export function FoodsPage() {
  const [q, setQ] = useState("");
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [editing, setEditing] = useState<Food | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await api.foods(q);
        if (!cancelled) setFoods(res);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load foods");
      }
    }, q ? 150 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, version]);

  return (
    <motion.div className="stack narrow" {...soft} transition={spring}>
      <h1 className="title">My foods</h1>
      <div className="search-wrap">
        <Search />
        <input className="search" type="search" placeholder="Search your foods" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
      {foods && foods.length === 0 && <p className="card muted">{q ? "No matches." : "Foods you add while logging show up here."}</p>}
      {foods && foods.length > 0 && <ul className="list card">
        {foods.map((f) => (
          <li key={f.id}>
            <button className="row-main" onClick={() => setEditing(f)}>
              <span className="name">
                {f.name}
                {f.brand && <span className="muted"> · {f.brand}</span>}
              </span>
              <span className="sub">
                {f.serving || "serving"} · <span className="pcf">P {fmt(f.protein_g)} C {fmt(f.carbs_g)} F {fmt(f.fat_g)}</span> · logged {f.use_count}×
              </span>
            </button>
            <span className="kcal">{fmt(f.kcal)}</span>
          </li>
        ))}
      </ul>}
      <AnimatePresence>{editing && <EditFood key={editing.id} food={editing} onClose={() => setEditing(null)} onChanged={reload} />}</AnimatePresence>
    </motion.div>
  );
}
