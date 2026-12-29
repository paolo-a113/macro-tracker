import { useEffect, useState } from "react";

// Scattered by a fixed formula, so the sky is the same on every visit.
const STARS = Array.from({ length: 54 }, (_, i) => ({ x: (i * 61.8 + 7) % 100, y: (i * i * 7.3 + i * 13.7) % 100, r: 0.6 + ((i * 7) % 5) * 0.22 }));
const FLIES = [
  { left: "12%", bottom: "17%", animationDelay: "0s" },
  { left: "38%", bottom: "9%", animationDelay: "-4s" },
  { left: "67%", bottom: "20%", animationDelay: "-7.5s" },
  { left: "88%", bottom: "12%", animationDelay: "-2.5s" },
];

/** The night sky behind everything. It only animates opacity and transforms, and rests while the app is hidden. */
export function Scene() {
  const [paused, setPaused] = useState(document.hidden);
  useEffect(() => {
    const update = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return (
    <div className={`scene ${paused ? "paused" : ""}`} aria-hidden="true">
      {["a", "b"].map((group, g) => (
        <svg key={group} className="stars">
          <g className={group}>
            {STARS.filter((_, i) => i % 2 === g).map((s, i) => (
              <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} />
            ))}
          </g>
        </svg>
      ))}
      <div className="moon" />
      <svg className="hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path fill="#2d1b43" d="M0 170 C 180 90 330 90 520 150 S 880 220 1080 130 S 1340 80 1440 120 V320 H0Z" />
        <path fill="#231436" d="M0 220 C 220 150 420 190 640 210 S 1040 150 1220 190 S 1400 220 1440 205 V320 H0Z" />
      </svg>
      <div className="mist" />
      <svg className="hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path fill="#180d25" d="M0 262 C 200 215 380 235 600 262 S 960 290 1160 248 S 1380 238 1440 256 V320 H0Z" />
      </svg>
      {FLIES.map((style) => (
        <span key={style.left} className="fly" style={style} />
      ))}
      <div className="grain" />
    </div>
  );
}
