import { chromium, devices } from "playwright-core";
import { openDay } from "./dates.mjs";
import { kcalEaten as readKcal } from "./totals.mjs";
import { start as startMock } from "./mock-ai.mjs";
// Drives the real UI in Chrome at iPhone size. It WRITES data, so it only runs against a local dev server
// with an empty database. Run: npm run db:migrate:local && npm run dev, then in another terminal: npm run test:e2e
const BASE = process.env.E2E_URL ?? "http://localhost:5173";
const SHOTS = process.env.SHOTS;
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) {
  console.error(`Refusing to run against ${BASE}: this test writes data and is for local dev servers only.`);
  process.exit(2);
}
const pad = (n) => String(n).padStart(2, "0");
const str = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return str(d); };
const today = str(new Date());
const PAST = addDays(today, -46);

let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`); };

const mock = await startMock(); // food pictures
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ ...devices["iPhone 14"], reducedMotion: "reduce" });
const page = await ctx.newPage();
const problems = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && problems.push("console: " + m.text()));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const dialog = () => page.getByRole("dialog");
const kcalEaten = () => readKcal(page);
const names = async () => page.locator("ul.entries .name").allInnerTexts();
const entry = (name) => page.locator("ul.entries li", { hasText: name });
const setDate = (d) => openDay(page, d);
const MEAL_WORDS = /breakfast|lunch|dinner|snack/i;
const addFood = async ({ name, serving, kcal, p, c, f, note }) => {
  await dialog().getByRole("button", { name: "New food" }).click();
  await dialog().getByLabel("Name").fill(name);
  await dialog().getByLabel("Serving size").fill(serving);
  await dialog().getByLabel("Calories").fill(kcal);
  await dialog().getByLabel("Protein g").fill(p);
  await dialog().getByLabel("Carbs g").fill(c);
  await dialog().getByLabel("Fat g").fill(f);
  if (note) await dialog().getByLabel("Note", { exact: true }).fill(note);
  await dialog().getByRole("button", { name: /Save to My foods/ }).click();
  await dialog().getByText(`Added ${name}`).waitFor();
};

await page.goto(BASE);
await page.waitForSelector(".datebar");
ok((await page.locator(".date-label span").innerText()) === "Today", "opens on Today");
ok((await kcalEaten()) === "0", "empty day starts at 0 kcal");
ok(await page.getByText("Nothing logged yet").isVisible(), "empty day says nothing is logged");
ok(!MEAL_WORDS.test(await page.locator("body").innerText()), "no meal slots on the day screen");
await shot("01-empty");

// --- one Add button, no meal choice
await page.getByRole("button", { name: "Search my foods or enter manually" }).click();
await dialog().waitFor();
await dialog().getByText(/library is empty/).waitFor({ timeout: 3000 }).then(() => ok(true, "empty library explains what to do"), () => ok(false, "empty library explains what to do"));
ok(!MEAL_WORDS.test(await dialog().innerText()), "no meal choice in the add sheet");
await shot("02-add-sheet");
await addFood({ name: "Protein oats", serving: "1 bowl", kcal: "380", p: "32", c: "48", f: "8" });
await addFood({ name: "Chicken rice bowl", serving: "1 box", kcal: "620", p: "48", c: "70", f: "14", note: "post-workout" });
ok(true, "two foods created and logged, with confirmation");

await dialog().getByLabel("Name").fill("");
await dialog().getByRole("button", { name: /Save to My foods/ }).click();
ok((await dialog().innerText()).includes("Give the food a name"), "empty name is rejected with a message");

// --- one-tap re-log from My foods
await dialog().getByRole("button", { name: "My foods", exact: true }).click();
await dialog().locator("ul.list li").first().waitFor();
await shot("03-my-foods-search");
ok((await dialog().locator("ul.list li .name").allInnerTexts()).length === 2, "both foods are in My foods");
await dialog().getByRole("button", { name: "Add one serving of Protein oats" }).click();
await dialog().getByText(/Added Protein oats/).waitFor();
await dialog().getByRole("button", { name: "Done" }).click();
await page.waitForTimeout(400);
const order = await names();
ok(JSON.stringify(order) === JSON.stringify(["Protein oats", "Chicken rice bowl", "Protein oats"]), "one flat list, in the order added", JSON.stringify(order));
ok(await entry("Chicken rice bowl").getByText("post-workout").isVisible(), "the free-text note shows on its entry");
ok((await kcalEaten()) === "1380", "totals = 380 + 620 + 380", await kcalEaten());
ok(!MEAL_WORDS.test(await page.locator("body").innerText()), "still no meal words after logging");
await shot("04-day-logged");

// --- edit servings and note
await entry("Protein oats").first().locator(".row-main").click();
await dialog().waitFor();
ok(!MEAL_WORDS.test(await dialog().innerText()), "no meal picker in the entry sheet");
await shot("05-entry-sheet");
await dialog().getByLabel(/^Servings/).fill("2");
await dialog().getByLabel("Note", { exact: true }).fill("double portion");
await dialog().getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1760", "editing servings 1 -> 2 updates totals", await kcalEaten());
ok(await entry("double portion").first().isVisible(), "editing a note saves it");

// --- fix wrong macros on an entry and in the library
await entry("Chicken rice bowl").locator(".row-main").click();
await dialog().getByLabel("Calories").fill("600");
await dialog().getByLabel("Brand").fill("Home");
await dialog().getByLabel("Description").fill("brown rice, grilled chicken, no sauce");
ok(await dialog().getByLabel(/Update in My foods too/).isChecked(), "edits update My foods too, unless unticked");
await dialog().getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1740", "fixing an entry's macros updates the day", await kcalEaten());
ok(await entry("Chicken rice bowl").getByText("post-workout").isVisible(), "fixing macros keeps the note");

// --- log on a PAST day
await setDate(PAST);
ok((await kcalEaten()) === "0", "can open a day 46 days ago");
await page.getByRole("button", { name: "Search my foods or enter manually" }).click();
await dialog().locator("ul.list li").first().waitFor();
ok((await dialog().locator("ul.list li .name").allInnerTexts()).length === 2, "empty search lists your foods, no database noise");
await dialog().getByPlaceholder("Search your foods").fill("oat");
await page.waitForTimeout(500);
await dialog().locator("ul.list li .row-main").first().click();
await dialog().getByRole("textbox", { name: "Servings", exact: true }).fill("1.5");
await dialog().getByLabel("Note", { exact: true }).fill("meal prep");
await dialog().getByRole("button", { name: "Add to log" }).click();
await dialog().getByText(/Added 1.5 × Protein oats/).waitFor();
await dialog().getByRole("button", { name: "Done" }).click();
await page.waitForTimeout(400);
ok((await kcalEaten()) === "570", "past day logged: 1.5 x 380 = 570", await kcalEaten());
await shot("06-past-day");

// --- copy the whole past day forward; the note must come along
await page.getByRole("button", { name: "Day options" }).click();
await page.getByRole("button", { name: "Copy day to…" }).click();
await dialog().waitFor();
ok(!MEAL_WORDS.test(await dialog().innerText()), "no meal option in the copy dialog");
await dialog().getByRole("button", { name: "Today", exact: true }).click();
await dialog().getByRole("button", { name: "Tomorrow", exact: true }).click();
await shot("07-copy-dialog");
await dialog().getByRole("button", { name: /Copy to 2 days/ }).click();
await page.locator(".toast").waitFor();
ok(/Copied 1 item to 2 days/.test(await page.locator(".toast").innerText()), "copy day to today + tomorrow", await page.locator(".toast").innerText());
await page.getByRole("button", { name: "Jump to today" }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === String(1740 + 570), "today now includes the copied past entry", await kcalEaten());
ok(await entry("meal prep").first().isVisible(), "copying keeps the note");

// --- move one entry from today back to a past day
await page.getByRole("button", { name: "Day options" }).click();
await page.getByRole("button", { name: "Select", exact: true }).click();
await entry("meal prep").locator("input[type=checkbox]").check();
await page.getByRole("button", { name: "Move to…" }).click();
await dialog().waitFor();
await dialog().getByRole("button", { name: "Yesterday", exact: true }).click();
await dialog().getByRole("button", { name: /Move to 1 day/ }).click();
await page.locator(".toast").waitFor();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1740", "moved the entry off today", await kcalEaten());
await page.getByRole("button", { name: "Previous day" }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "570", "...and it is on yesterday", await kcalEaten());
ok((await page.locator(".week .dot.on").count()) >= 1, "week strip marks logged days");
await shot("08-yesterday");

// --- targets
await page.getByRole("button", { name: "Next day" }).click();
await page.locator(".note", { hasText: "No targets" }).getByRole("button", { name: "Set targets" }).click();
await page.getByLabel("BMR").fill("2000");
await page.getByLabel("Activity").fill("1");
await page.getByLabel("Target deficit").fill("0");
await page.getByLabel("Min. deficit").fill("0");
await page.getByLabel("Protein (g)").fill("150");
await page.getByLabel("Carbs (g)").fill("200");
await page.getByLabel("Fat (g)").fill("65");
await page.getByRole("button", { name: "Save targets" }).click();
await page.getByText(/Saved\./).waitFor();
await shot("09-settings");
await page.locator(".tabbar").getByRole("button", { name: "Log" }).click();
await page.waitForTimeout(500);
ok((await page.locator(".left .big").innerText()) === "260", "targets show 260 kcal left (2000 - 1740)", await page.locator(".left .big").innerText());
await shot("10-with-targets");

// --- library page + layout
await page.locator(".tabbar").getByRole("button", { name: "My foods" }).click();
await page.locator("ul.list li").first().waitFor();
const rows = await page.locator("ul.list li").allInnerTexts();
ok(rows.some((r) => r.includes("600") && r.includes("Home")), "the library got the brand from the same edit", JSON.stringify(rows));
ok(rows.some((r) => r.includes("600")), "library shows the corrected 600 kcal bowl", JSON.stringify(rows));
await shot("11-library");
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 0, "no horizontal scrolling on a phone", `overflow ${overflow}px`);

ok(problems.length === 0, "no console or page errors", problems.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
mock.close();
process.exit(fail ? 1 : 0);
