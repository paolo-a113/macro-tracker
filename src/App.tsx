import { NotebookPen, Salad, Settings2 } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FoodsPage } from "./components/FoodsPage.tsx";
import { LogPage } from "./components/LogPage.tsx";
import { Scene } from "./components/Scene.tsx";
import { SettingsPage } from "./components/SettingsPage.tsx";
import { MonthCalendar, QuickFoods, WeekCard } from "./components/SidePanels.tsx";
import { todayStr } from "./dates.ts";
import { soft, spring } from "./motion.tsx";
import { DESKTOP, useMedia } from "./useMedia.ts";

export interface ToastAction {
  label: string;
  run: () => void;
}

type Tab = "log" | "foods" | "settings";
const TABS = [
  ["log", "Log", NotebookPen],
  ["foods", "My foods", Salad],
  ["settings", "Settings", Settings2],
] as const;

export function App() {
  const [tab, setTab] = useState<Tab>("log");
  const [date, setDate] = useState(todayStr());
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<{ msg: string; action?: ToastAction } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const desktop = useMedia(DESKTOP);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const say = useCallback((msg: string, action?: ToastAction) => {
    setToast({ msg, action });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? 5000 : 3500);
  }, []);
  const go = (next: Tab) => {
    setTab(next);
    window.scrollTo(0, 0);
  };

  // iPhones slide the keyboard over fixed elements instead of making room, so lift them by its height.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const open = kb > 120 && vv.scale < 1.05;
      document.documentElement.style.setProperty("--kb", open ? `${kb}px` : "0px");
      document.documentElement.classList.toggle("typing", open);
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  // A phone left open overnight should land on the new today, not yesterday.
  useEffect(() => {
    let last = todayStr();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = todayStr();
      if (now !== last) {
        const before = last;
        setDate((d) => (d === before ? now : d));
        last = now;
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <Scene />
      <div className="app">
        <div className="side">
          <div className="brand">
            <img src="/icon.svg" alt="" />
            <h2>Macros</h2>
          </div>
          <nav className="tabbar" aria-label="Main">
            {TABS.map(([id, text, Icon]) => (
              <button key={id} className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => go(id)}>
                {tab === id && <motion.span className="pill" layoutId="tab-pill" />}
                <span className="in">
                  <Icon />
                  {text}
                </span>
              </button>
            ))}
          </nav>
          {desktop && (
            <MonthCalendar
              date={date}
              version={version}
              onPick={(d) => {
                setDate(d);
                go("log");
              }}
            />
          )}
        </div>
        <main>
          {tab === "log" && (
            <div className="cols">
              <LogPage date={date} setDate={setDate} version={version} reload={reload} say={say} onSettings={() => go("settings")} />
              {desktop && (
                <aside className="aside stack rise">
                  <QuickFoods date={date} version={version} reload={reload} say={say} />
                  <WeekCard date={date} version={version} />
                </aside>
              )}
            </div>
          )}
          {tab === "foods" && <FoodsPage />}
          {tab === "settings" && <SettingsPage />}
        </main>
      </div>
      {createPortal(
        <AnimatePresence>
          {toast && (
            <motion.div key="toast" className="toast" role="status" {...soft}>
              {toast.msg}
              {toast.action && (
                <button
                  onClick={() => {
                    toast.action!.run();
                    setToast(null);
                  }}
                >
                  {toast.action.label}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </MotionConfig>
  );
}
