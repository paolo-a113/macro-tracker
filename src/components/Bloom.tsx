import { motion } from "motion/react";
import { liquid } from "../motion.tsx";

/** A small flower that grows on the protein tile once the day's target is met. */
export function Bloom() {
  return (
    <motion.svg className="bloom" viewBox="0 0 30 34" role="img" aria-label="Target reached" initial={{ opacity: 0, scale: 0, rotate: -12 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 0.4 }} transition={{ ...liquid, delay: 0.35, bounce: 0.4 }}>
      <path d="M15 33C15 26 15 22 15 14" fill="none" stroke="#a9ebc4" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M15 28C9 28 6 25 5 21C11 21 14 23 15 28Z" fill="#8fdcb0" />
      <path d="M15 25C20 25 23 22 24 18C19 18 16 20 15 25Z" fill="#6fc496" />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx="15" cy="6.2" rx="3.3" ry="4.6" fill="#ffd3e2" transform={`rotate(${a} 15 11)`} />
      ))}
      <circle cx="15" cy="11" r="2.6" fill="#f3cf8f" />
    </motion.svg>
  );
}
