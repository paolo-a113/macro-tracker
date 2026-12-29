import { X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { spring } from "../motion.tsx";

// Counted, because one sheet can still be fading out while the next one opens.
let openSheets = 0;

/** Slides up from the bottom on a phone; a centered dialog on wide screens (see .backdrop in styles.css). */
export function Sheet(props: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(before)) panel.current?.focus({ preventScroll: true });
    openSheets++;
    document.body.style.overflow = "hidden";
    return () => {
      if (--openSheets === 0) document.body.style.overflow = "";
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <motion.div
      className="backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: "none" }}
      transition={spring}
      onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}
    >
      <motion.div
        ref={panel}
        tabIndex={-1}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        initial={{ y: 48, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 32, scale: 0.98 }}
        transition={spring}
      >
        <div className="sheet-head">
          <h2>{props.title}</h2>
          <button className="round" aria-label="Close" onClick={props.onClose}>
            <X />
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
