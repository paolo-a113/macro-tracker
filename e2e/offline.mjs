// Checks the installed-app behaviour of a PRODUCTION build: npm run build && npx vite preview --port 5202, then
// E2E_URL=http://localhost:5202 npm run test:offline. Read-only; local URLs only.
import { chromium, devices } from "playwright-core";

const BASE = process.env.E2E_URL ?? "http://localhost:4173";
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) process.exit(2);
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`); };
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ ...devices["iPhone 14"] });
const page = await ctx.newPage();
try {
  await page.goto(BASE);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  const cached = await page.evaluate(async () => (await (await caches.open("macros-shell-v1")).keys()).map((r) => new URL(r.url).pathname));
  ok(cached.includes("/") && cached.some((p) => p.endsWith(".js")) && cached.some((p) => p.endsWith(".css")) && cached.filter((p) => p.endsWith(".woff2")).length === 2, "one visit stores the page, code, styles and both fonts", cached.join());
  ok(!cached.some((p) => p.startsWith("/api")), "food data is never cached");
  await ctx.setOffline(true);
  await page.reload();
  await page.locator(".logbar").waitFor({ timeout: 8000 });
  ok(true, "the app opens offline");
  ok(await page.getByText(/You're offline/).first().isVisible(), "and says plainly that it is offline");
const loaded = () => page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family).join());
  await page.waitForTimeout(800);
  ok(/Instrument Serif/.test(await loaded()) && /Nunito/.test(await loaded()), "with its own fonts", await loaded());
  await ctx.setOffline(false);
  await page.reload();
  await page.locator(".ring").waitFor({ timeout: 8000 });
  ok(true, "and recovers when the connection is back");
} catch (e) {
  fail++;
  console.log("FAIL  test crashed: " + (e?.stack ?? e));
}
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
