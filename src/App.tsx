import { useEffect, useState } from "react";
import { todayStr } from "./dates.ts";
import { FoodsPage } from "./components/FoodsPage.tsx";
import { LogPage } from "./components/LogPage.tsx";
import { SettingsPage } from "./components/SettingsPage.tsx";

type Tab = "log" | "foods" | "settings";
const TABS: [Tab, string][] = [
  ["log", "Log"],
  ["foods", "My foods"],
  ["settings", "Settings"],
];

export function App() {
  const [tab, setTab] = useState<Tab>("log");
  const [date, setDate] = useState(todayStr());

  // A phone left open overnight should land on the new today, not yesterday.
  useEffect(() => {
    let last = todayStr();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = todayStr();
      if (now !== last) {
        setDate((d) => (d === last ? now : d));
        last = now;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return (
    <div className="app">
      <main>
        {tab === "log" && <LogPage date={date} setDate={setDate} onSettings={() => setTab("settings")} />}
        {tab === "foods" && <FoodsPage />}
        {tab === "settings" && <SettingsPage />}
      </main>
      <nav className="tabbar">
        {TABS.map(([id, text]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            {text}
          </button>
        ))}
      </nav>
    </div>
  );
}
