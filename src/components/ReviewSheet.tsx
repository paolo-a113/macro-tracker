import { Barcode, Heart, Minus, Pencil, Plus, ScanText, Sparkles, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { ReactNode } from "react";
import { api } from "../api.ts";
import { label } from "../dates.ts";
import { fmt } from "../format.ts";
import { Num, soft, spring } from "../motion.tsx";
import type { ParsedItem, ParseResult, Source } from "../types.ts";
import { FoodForm, parseFood, toValues } from "./FoodForm.tsx";
import type { FoodValues } from "./FoodForm.tsx";
import { FoodSprite } from "./FoodSprite.tsx";
import { Pcf } from "./Macros.tsx";
import { Sheet } from "./Sheet.tsx";

const BADGES: Record<Source, ReactNode> = {
  library: <><Heart /> My foods</>,
  label: <><ScanText /> Label</>,
  barcode: <><Barcode /> Database</>,
  estimate: <><Sparkles /> Estimate</>,
  manual: <><Pencil /> Edited</>,
};

/** Stable keys for a list the AI can replace wholesale: the name, plus a count for repeats. */
function withKeys(items: ParsedItem[]) {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const n = seen.get(item.name) ?? 0;
    seen.set(item.name, n + 1);
    return { item, key: `${item.name}#${n}` };
  });
}

function Row(props: { item: ParsedItem; onChange: (i: ParsedItem) => void; onRemove: () => void }) {
  const { item: it } = props;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FoodValues>(toValues({ ...it, name: it.name }));
  const [error, setError] = useState("");
  const bump = (d: number) => props.onChange({ ...it, servings: Math.max(0.25, Math.round((it.servings + d) * 100) / 100) });

  function toggle() {
    // Start from the current numbers; typing a correction may have changed them since last time.
    if (!open) setValues(toValues(it));
    setError("");
    setOpen(!open);
  }

  function done() {
    const parsed = parseFood(values);
    if (typeof parsed === "string") return setError(parsed);
    props.onChange({ ...it, name: parsed.name, brand: parsed.brand ?? "", serving: parsed.serving ?? "", description: parsed.description ?? "", kcal: parsed.kcal, protein_g: parsed.protein_g, carbs_g: parsed.carbs_g, fat_g: parsed.fat_g, sodium_mg: parsed.sodium_mg, sugar_g: parsed.sugar_g, source: "manual", warning: "" });
    setOpen(false);
    setError("");
  }

  return (
    <motion.li layout="position" className="ritem" {...soft} transition={spring}>
      <div className="rtop">
        {it.food_id && <FoodSprite foodId={it.food_id} spriteId={it.sprite_id} />}
        <button className="row-main" onClick={toggle} aria-expanded={open}>
          <span className="name">
            {it.name}
          </span>
          {it.brand && <span className="brand-name">{it.brand}</span>}
          <span className="sub">
            {it.serving || "serving"} · <Pcf p={it.protein_g * it.servings} c={it.carbs_g * it.servings} f={it.fat_g * it.servings} />
          </span>
        </button>
        <span className="kcal"><Num value={it.kcal * it.servings} /></span>
      </div>
      <div className="rbottom">
        <span className={`badge ${it.source}`}>{BADGES[it.source]}</span>
        <span className="assume">{it.assumptions}</span>
        <div className="qty">
          <button aria-label={`Less ${it.name}`} onClick={() => bump(-0.5)}>
            <Minus />
          </button>
          <span>{fmt(it.servings, 2)}×</span>
          <button aria-label={`More ${it.name}`} onClick={() => bump(0.5)}>
            <Plus />
          </button>
        </div>
        <button className="x" aria-label={`Remove ${it.name}`} onClick={props.onRemove}>
          <X />
        </button>
      </div>
      {it.warning && <div className="warn"><TriangleAlert /> {it.warning}</div>}
      {open && (
        <div className="form redit">
          <FoodForm values={values} onChange={setValues} />
          {error && <p className="error">{error}</p>}
          <button className="secondary" onClick={done}>
            Done editing
          </button>
        </div>
      )}
    </motion.li>
  );
}

export function ReviewSheet(props: { date: string; initial: ParseResult; onClose: () => void; onLogged: () => void }) {
  const [items, setItems] = useState<ParsedItem[]>(props.initial.items);
  const [message, setMessage] = useState(props.initial.message);
  const [photoIds] = useState(props.initial.photo_ids);
  const [fix, setFix] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const total = items.reduce(
    (t, i) => ({ kcal: t.kcal + i.kcal * i.servings, p: t.p + i.protein_g * i.servings, c: t.c + i.carbs_g * i.servings, f: t.f + i.fat_g * i.servings }),
    { kcal: 0, p: 0, c: 0, f: 0 },
  );

  async function refine() {
    if (!fix.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await api.parse({ text: fix.trim(), previous: items });
      setItems(r.items);
      setMessage(r.message);
      setFix("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update");
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    setBusy(true);
    setError("");
    try {
      await api.log({ date: props.date, items, note: note.trim(), photo_id: photoIds[0] });
      props.onLogged();
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add");
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="Check and add"
      onClose={props.onClose}
      footer={
        <>
          <div className="total">
            <span>Total</span>
            <span>
              <b><Num value={total.kcal} /> kcal</b> <span className="muted"><Pcf p={total.p} c={total.c} f={total.f} /></span>
            </span>
          </div>
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={busy || items.length === 0} onClick={() => void add()}>
          {busy ? "Working…" : `Add to ${label(props.date).replace(/^(Today|Yesterday|Tomorrow)$/, (d) => d.toLowerCase())}`}
        </button>
        </>
      }
    >
      {photoIds.length > 0 && (
        <div className="thumbs">
          {photoIds.map((id) => (
            <img key={id} className="rphoto" src={`/api/photos/${id}`} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
          ))}
        </div>
      )}
      {message && <p className="msg">{message}</p>}
      {items.length === 0 ? (
        <p className="muted pad">Nothing to add yet.</p>
      ) : (
        <ul className="rlist">
          <AnimatePresence initial={false} mode="popLayout">
          {withKeys(items).map(({ item: it, key }, idx) => (
            <Row key={key} item={it} onChange={(n) => setItems(items.map((x, j) => (j === idx ? n : x)))} onRemove={() => setItems(items.filter((_, j) => j !== idx))} />
          ))}
          </AnimatePresence>
        </ul>
      )}

      <div className="fixrow">
        <input
          value={fix}
          onChange={(e) => setFix(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void refine()}
          placeholder="Fix it: “2 slices”"
          aria-label="Fix by typing"
          maxLength={500}
        />
        <button className="secondary" disabled={!fix.trim() || busy} onClick={() => void refine()}>
          Update
        </button>
      </div>
      <div className="form">
        <label>
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="pre-workout, shared, anything…" maxLength={200} />
        </label>
      </div>
    </Sheet>
  );
}
