import { Check, ChevronLeft, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { fmt } from "../format.ts";
import type { Food } from "../types.ts";
import { FoodForm, Stepper, emptyFood, parseFood } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import { Pcf } from "./Macros.tsx";
import { Sheet } from "./Sheet.tsx";

type Tab = "mine" | "new" | "quick";

const NoteInput = (props: { value: string; onChange: (v: string) => void }) => (
  <label>
    Note
    <input value={props.value} onChange={(e) => props.onChange(e.target.value)} placeholder="pre-workout, shared, anything…" maxLength={200} />
  </label>
);

function Picked(props: { food: Food; onBack: () => void; onAdd: (servings: number, note: string) => Promise<void> }) {
  const [servings, setServings] = useState("1");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(servings);
  const valid = Number.isFinite(n) && n > 0;
  const f = props.food;
  return (
    <div className="form">
      <button className="link" onClick={props.onBack}>
        <ChevronLeft /> Back to results
      </button>
      <FoodSprite foodId={f.id} spriteId={f.sprite_id} big />
      <h3>
        {f.name}
      </h3>
      {f.brand && <p className="brand-name">{f.brand}</p>}
      <p className="muted">Per {f.serving || "serving"}: {fmt(f.kcal)} kcal · <Pcf p={f.protein_g} c={f.carbs_g} f={f.fat_g} places={1} /></p>
      <label>
        Servings
        <Stepper value={servings} onChange={setServings} />
      </label>
      {valid && (
        <p className="big-line">
          {fmt(f.kcal * n)} kcal <span className="muted"><Pcf p={f.protein_g * n} c={f.carbs_g * n} f={f.fat_g * n} places={1} /></span>
        </p>
      )}
      <NoteInput value={note} onChange={setNote} />
      <button
        className="primary"
        disabled={!valid || busy}
        onClick={async () => {
          setBusy(true);
          try {
            await props.onAdd(n, note);
          } finally {
            setBusy(false);
          }
        }}
      >
        Add to log
      </button>
    </div>
  );
}

export function AddFood(props: { date: string; onClose: () => void; onChanged: () => void }) {
  const [tab, setTab] = useState<Tab>("mine");
  const [q, setQ] = useState("");
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [picked, setPicked] = useState<Food | null>(null);
  const [values, setValues] = useState<FoodValues>(emptyFood);
  const [servings, setServings] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [flash, setFlash] = useState("");

  useEffect(() => {
    if (tab !== "mine") return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await api.foods(q);
        if (!cancelled) setFoods(res);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Search failed");
      }
    }, q ? 150 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, tab]);

  async function logFood(food: Food, n: number, entryNote = "") {
    try {
      await api.addEntry({ date: props.date, servings: n, food_id: food.id, note: entryNote });
      setFlash(`Added ${n === 1 ? "" : `${n} × `}${food.name}`);
      setPicked(null);
      setError("");
      props.onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add");
    }
  }

  async function submitNew(save: boolean) {
    const parsed = parseFood(values, { nameRequired: save });
    if (typeof parsed === "string") return setError(parsed);
    const n = Number(servings);
    if (!Number.isFinite(n) || n <= 0) return setError("Servings must be more than 0.");
    try {
      await api.addEntry({ date: props.date, servings: n, note, food: { ...parsed, name: parsed.name || "Quick add" }, save });
      setFlash(`Added ${parsed.name || "Quick add"}`);
      setValues(emptyFood);
      setServings("1");
      setNote("");
      setError("");
      props.onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add");
    }
  }

  return (
    <Sheet title="Add food" onClose={props.onClose} footer={<button className="secondary" onClick={props.onClose}>Done</button>}>
      <div className="seg tabs">
        {([["mine", "My foods"], ["new", "New food"], ["quick", "Quick add"]] as const).map(([id, text]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => { setTab(id); setError(""); setPicked(null); }}>
            {text}
          </button>
        ))}
      </div>

      {flash && <p className="flash" role="status"><Check /> {flash}</p>}
      {error && <p className="error">{error}</p>}

      {tab === "mine" && !picked && (
        <>
          <div className="search-wrap">
            <Search />
            <input className="search" type="search" placeholder="Search your foods" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {foods && foods.length === 0 && (
            <p className="muted pad">
              {q ? `Nothing in your foods matches “${q}”.` : "Your library is empty."} Use <b>New food</b> to add it once, and it will be here next time.
            </p>
          )}
          <ul className="list">
            {foods?.map((f) => (
              <li key={f.id}>
                <FoodSprite foodId={f.id} spriteId={f.sprite_id} />
                <button className="row-main" onClick={() => { setPicked(f); setFlash(""); }}>
                  <span className="name">
                    {f.name}
                  </span>
                  {f.brand && <span className="brand-name">{f.brand}</span>}
                  <span className="sub">
                    {f.serving || "serving"} · <Pcf p={f.protein_g} c={f.carbs_g} f={f.fat_g} />
                  </span>
                </button>
                <span className="kcal">{fmt(f.kcal)}</span>
                <button className="plus" aria-label={`Add one serving of ${f.name}`} onClick={() => logFood(f, 1)}>
                  <Plus />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "mine" && picked && <Picked food={picked} onBack={() => setPicked(null)} onAdd={(n, entryNote) => logFood(picked, n, entryNote)} />}

      {tab === "new" && (
        <div className="form">
          <FoodForm values={values} onChange={setValues} />
          <label>
            Servings eaten
            <Stepper value={servings} onChange={setServings} />
          </label>
          <NoteInput value={note} onChange={setNote} />
          <button className="primary" onClick={() => submitNew(true)}>
            Save to My foods &amp; add
          </button>
        </div>
      )}

      {tab === "quick" && (
        <div className="form">
          <label>
            Label (optional)
            <input value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} placeholder="Quick add" />
          </label>
          <FoodForm values={values} onChange={setValues} hideName />
          <NoteInput value={note} onChange={setNote} />
          <button className="primary" onClick={() => submitNew(false)}>
            Add without saving
          </button>
        </div>
      )}
    </Sheet>
  );
}
