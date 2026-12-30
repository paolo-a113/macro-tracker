import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const page = (v: string) => `<script src="/assets/${v}.js"></script><link href="/assets/${v}.css">`;
const html = (text: string) => new Response(text, { headers: { "content-type": "text/html" } });

/** Runs the real service worker against a pretend server and cache. */
function worker(server: (path: string) => Response) {
  const stores = new Map<string, Map<string, Response>>();
  const on: Record<string, (e: any) => void> = {};
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      return { put: async (k: string, v: Response) => void stores.get(name)!.set(k, v) };
    },
    delete: async (name: string) => stores.delete(name),
    match: async (k: string) => [...stores.values()].map((s) => s.get(k)).find(Boolean)?.clone(),
  };
  const self = { addEventListener: (n: string, f: (e: any) => void) => (on[n] = f), skipWaiting: async () => {} };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, caches, URL, Response, location: { origin: "https://app" }, fetch: async (r: any) => server(typeof r === "string" ? r : new URL(r.url).pathname) });
  const run = async (name: string, event: object) => {
    const jobs: Promise<unknown>[] = [];
    on[name]({ ...event, waitUntil: (p: Promise<unknown>) => jobs.push(p), respondWith: (p: Promise<unknown>) => jobs.push(p) });
    for (let i = 0; i < jobs.length; i++) await jobs[i];
  };
  return { install: () => run("install", {}), visit: () => run("fetch", { request: { method: "GET", mode: "navigate", url: "https://app/" } }), saved: () => [...stores.values()].flatMap((s) => [...s.keys()]) };
}

test("a half-finished deploy never replaces the saved app, and the next visit completes it", async () => {
  let [version, ready] = ["old", true];
  const w = worker((path) => (path === "/" ? html(page(version)) : path.includes("new") && !ready ? html(page(version)) : new Response("x", { headers: { "content-type": "text/plain" } })));
  await w.install();
  assert.ok(w.saved().includes("/assets/old.js"));
  [version, ready] = ["new", false];
  await w.visit();
  assert.ok(w.saved().includes("/assets/old.js") && !w.saved().some((k) => k.includes("new")), w.saved().join());
  ready = true;
  await w.visit();
  assert.ok(w.saved().includes("/assets/new.js") && !w.saved().some((k) => k.includes("old")), w.saved().join());
});

test("installing during a half-finished deploy saves nothing", async () => {
  const w = worker(() => html(page("new")));
  await assert.rejects(w.install());
  assert.deepEqual(w.saved(), []);
});
