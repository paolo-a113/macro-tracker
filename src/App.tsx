import { useCallback, useEffect, useState } from "react";
import { api } from "./api.ts";
import { todayStr } from "./dates.ts";
import { FoodsPage } from "./components/FoodsPage.tsx";
import { Login } from "./components/Login.tsx";
import { LogPage } from "./components/LogPage.tsx";
import { SettingsPage } from "./components/SettingsPage.tsx";

type Tab = "log" | "foods" | "settings";
const TABS: [Tab, string][] = [
  ["log", "Log"],
  ["foods", "My foods"],
  ["settings", "Settings"],
];

export function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("log");
  const [date, setDate] = useState(todayStr());

  const check = useCallback(async () => {
    try {
      setAuthed((await api.session()).authed);
    } catch {
      setAuthed(false);
    }
  }, []);

  useEffect(() => {
    void check();
    const out = () => setAuthed(false);
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, [check]);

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

  if (authed === null) return <div className="app" />;
  if (!authed) {
    return (
      <div className="app">
        <Login onDone={check} />
      </div>
    );
  }

  return (
    <div className="app">
      <main>
        {tab === "log" && <LogPage date={date} setDate={setDate} onSettings={() => setTab("settings")} />}
        {tab === "foods" && <FoodsPage />}
        {tab === "settings" && (
          <SettingsPage
            onSignOut={async () => {
              await api.logout();
              setAuthed(false);
            }}
          />
        )}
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
