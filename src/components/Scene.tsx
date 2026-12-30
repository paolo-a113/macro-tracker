import { useEffect, useMemo, useState } from "react";
import { api } from "../api.ts";
import { arc, guessPlace, moonPath, moonPhase, paletteFor, skyTime, sunAt } from "../sky.ts";
import type { Place } from "../sky.ts";

// Scattered by a fixed formula, so the sky is the same on every visit.
const STARS = Array.from({ length: 54 }, (_, i) => ({ x: (i * 61.8 + 7) % 100, y: (i * i * 7.3 + i * 13.7) % 100, r: 0.6 + ((i * 7) % 5) * 0.22 }));
const FLIES = [
  { left: "12%", bottom: "17%", animationDelay: "0s" },
  { left: "38%", bottom: "9%", animationDelay: "-4s" },
  { left: "67%", bottom: "20%", animationDelay: "-7.5s" },
  { left: "88%", bottom: "12%", animationDelay: "-2.5s" },
];
const CLOUDS = [
  { top: "7%", width: 230, animationDuration: "150s", animationDelay: "-40s" },
  { top: "24%", width: 320, animationDuration: "210s", animationDelay: "-150s" },
  { top: "61%", width: 260, animationDuration: "180s", animationDelay: "-95s" },
];
const PREVIEW = new URLSearchParams(location.search).get("sky");
const STARTED = Date.now();

/** The sky behind everything: the real sun, moon and light for this hour, always on the dark side. */
export function Scene() {
  const [paused, setPaused] = useState(document.hidden);
  const [now, setNow] = useState(() => skyTime(Date.now(), PREVIEW, STARTED));
  const [place, setPlace] = useState<Place>(() => guessPlace(Date.now()));

  useEffect(() => {
    api.config().then(
      (c) => c.lat !== null && c.lon !== null && setPlace({ lat: c.lat, lon: c.lon }),
      () => {},
    );
    const tick = () => {
      setPaused(document.hidden);
      if (!document.hidden) setNow(skyTime(Date.now(), PREVIEW, STARTED));
    };
    const timer = window.setInterval(tick, PREVIEW === "cycle" ? 60 : 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const sun = sunAt(now, place);
  const sky = paletteFor(sun.altitude, sun.rising);
  const phase = moonPhase(now);

  // On the root, because the page behind the scene and the card edges use them too.
  useEffect(() => {
    const root = document.documentElement.style;
    for (const [name, value] of Object.entries(sky)) root.setProperty(name === "bg" ? "--bg" : `--sky-${name}`, String(value));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", sky.bg.slice(0, 7));
  }, [sky]);

  const stars = useMemo(
    () =>
      ["a", "b"].map((group, g) => (
        <svg key={group} className="stars">
          <g className={group}>
            {STARS.filter((_, i) => i % 2 === g).map((s, i) => (
              <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} />
            ))}
          </g>
        </svg>
      )),
    [],
  );
  const path = (progress: number) => ({ "--t": progress, "--h": arc(progress) }) as React.CSSProperties;

  return (
    <div className={`scene ${paused ? "paused" : ""}`} aria-hidden="true">
      <div style={{ opacity: sky.stars }}>{stars}</div>
      {sun.day !== null && (
        <div className="orb sun" style={path(sun.day)}>
          <i />
        </div>
      )}
      {sun.night !== null && (
        <div className="orb moon" style={path(sun.night)}>
          <svg viewBox="-15 -15 30 30">
            <circle r="14" fill="#4a3a60" />
            <path d={moonPath(phase, 14)} fill="#f4e9f8" />
          </svg>
        </div>
      )}
      <div style={{ opacity: sky.clouds }}>
        {CLOUDS.map((c) => (
          <span key={c.top} className="cloud" style={c} />
        ))}
      </div>
      <svg className="hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path style={{ fill: "var(--sky-hill1)" }} d="M0 170 C 180 90 330 90 520 150 S 880 220 1080 130 S 1340 80 1440 120 V320 H0Z" />
        <path style={{ fill: "var(--sky-hill2)" }} d="M0 220 C 220 150 420 190 640 210 S 1040 150 1220 190 S 1400 220 1440 205 V320 H0Z" />
      </svg>
      <div style={{ opacity: sky.mist }}>
        <div className="mist" />
      </div>
      <svg className="hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path style={{ fill: "var(--sky-hill3)" }} d="M0 262 C 200 215 380 235 600 262 S 960 290 1160 248 S 1380 238 1440 256 V320 H0Z" />
      </svg>
      <div style={{ opacity: sky.flies }}>
        {FLIES.map((style) => (
          <span key={style.left} className="fly" style={style} />
        ))}
      </div>
      <div className="grain" />
    </div>
  );
}
