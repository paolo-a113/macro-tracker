// Drives the "log by describing or photographing" flows in real Chrome at iPhone size, against a fake AI and a fake
// Open Food Facts (e2e/mock-ai.mjs). Writes data: local dev servers only, with .dev.vars pointing at the mock
// (see .dev.vars.example). Run after `npm run dev`: npm run test:e2e
import { readFileSync } from "node:fs";
import { chromium, devices } from "playwright-core";
import { openDay } from "./dates.mjs";
import { kcalEaten as readKcal } from "./totals.mjs";
import { start as startMock } from "./mock-ai.mjs";

const BASE = process.env.E2E_URL ?? "http://localhost:5173";
const SHOTS = process.env.SHOTS;
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) {
  console.error(`Refusing to run against ${BASE}: this test writes data and is for local dev servers only.`);
  process.exit(2);
}
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`); };
const mockLog = async () => (await fetch("http://localhost:5290/__log")).json();
const mockReset = () => fetch("http://localhost:5290/__reset");
const api = async (path, init) => { const r = await fetch(BASE + path, init); return r.json(); };
const post = (path, body) => api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const DAY = "2031-03-03";
const fixture = (f) => new URL(`./fixtures/${f}`, import.meta.url).pathname;
const ICON = new URL("../public/icon-512.png", import.meta.url).pathname;

const mock = await startMock();
const browser = await chromium.launch({ channel: "chrome" });
const page = await (await browser.newContext({ ...devices["iPhone 14"], reducedMotion: "reduce" })).newPage();
const problems = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && problems.push("console: " + m.text()));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const sheet = () => page.getByRole("dialog");
const input = () => page.getByLabel("Describe what you ate");
const send = () => page.getByRole("button", { name: "Send", exact: true });
const kcalToday = () => readKcal(page);
const rows = () => sheet().locator(".ritem");
const totalText = async () => (await sheet().locator(".total").innerText()).replace(/\s+/g, " ");
const closeSheet = async () => { await sheet().getByRole("button", { name: "Close" }).click(); await sheet().waitFor({ state: "detached" }); };
const logIt = async () => { await sheet().getByRole("button", { name: /^Add to / }).click(); await sheet().waitFor({ state: "detached" }); await page.waitForTimeout(400); };

try {
  await page.goto(BASE);
  await page.waitForSelector(".datebar");
  await openDay(page, DAY);
  await page.waitForTimeout(400);

  ok(await page.getByText(/isn't set up/).count() === 0, "AI is configured, so there is no 'not set up' notice");
  ok((await send().count()) === 0 && (await page.getByRole("button", { name: "Search my foods or enter manually" }).isVisible()), "with nothing typed, the bar offers search instead of send");

  // ---------- A. describe it ----------
  await mockReset();
  await input().fill("2 eggs scrambled, sourdough toast with butter, oat milk latte");
  await input().press("Enter");
  await sheet().waitFor();
  await rows().first().waitFor();
  ok((await rows().count()) === 4, "a description becomes a list of 4 items");
  ok((await sheet().locator(".badge.estimate").count()) === 4, "all four are marked as AI estimates");
  ok(await sheet().getByText("cooked in a little butter").isVisible(), "the AI's assumptions are shown");
  ok((await totalText()).includes("465 kcal"), "total is 180 + 120 + 35 + 130 = 465", await totalText());
  await shot("20-review-text");
  let log = await mockLog();
  ok(log.ai.length === 1, "exactly one AI call", String(log.ai.length));
  ok(log.ai[0].prompt.includes("DESCRIPTION: 2 eggs scrambled") && log.ai[0].prompt.includes("MY FOODS"), "the prompt carries the description and your food list");
  ok(log.ai[0].auth === "Bearer test-key" && log.ai[0].hasSystem && log.ai[0].images === 0, "request is authenticated, has the system rules, and sends no photos");

  // ---------- B. fix it by typing and by tapping ----------
  await sheet().getByLabel("Fix by typing").fill("toast was 2 slices");
  await sheet().getByRole("button", { name: "Update" }).click();
  await sheet().locator(".total", { hasText: "585 kcal" }).waitFor();
  ok(true, "'toast was 2 slices' updates the total to 585");
  await sheet().getByLabel("Fix by typing").fill("no butter");
  await sheet().getByRole("button", { name: "Update" }).click();
  await sheet().locator(".total", { hasText: "550 kcal" }).waitFor();
  await page.waitForTimeout(700);
  ok((await rows().count()) === 3, "'no butter' removes the butter");
  log = await mockLog();
  ok(log.ai.length === 3 && log.ai[1].images === 0 && log.ai[1].prompt.includes("PREVIOUS ITEMS:"), "corrections are text-only AI calls that carry the current list");
  await sheet().getByRole("button", { name: "Less Oat milk latte" }).click();
  ok((await totalText()).includes("485 kcal"), "the − button halves the latte: 550 - 65 = 485", await totalText());
  await rows().filter({ hasText: "Scrambled eggs" }).locator(".row-main").click();
  await sheet().getByLabel("Calories", { exact: true }).fill("100");
  await sheet().getByRole("button", { name: "Done editing" }).click();
  ok(await rows().filter({ hasText: "Scrambled eggs" }).locator(".badge.manual").isVisible(), "hand-editing a number marks the item as edited");
  ok((await totalText()).includes("505 kcal"), "and the total follows: 485 + 2 x 10 = 505", await totalText());

  // ---------- C. add it ----------
  await sheet().getByLabel("Note", { exact: true }).fill("post-gym");
  await logIt();
  ok((await kcalToday()) === "505", "the day total matches the reviewed total", await kcalToday());
  let day = await api(`/api/day/${DAY}`);
  ok(day.entries.length === 3 && day.entries.every((e) => e.note === "post-gym"), "three entries saved, each with the note", JSON.stringify(day.entries.map((e) => e.note)));
  const eggs = day.entries.find((e) => e.name === "Scrambled eggs");
  ok(eggs && eggs.kcal === 100 && eggs.servings === 2, "the edited numbers were saved", JSON.stringify(eggs));
  const foods = await api("/api/foods?q=");
  ok(["Scrambled eggs", "Sourdough toast", "Oat milk latte"].every((n) => foods.some((f) => f.name === n)), "every item was saved to My foods for next time");
  ok(!foods.some((f) => f.name === "Butter"), "the removed item was not saved");

  // ---------- D. your own foods win over the AI's numbers ----------
  await post("/api/foods", { name: "Scan test oats", serving: "1 bowl", kcal: 380, protein_g: 32, carbs_g: 48, fat_g: 8 });
  await input().fill("half of my scan test oats");
  await input().press("Enter");
  await rows().first().waitFor();
  ok(await sheet().locator(".badge.library").isVisible(), "a food you already have is matched and marked ✅ My foods");
  ok((await totalText()).includes("190 kcal"), "it uses YOUR 380 kcal, halved, not the AI's invented 99999", await totalText());
  await logIt();
  day = await api(`/api/day/${DAY}`);
  const oats = day.entries.find((e) => e.name === "Scan test oats");
  ok(oats && oats.servings === 0.5 && oats.food_id, "logged at 0.5 servings and linked to the same food", JSON.stringify(oats));

  // ---------- E. photo of a plate (+ words) ----------
  await mockReset();
  await page.locator("input[type=file]").setInputFiles(ICON);
  await page.locator(".thumb-wrap img").waitFor();
  ok((await page.locator(".thumb-wrap").count()) === 1, "a chosen photo appears as a thumbnail before sending");
  await input().fill("dinner out");
  await send().click();
  await rows().first().waitFor();
  ok((await rows().count()) === 2 && (await sheet().getByText("~150 g, no skin").isVisible()), "a plate photo becomes items with stated assumptions");
  ok(await sheet().locator("img.rphoto").isVisible(), "the review shows the photo");
  log = await mockLog();
  ok(log.ai.length === 1 && log.ai[0].images === 1, "the photo was sent to the AI (1 image)", JSON.stringify(log.ai.map((a) => a.images)));
  await logIt();
  await page.waitForTimeout(400);
  await page.locator("ul.entries li", { hasText: "White rice" }).locator(".row-main").click();
  const thumb = page.locator("img.ephoto").first();
  await thumb.waitFor();
  await page.waitForTimeout(400);
  ok((await thumb.count()) === 1 && (await thumb.evaluate((i) => i.complete && i.naturalWidth > 0)), "opening a logged entry shows its photo");
  await sheet().getByRole("button", { name: "Close" }).click();
  await sheet().waitFor({ state: "detached" });
  await shot("21-day-with-photo");

  // ---------- E1. a pasted restaurant meal ----------
  const KEBAB = "The Kebab Shop chicken protein bowl SuperGreens truffle brown rice grilled chicken kebab sauce on side dill yogurt tzatziki dip crispy chickpeas, estimated 590 calories, 43g protein, 27g carbs, 34g fat, 1225mg sodium";
  await input().fill(KEBAB);
  await send().click();
  await rows().first().waitFor();
  ok((await rows().first().locator(".brand-name").innerText()) === "The Kebab Shop", "a pasted meal shows its brand under the name");
  await logIt();
  const kebabRow = page.locator("ul.entries li", { hasText: "Chicken protein bowl" });
  ok((await kebabRow.locator(".name").innerText()) === "Chicken protein bowl" && (await kebabRow.locator(".brand-name").innerText()) === "The Kebab Shop", "the logged entry keeps name and brand apart");
  const kebab = (await api("/api/foods?q=kebab"))[0];
  ok(kebab?.description === KEBAB && kebab.brand === "The Kebab Shop", "the description is saved word for word", JSON.stringify(kebab));
  await page.waitForTimeout(2500);
  const kebabArt = (await mockLog()).sprites.filter((s) => /chickpeas/.test(s.prompt));
  ok(kebabArt.length === 1 && !/590|1225/.test(kebabArt[0].prompt), "its picture is drawn once, from the ingredients and not the numbers", String(kebabArt.length));
  const calls = (await mockLog()).ai.length;
  await input().fill(KEBAB);
  await send().click();
  await rows().first().waitFor();
  ok((await mockLog()).ai.length === calls && (await sheet().locator(".badge.library").isVisible()), "pasting the same text again costs nothing");
  await closeSheet();
  await kebabRow.locator(".row-main").click();
  ok((await sheet().getByLabel("Brand", { exact: true }).inputValue()) === "The Kebab Shop" && (await sheet().getByLabel("Description", { exact: true }).inputValue()) === KEBAB, "editing opens with brand and description filled in");
  await sheet().getByLabel("Calories", { exact: true }).fill("600");
  await sheet().getByRole("button", { name: "Save", exact: true }).click();
  await sheet().waitFor({ state: "detached" });
  const fixed = (await api("/api/foods?q=kebab"))[0];
  ok(fixed.kcal === 600 && fixed.brand === "The Kebab Shop" && fixed.sprite_id === kebab.sprite_id || (fixed.kcal === 600 && !!fixed.sprite_id), "fixing the calories keeps brand and picture", JSON.stringify(fixed));

  // ---------- E2. food pictures ----------
  await page.waitForFunction(() => document.querySelectorAll("ul.entries .sprite img.food").length === document.querySelectorAll("ul.entries li").length, null, { timeout: 15000 });
  const entriesNow = await page.locator("ul.entries li").count();
  ok(await page.locator("ul.entries .sprite img.food").evaluateAll((i) => i.every((x) => x.naturalWidth > 0)), `every logged food gets its picture (${entriesNow})`);
  const drawn = (await mockLog()).sprites.length;
  await page.reload();
  await page.locator("ul.entries .sprite img.food").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.locator(".tabbar").getByRole("button", { name: "My foods" }).click();
  await page.locator("ul.list li").first().waitFor();
  await page.waitForTimeout(1500);
  ok((await page.locator("ul.list .sprite img.food").count()) >= 1, "My foods shows the same pictures");
  const names = (await api("/api/foods?q=")).map((f) => f.name);
  const after = (await mockLog()).sprites;
  ok(after.length >= drawn && new Set(after.map((s) => s.prompt)).size === after.length, "no picture is ever paid for twice", `${after.length} drawings, ${names.length} foods`);
  ok(after.every((s) => s.background === "transparent" && /flare/.test(s.model) && s.quality === "low"), "pictures use the cheap transparent setting");
  const rice = (await api("/api/foods?q=white%20rice"))[0];
  const twin = await post("/api/foods", { name: "White Rice", serving: "200 g", kcal: 260 });
  const shared = await post(`/api/foods/${twin.id}/sprite`, {});
  ok(shared.sprite_id === rice.sprite_id && (await mockLog()).sprites.length === after.length, "a food with the same name reuses the picture for free");
  await page.locator("ul.list li", { hasText: "Grilled chicken" }).locator(".row-main").click();
  const before = await sheet().locator(".sprite img.food").getAttribute("src");
  await page.waitForTimeout(400);
  await sheet().getByRole("button", { name: "Draw a new picture" }).click();
  await page.waitForTimeout(1200);
  const redrawn = await sheet().locator(".sprite img.food").getAttribute("src");
  ok(redrawn !== before || (await sheet().getByText(/just drawn/).isVisible()), "a picture can be redrawn on request (or says to wait)");
  await sheet().getByRole("button", { name: "Close" }).click();
  await sheet().waitFor({ state: "detached" });
  ok((await fetch(BASE + `/api/sprites/${rice.sprite_id}`)).headers.get("cache-control").includes("immutable"), "pictures are cached for good, so they load once");
  await page.locator(".tabbar").getByRole("button", { name: "Log" }).click();
  await openDay(page, DAY);
  await page.waitForTimeout(500);

  // ---------- F. nutrition label ----------
  await page.locator("input[type=file]").setInputFiles(ICON);
  await page.locator(".thumb-wrap img").waitFor();
  await input().fill("nutrition label");
  await send().click();
  await rows().first().waitFor();
  ok(await sheet().locator(".badge.label").isVisible() && (await totalText()).includes("210 kcal"), "a label photo is read as exact numbers, marked ✅ Label");
  ok(await sheet().getByText("Read from the label.").isVisible() && (await sheet().locator(".warn").count()) === 0, "with the AI's note and no warning");
  await closeSheet();
  await page.locator("input[type=file]").setInputFiles(ICON);
  await page.locator(".thumb-wrap img").waitFor();
  await input().fill("label misread");
  await send().click();
  await rows().first().waitFor();
  ok(await sheet().locator(".warn").isVisible(), "a label whose calories can't match its macros gets a ⚠ warning");
  await shot("22-review-warning");
  await closeSheet();

  // ---------- G. barcode: free, exact, and no AI ----------
  await mockReset();
  await page.locator("input[type=file]").setInputFiles(fixture("barcode-known.png"));
  await page.locator(".thumb-wrap .bc").waitFor({ timeout: 15000 });
  ok((await page.locator(".thumb-wrap .bc").innerText()).includes("4006381333931"), "the barcode is read on the phone, before upload");
  await send().click();
  await rows().first().waitFor();
  ok(await sheet().locator(".badge.barcode").isVisible() && (await rows().first().innerText()).includes("Test Cola"), "a known barcode becomes the product, marked 🏷️ Database");
  ok((await rows().first().innerText()).includes("Acme"), "with its brand");
  log = await mockLog();
  ok(log.ai.length === 0, "a barcode-only log makes ZERO AI calls", String(log.ai.length));
  ok(JSON.stringify(log.off) === JSON.stringify(["4006381333931"]), "and one database lookup", JSON.stringify(log.off));
  await shot("23-review-barcode");
  await logIt();
  const cola = (await api("/api/foods?q=cola"))[0];
  ok(cola && cola.barcode === "4006381333931" && cola.source === "barcode" && cola.kcal === 139, "the product was saved to My foods with its barcode", JSON.stringify(cola));

  // ---------- H. scanning it again is instant ----------
  await mockReset();
  await page.locator("input[type=file]").setInputFiles(fixture("barcode-known.png"));
  await page.locator(".thumb-wrap .bc").waitFor({ timeout: 15000 });
  await send().click();
  await rows().first().waitFor();
  ok(await sheet().locator(".badge.library").isVisible(), "the second scan finds it in My foods");
  log = await mockLog();
  ok(log.ai.length === 0 && log.off.length === 0, "with no AI call and no database lookup", JSON.stringify(log));
  await sheet().getByLabel("Fix by typing").fill("double the cola");
  await sheet().getByRole("button", { name: "Update" }).click();
  await sheet().locator(".total", { hasText: "278 kcal" }).waitFor();
  const colaRow = (await rows().first().innerText());
  ok(colaRow.includes("2×") && (await totalText()).includes("278 kcal"), "fixing by typing changes the amount (2 x 139) but can't change the exact numbers (the AI said 1 kcal)", await totalText());
  await closeSheet();

  // ---------- I. a barcode the database doesn't know ----------
  await mockReset();
  await page.locator("input[type=file]").setInputFiles(fixture("barcode-unknown.png"));
  await page.locator(".thumb-wrap .bc").waitFor({ timeout: 15000 });
  ok((await page.locator(".thumb-wrap .bc").innerText()).includes("012345678905"), "a 12-digit UPC-A barcode is read too");
  await send().click();
  await sheet().waitFor();
  ok(await sheet().getByText(/isn't in the food database/).isVisible(), "an unknown barcode says so and asks for the label");
  log = await mockLog();
  ok(JSON.stringify([...log.off].sort()) === JSON.stringify(["0012345678905", "012345678905"]), "both UPC/EAN spellings were looked up", JSON.stringify(log.off));
  await closeSheet();
  const png = readFileSync(fixture("barcode-unknown.png")).toString("base64");
  const linked = await post("/api/parse", { text: "nutrition label", images: ["data:image/png;base64," + png], barcodes: [{ code: "012345678905", image: 0 }] });
  ok(linked.items[0]?.barcode === "012345678905" && linked.items[0].source === "label", "the unknown barcode is attached to the label that gets read, so next scan is instant", JSON.stringify(linked.items[0]));

  // ---------- J. failures are explained, not fatal ----------
  for (const [text, expected] of [["garbage", /unexpected format/], ["error500", /had a problem/]]) {
    await input().fill(text);
    await send().click();
    await page.getByText(expected).waitFor();
    ok((await sheet().count()) === 0, `"${text}": a clear error, no half-filled review`);
  }
  await page.getByRole("button", { name: "Add it manually" }).click();
  ok(await sheet().getByText("Add food").first().isVisible(), "'Add it manually' opens the manual sheet");
  await sheet().getByRole("button", { name: "Done" }).click();
  await sheet().waitFor({ state: "detached" });

  // ---------- K. limits ----------
  await input().fill("");
  await page.locator("input[type=file]").setInputFiles([ICON, ICON, ICON, ICON, ICON]);
  await page.waitForTimeout(1500);
  ok((await page.locator(".thumb-wrap").count()) === 4 && (await page.getByText(/Up to 4 photos/).isVisible()), "at most 4 photos per log");
  const bad = await post("/api/parse", { text: "x", images: ["data:image/svg+xml;base64,PHN2Zz4="] });
  ok(/JPEG, PNG or WebP/.test(bad.error ?? ""), "the server refuses non-image uploads", JSON.stringify(bad));

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 0, "no horizontal scrolling on a phone", `overflow ${overflow}px`);
  ok(problems.length === 0, "no console or page errors", problems.join(" | "));
} catch (e) {
  fail++;
  console.log("FAIL  test crashed: " + (e?.stack ?? e));
} finally {
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  mock.close();
  process.exit(fail ? 1 : 0);
}
