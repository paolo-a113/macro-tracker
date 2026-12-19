import { chromium, devices } from "playwright-core";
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

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ ...devices["iPhone 14"] });
const page = await ctx.newPage();
const problems = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
page.on("console", (m) => m.type() === "error" && problems.push("console: " + m.text()));
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
const dialog = () => page.getByRole("dialog");
const await0 = () => "no message";
const kcalEaten = async () => (await page.locator(".kcal-line .big").first().innerText()).trim();
const mealNames = async (meal) => page.locator("section.meal", { has: page.locator("h3", { hasText: new RegExp(`^${meal}$`) }) }).locator("ul.entries .name").allInnerTexts();
const mealSection = (meal) => page.locator("section.meal", { has: page.locator("h3", { hasText: new RegExp(`^${meal}$`) }) });
const setDate = async (d) => { await page.locator(".date-label input").fill(d); await page.waitForTimeout(400); };

await page.goto(BASE);
await page.waitForSelector(".datebar");
ok((await page.locator(".date-label span").innerText()) === "Today", "opens on Today");
ok((await kcalEaten()) === "0", "empty day starts at 0 kcal");
await shot("01-empty");

// --- first food, from an empty library
await mealSection("Breakfast").locator("button.add").click();
await dialog().waitFor();
await dialog().getByText(/library is empty/).waitFor({ timeout: 3000 }).then(() => ok(true, "empty library explains what to do"), () => ok(false, "empty library explains what to do", await0()));
await shot("02-add-empty");
await dialog().getByRole("button", { name: "New food" }).click();
await dialog().getByLabel("Name").fill("Protein oats");
await dialog().getByLabel("Serving size").fill("1 bowl");
await dialog().getByLabel("Calories").fill("380");
await dialog().getByLabel("Protein g").fill("32");
await dialog().getByLabel("Carbs g").fill("48");
await dialog().getByLabel("Fat g").fill("8");
await dialog().getByRole("button", { name: /Save to My foods/ }).click();
await dialog().getByText("Added Protein oats to breakfast").waitFor();
ok(true, "new food saved and logged, with confirmation");

// --- second food into lunch via the meal switcher
await dialog().locator(".seg").first().getByRole("button", { name: "Lunch" }).click();
await dialog().getByLabel("Name").fill("Chicken rice bowl");
await dialog().getByLabel("Serving size").fill("1 box");
await dialog().getByLabel("Calories").fill("620");
await dialog().getByLabel("Protein g").fill("48");
await dialog().getByLabel("Carbs g").fill("70");
await dialog().getByLabel("Fat g").fill("14");
await dialog().getByRole("button", { name: /Save to My foods/ }).click();
await dialog().getByText("Added Chicken rice bowl to lunch").waitFor();

// --- validation shown to the user
await dialog().getByLabel("Name").fill("");
await dialog().getByRole("button", { name: /Save to My foods/ }).click();
ok((await dialog().innerText()).includes("Give the food a name"), "empty name is rejected with a message");

// --- one-tap re-log from My foods, breakfast
await dialog().locator(".seg").first().getByRole("button", { name: "Breakfast" }).click();
await dialog().getByRole("button", { name: "My foods", exact: true }).click();
await dialog().locator("ul.list li").first().waitFor();
await shot("03-my-foods-search");
const first = await dialog().locator("ul.list li .name").allInnerTexts();
ok(first.length === 2, "both foods are in My foods", JSON.stringify(first));
await dialog().getByRole("button", { name: "Add one serving of Protein oats" }).click();
await dialog().getByText(/Added Protein oats to breakfast/).waitFor();
await dialog().getByRole("button", { name: "Done" }).click();
await page.waitForTimeout(400);
ok((await mealNames("Breakfast")).length === 2, "one-tap + added a second oats entry", JSON.stringify(await mealNames("Breakfast")));
ok((await kcalEaten()) === "1380", "totals = 380 + 380 + 620", await kcalEaten());
await shot("04-day-logged");

