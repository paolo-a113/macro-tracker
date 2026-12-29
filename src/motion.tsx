import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { fmt } from "./format.ts";

/** The one spring used everywhere: about 400ms, settles without a visible bounce. */
export const spring = { type: "spring", duration: 0.4, bounce: 0.12 } as const;

/** Slower and slightly springy, for things that fill up. */
export const liquid = { type: "spring", duration: 0.9, bounce: 0.2 } as const;

/** Fade with a small lift, for things that appear and leave in place. */
export const soft = {
  initial: { opacity: 0, y: 10, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.97 },
} as const;

/** A number that eases to its new value. */
export function Num(props: { value: number; from?: number }) {
  const { value } = props;
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(props.from ?? value);
  const current = useRef(props.from ?? value);
  useEffect(() => {
    const set = (v: number) => {
      current.current = v;
      setShown(v);
    };
    if (reduce) return set(value);
    const run = animate(current.current, value, { type: "spring", duration: 0.7, bounce: 0, onUpdate: set, onComplete: () => set(value) });
    return () => run.stop();
  }, [value, reduce]);
  return <>{fmt(reduce ? value : shown)}</>;
}
