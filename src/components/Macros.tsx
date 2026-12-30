import { BicepsFlexed } from "lucide-react";
import { fmt } from "../format.ts";

type Kind = "p" | "c" | "f";
const NAMES: Record<Kind, string> = { p: "protein", c: "carbs", f: "fat" };

/** One-color line icons in the same weight as the rest: a flexed bicep, a bowl of rice, a butter dish. */
export function MacroIcon({ kind }: { kind: Kind }) {
  if (kind === "p") return <BicepsFlexed className="lucide micon" aria-hidden="true" />;
  return (
    <svg className="lucide micon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "c" ? (
        <>
          <path d="M2.5 12h19c0 4.2-2.6 7-6 8.2h-7c-3.4-1.2-6-4-6-8.2Z" />
          <path d="M5 12c.2-4.3 3-7.5 7-7.5s6.8 3.2 7 7.5" />
          <path d="m9 9.3.9-.9M12.3 7.5l1 .8M14.600 10l.9-.7" />
        </>
      ) : (
        <>
          <path d="M2 20h20" />
          <path d="M4 17v-5.5l4-4.5h12v5.5L16 17Z" />
          <path d="M4 11.5h12L20 7M16 11.5V17" />
        </>
      )}
    </svg>
  );
}

/** "22 45 8" with an icon each. Read aloud in full. */
export function Pcf(props: { p: number; c: number; f: number; places?: number }) {
  return (
    <span className="pcf">
      {(["p", "c", "f"] as const).map((k) => (
        <span key={k} role="img" aria-label={`${fmt(props[k], props.places)} grams ${NAMES[k]}`}>
          <MacroIcon kind={k} />
          {fmt(props[k], props.places)}
        </span>
      ))}
    </span>
  );
}