// --- edit servings
await mealSection("Breakfast").locator("ul.entries .row-main").first().click();
await dialog().waitFor();
await shot("05-entry-sheet");
await dialog().getByLabel(/^Servings/).fill("2");
await dialog().getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1760", "editing servings 1 -> 2 updates totals", await kcalEaten());

// --- fix wrong macros on an entry and in the library
await mealSection("Lunch").locator("ul.entries .row-main").first().click();
await dialog().getByRole("button", { name: /Macros wrong/ }).click();
await dialog().getByLabel("Calories").fill("600");
await dialog().getByLabel(/Also fix it in My foods/).check();
await dialog().getByRole("button", { name: "Save", exact: true }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1740", "fixing an entry's macros updates the day", await kcalEaten());

// --- log on a PAST day, search puts recent foods first
await setDate(PAST);
ok((await page.locator(".date-label span").innerText()).length > 0 && (await kcalEaten()) === "0", "can open a day 46 days ago");
await mealSection("Dinner").locator("button.add").click();
await dialog().waitFor();
await dialog().locator("ul.list li").first().waitFor();
const order = await dialog().locator("ul.list li .name").allInnerTexts();
ok(order.length === 2, "empty search lists your foods, no database noise", JSON.stringify(order));
await dialog().getByPlaceholder("Search your foods").fill("oat");
await page.waitForTimeout(500);
await dialog().locator("ul.list li .row-main").first().click();
await dialog().getByRole("textbox", { name: "Servings", exact: true }).fill("1.5");
await dialog().getByRole("button", { name: "Add to log" }).click();
await dialog().getByText(/Added 1.5 × Protein oats/).waitFor();
await dialog().getByRole("button", { name: "Done" }).click();
await page.waitForTimeout(400);
ok((await kcalEaten()) === "570", "past day logged: 1.5 × 380 = 570", await kcalEaten());
await shot("06-past-day");

// --- copy the whole past day forward, to today and a future day
await page.getByRole("button", { name: "Copy day to…" }).click();
await dialog().waitFor();
await dialog().getByRole("button", { name: "Today", exact: true }).click();
await dialog().getByRole("button", { name: "Tomorrow", exact: true }).click();
await shot("07-copy-dialog");
await dialog().getByRole("button", { name: /Copy to 2 days/ }).click();
await page.locator(".toast").waitFor();
ok(/Copied 1 item to 2 days/.test(await page.locator(".toast").innerText()), "copy day to today + tomorrow", await page.locator(".toast").innerText());
await page.getByRole("button", { name: "Jump to today" }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === String(1740 + 570), "today now includes the copied past dinner", await kcalEaten());

// --- move one entry from today back to a past day
await page.getByRole("button", { name: "Select", exact: true }).click();
await mealSection("Dinner").locator("ul.entries li input[type=checkbox]").first().check();
await page.getByRole("button", { name: "Move to…" }).click();
await dialog().waitFor();
await dialog().getByRole("button", { name: "Yesterday", exact: true }).click();
await dialog().getByRole("button", { name: /Move to 1 day/ }).click();
await page.locator(".toast").waitFor();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "1740", "moved the dinner off today", await kcalEaten());
await page.getByRole("button", { name: "Previous day" }).click();
await page.waitForTimeout(500);
ok((await kcalEaten()) === "570", "...and it is on yesterday", await kcalEaten());
ok((await page.locator(".week .dot.on").count()) >= 1, "week strip marks logged days");
await shot("08-select-mode");

// --- targets
await page.getByRole("button", { name: "Next day" }).click();
await page.locator(".note", { hasText: "No targets" }).getByRole("button", { name: "Set targets" }).click();
await page.getByLabel("Calories").fill("2000");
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
ok(rows.some((r) => r.includes("600")), "library shows the corrected 600 kcal bowl", JSON.stringify(rows));
await shot("11-library");
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 0, "no horizontal scrolling on a phone", `overflow ${overflow}px`);

ok(problems.length === 0, "no console or page errors", problems.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
