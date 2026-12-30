import { Utensils } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { ApiError, api } from "../api.ts";
import { liquid } from "../motion.tsx";
import { shadowFor } from "../shade.ts";

// Shared by every sprite on screen: each food is asked for once, two at a time, and drawing stops for this visit
// if the server says no (no key, or the daily limit).
const asked = new Map<number, Promise<string | null>>();
const drawn = new Map<number, string>();
let stopped = false;
let running = 0;
const waiting: (() => void)[] = [];

async function turn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function request(foodId: number): Promise<string | null> {
  let p = asked.get(foodId);
  if (!p) {
    p = turn(async () => {
      if (stopped) return null;
      try {
        const { sprite_id } = await api.sprite(foodId);
        if (sprite_id) drawn.set(foodId, sprite_id);
        else setTimeout(() => asked.delete(foodId), 15_000);
        return sprite_id;
      } catch (e) {
        if (e instanceof ApiError && (e.status === 429 || e.status === 503)) stopped = true;
        return null;
      }
    });
    asked.set(foodId, p);
  }
  return p;
}

/** Makes a freshly redrawn picture show up everywhere, including lists loaded before it existed. */
export const rememberSprite = (foodId: number, id: string) => drawn.set(foodId, id);

/** The food's little illustration. Draws it on first sight; until then a quiet placeholder holds the space. */
export function FoodSprite(props: { foodId?: number | null; spriteId?: string | null; big?: boolean }) {
  const { foodId } = props;
  const known = (foodId && drawn.get(foodId)) || props.spriteId || null;
  const [found, setFound] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = known ?? found;
  const [shade, setShade] = useState("");

  useEffect(() => {
    setFound(null);
    setBroken(false);
    if (!foodId || known) return;
    let gone = false;
    setBusy(true);
    void request(foodId).then((r) => {
      if (gone) return;
      setFound(r);
      setBusy(false);
    });
    return () => {
      gone = true;
    };
  }, [foodId, known]);

  return (
    <span className={`sprite ${props.big ? "big" : ""}`} aria-hidden="true">
      {id && !broken ? (
        <>
          {shade && <motion.img key={`shade-${id}`} className="shade" src={shade} alt="" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={liquid} />}
          {/* Lowers onto its shadow, like being set down. */}
          <motion.img key={id} className="food" src={`/api/sprites/${id}`} alt="" initial={{ opacity: 0, y: props.big ? -14 : -5 }} animate={{ opacity: 1, y: 0 }} transition={liquid} onLoad={(e) => setShade(shadowFor(id, e.currentTarget))} onError={() => setBroken(true)} />
        </>
      ) : (
        <span className={`sprite-wait ${busy ? "breathe" : ""}`}>
          <Utensils />
        </span>
      )}
    </span>
  );
}
