// Checks the design itself, with motion ON: phone and desktop layouts, fonts, text contrast against what is really
// painted behind it, and animations that must not block taps. Also saves screenshots when SHOTS is set.
// Needs the dev server on a local database with the mock config (.dev.vars.example), like the other browser tests.
import { chromium, devices, webkit } from "playwright-core";
import { pickDay } from "./dates.mjs";
import { kcalEaten } from "./totals.mjs";
import { start as startMock } from "./mock-ai.mjs";

const BASE = process.env.E2E_URL ?? "http://localhost:5173";
const SHOTS = process.env.SHOTS;
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) {
  console.error(`Refusing to run against ${BASE}: this test writes data and is for local dev servers only.`);
  process.exit(2);
}
let pass = 0, fail = 0;
const ok = (cond, name, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  " + extra}`); };
const post = (path, body, method = "POST") => fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const pad = (n) => String(n).padStart(2, "0");
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ICON = new URL("../public/icon-512.png", import.meta.url).pathname;

const mock = await startMock();
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
const open = async (options) => {
  const page = await (await browser.newContext(options)).newPage();
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.goto(BASE + "/?sky=22:30"); // a fixed night sky, so runs are comparable
  await page.locator(".ring").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  return page;
};
const shot = async (page, name, fullPage = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage }); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Worst text contrast on screen: each text's colour against the actual pixels around it (text hidden for the photo). */
async function contrast(page) {
  const texts = await page.evaluate(() => {
    const root = document.querySelector("[role=dialog]") ?? document.body;
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const t = walk.currentNode.textContent.trim();
      const el = walk.currentNode.parentElement;
      if (!t || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest(":disabled, .breathe, option")) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const r = range.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (r.width < 2 || r.top < 0 || r.bottom > innerHeight || !hit || !(el.contains(hit) || hit.contains(el) || hit.tagName === "INPUT")) continue;
      const s = getComputedStyle(el);
      out.push({ t: t.slice(0, 40), color: s.color, big: parseFloat(s.fontSize) >= 24, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    return out;
  });
  const style = await page.addStyleTag({ content: "*, *::placeholder { color: transparent !important; } .lucide { opacity: 0 !important; }" });
  await page.waitForTimeout(350);
  const png = (await page.screenshot({ scale: "css" })).toString("base64");
  await style.evaluate((e) => e.remove());
  const measured = await page.evaluate(async ({ png, texts }) => {
    const img = new Image();
    img.src = "data:image/png;base64," + png;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const lum = (rgb) => { const [r, gr, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
    return texts.map((t) => {
      const d = g.getImageData(Math.max(0, t.x), t.y, Math.max(1, t.w), Math.max(1, t.h)).data;
      const avg = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += d[i + k] / (d.length / 4);
      // Painted once to turn any CSS colour format (oklab, color-mix…) into plain RGB.
      const dot = document.createElement("canvas").getContext("2d");
      dot.fillStyle = t.color;
      dot.fillRect(0, 0, 1, 1);
      const a = lum([...dot.getImageData(0, 0, 1, 1).data].slice(0, 3)), b = lum(avg);
      return { ...t, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
  }, { png, texts });
  const low = measured.filter((m) => m.ratio < (m.big ? 3 : 4.5));
  return { count: measured.length, low: low.map((m) => `"${m.t}" ${m.ratio.toFixed(2)}`).join(", ") };
}
const checkContrast = async (page, where) => { const c = await contrast(page); ok(c.count > 5 && !c.low, `readable text contrast: ${where} (${c.count} texts)`, c.low || `only ${c.count} texts found`); };

try {
  // A believable week, so the screens look like real use.
  await post("/api/targets", { effective_from: day(-60), kcal: 2000, protein_g: 150, carbs_g: 200, fat_g: 65, sodium_max: 2300, sugar_max: 36, creatine_min: 5 }, "PUT");
  const f = (name, serving, kcal, protein_g, carbs_g, fat_g, brand = "") => ({ name, serving, kcal, protein_g, carbs_g, fat_g, brand });
  const oats = f("Protein oats", "1 bowl", 380, 32, 48, 8), bowl = f("Chicken rice bowl", "1 box", 620, 48, 70, 14), yog = f("Greek yogurt", "170 g", 100, 17, 6, 0.7, "Fage");
  for (const [n, foods] of [[0, [oats, bowl]], [-1, [oats, bowl, yog, bowl]], [-2, [oats, yog]], [-3, [bowl, bowl, oats]], [-9, [oats]], [-15, [bowl]]]) {
    for (const food of foods) await post("/api/entries", { date: day(n), servings: 1, food, note: n === 0 && food === bowl ? "post-workout" : "" });
  }

  // ---------- phone ----------
  const phone = await open({ ...devices["iPhone 14"] });
  await shot(phone, "m1-today");
  await shot(phone, "m2-today-full", true);
  const fonts = await phone.evaluate(() => ({ head: getComputedStyle(document.querySelector(".date-label span")).fontFamily, ui: getComputedStyle(document.body).fontFamily, loaded: [...document.fonts].filter((x) => x.status === "loaded").map((x) => x.family).join() }));
  ok(/Instrument Serif/.test(fonts.head) && /Nunito/.test(fonts.ui) && /Instrument Serif/.test(fonts.loaded) && /Nunito/.test(fonts.loaded), "Instrument Serif and Nunito are loaded and used", JSON.stringify(fonts));
  ok((await overflow(phone)) <= 0, "phone: no sideways scrolling");
  const [composer, nav] = [await phone.locator(".logbar").boundingBox(), await phone.locator(".tabbar").boundingBox()];
  ok(composer.y + composer.height <= nav.y + 12, "phone: the whole composer is visible without scrolling", `${composer.y + composer.height} vs ${nav.y}`);
  ok((await phone.locator(".side-cal, .aside").count()) === 0, "phone: desktop panels are not loaded");
  await checkContrast(phone, "phone day");
  const small = await phone.evaluate(() => [...document.querySelectorAll("main button, nav button")].filter((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.height < 36; }).map((b) => b.innerText || b.ariaLabel));
  ok(small.length === 0, "phone: tap targets are at least 36px tall", JSON.stringify(small));

  const level = () => phone.locator(".macro.p .liquid").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42 / e.offsetHeight);
  const tile = (k) => phone.locator(`.macro.${k}`).innerText().then((t) => t.replace(/\s+/g, " "));
  ok(/^Protein 70 ?g to go$/.test(await tile("p")) && /^Carbs 82 ?g left$/.test(await tile("c")), "protein counts up to a goal, carbs count down to a limit", (await tile("p")) + " | " + (await tile("c")));
  const carbs = await phone.locator(".macro.c .liquid").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42 / e.offsetHeight);
  ok(Math.abs(carbs - (118 / 200) * 0.77) < 0.02, "the carbs tile drains as you eat", String(carbs));
  const firstRow = await phone.locator("ul.entries li").first().boundingBox();
  ok(firstRow.y + firstRow.height <= (await phone.locator(".logbar").boundingBox()).y, "phone: logged food is visible without scrolling", JSON.stringify(firstRow));
  const low = await level();
  ok(Math.abs(low - (1 - 80 / 150) * 0.77) < 0.02, "liquid level matches protein eaten (80 of 150g)", String(low));
  ok((await phone.locator(".bloom, .splash").count()) === 0, "no flower or ripple before there is a reason");
  const lum = await phone.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  ok(lum === "rgb(21, 12, 30)", "the page itself is dark, so nothing flashes light", lum);

  const paneBox = await phone.locator(".totals").boundingBox();
  ok(paneBox.height <= 166, "phone: the calorie pane is one compact row", `${paneBox.height}px`);
  ok((await phone.locator(".totals .eaten").count()) === 0 && !/eaten|max|least/.test(await phone.locator(".totals").innerText()), "the pane only shows what is left");
  await phone.locator(".pane").click();
  await phone.waitForTimeout(700);
  await shot(phone, "m12-details");
  await checkContrast(phone, "pane details");
  ok(/80 of 150g/.test(await phone.locator(".details").innerText()), "a tap shows what was eaten", await phone.locator(".details").innerText());
  await phone.locator(".pane").click();
  await phone.locator(".details").waitFor({ state: "detached" });
  ok(true, "and another tap hides it");
  await phone.getByRole("button", { name: "Search my foods or enter manually" }).click();
  await phone.getByRole("dialog").locator("ul.list li").first().waitFor();
  await phone.waitForTimeout(600);
  await shot(phone, "m3-add");
  await checkContrast(phone, "phone add sheet");
  await phone.getByRole("dialog").getByRole("button", { name: "Add one serving of Greek yogurt" }).click();
  await phone.getByText("Added Greek yogurt").waitFor();
  await phone.getByRole("button", { name: "Close" }).click();
  await phone.getByRole("button", { name: "Previous day" }).click({ timeout: 250 }).then(() => ok(true, "a closing sheet does not block the next tap"), () => ok(false, "a closing sheet does not block the next tap"));
  await phone.getByRole("button", { name: "Next day" }).click();
  await phone.waitForTimeout(1200);
  ok((await phone.locator(".ring .big").innerText()) === String(2000 - 1100) && (await kcalEaten(phone)) === "1100", "animated total settles on the exact number", await phone.locator(".ring .big").innerText());
  ok((await level()) < low - 0.05, "logging food raises the liquid");

  await phone.locator("input[type=file]").setInputFiles(ICON);
  await phone.locator(".thumb-wrap img").waitFor();
  await phone.getByLabel("Describe what you ate").fill("2 eggs scrambled, sourdough toast with butter, oat milk latte");
  await phone.waitForTimeout(900);
  await shot(phone, "m4-composer");
  const [sendBox, navBox] = [await phone.getByRole("button", { name: "Send", exact: true }).boundingBox(), await phone.locator(".tabbar").boundingBox()];
  ok(sendBox.y + sendBox.height <= navBox.y, "phone: the send button stays clear of the tab bar after adding a photo");
  await phone.getByRole("button", { name: "Send", exact: true }).click();
  await phone.locator(".ritem").first().waitFor();
  await phone.waitForTimeout(800);
  await shot(phone, "m5-review");
  await checkContrast(phone, "phone review");
  const inView = async (l) => { const b = await l.boundingBox(); return b && b.y >= 0 && b.y + b.height <= phone.viewportSize().height; };
  ok(await inView(phone.getByRole("button", { name: /^Add to today/ })), "phone: Add is on screen without scrolling, however long the list");
  const rowH = (await phone.locator(".ritem").first().boundingBox()).height;
  ok(rowH <= 125, "phone: review rows are compact", `${rowH}px`);
  await phone.getByRole("button", { name: /^Add to today/ }).click();
  await phone.locator(".splash").waitFor({ state: "attached", timeout: 3000 }).then(() => ok(true, "logging food sends out a ripple"), () => ok(false, "logging food sends out a ripple"));
  await phone.getByRole("dialog").waitFor({ state: "detached" });
  await post("/api/entries", { date: day(0), servings: 1, food: bowl });
  await phone.reload();
  await phone.locator(".bloom").waitFor({ timeout: 4000 }).then(() => ok(true, "the flower blooms once protein reaches its target"), () => ok(false, "the flower blooms once protein reaches its target"));
  await phone.waitForTimeout(1600);
  await shot(phone, "m11-bloom");
  await checkContrast(phone, "phone, tiles full");
  ok(/done/.test(await tile("p")) && /over/.test(await tile("c")) && (await phone.locator(".macro.p.done, .macro.c.over").count()) === 2, "over protein is good news, over carbs is a warning", (await tile("p")) + " | " + (await tile("c")));
  const swipe = (dx) => phone.evaluate((dx) => { const el = document.querySelector(".totals"); const t = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(200)], changedTouches: [t(200)] })); el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(200 + dx)] })); }, dx);
  await swipe(120);
  await phone.waitForTimeout(600);
  ok((await phone.locator(".date-label span").innerText()) === "Yesterday", "phone: swiping right opens the day before");
  await swipe(-120);
  await phone.waitForTimeout(600);
  ok((await phone.locator(".date-label span").innerText()) === "Today", "phone: swiping left comes back");
  await phone.locator("ul.entries .row-main").first().click();
  await phone.waitForTimeout(700);
  await shot(phone, "m6-entry");
  const fields = await Promise.all(["Name", "Brand", "Calories", "Protein g", "Carbs g", "Fat g", "Description", "Note", /^Day: /].map((l) => phone.getByRole("dialog").getByLabel(l, { exact: typeof l === "string" }).count()));
  ok(fields.every((n) => n === 1), "tapping a food shows every field at once", JSON.stringify(fields));
  await phone.getByRole("button", { name: "Close" }).click();
  await phone.getByRole("dialog").waitFor({ state: "detached" });
  await phone.getByRole("button", { name: "Day options" }).click();
  await phone.waitForTimeout(400);
  await shot(phone, "m12-menu");
  await phone.getByRole("button", { name: "Select", exact: true }).click();
  await phone.locator("ul.entries input[type=checkbox]").first().check();
  await phone.waitForTimeout(600);
  await phone.locator("ul.entries").scrollIntoViewIfNeeded();
  await shot(phone, "m7-select");
  const wrapped = await phone.locator(".actionbar button").evaluateAll((b) => b.some((x) => x.offsetHeight > 50));
  ok(!wrapped, "phone: selection buttons stay on one line");
  const bar = await phone.locator(".actionbar").evaluate((b) => b.scrollWidth - b.clientWidth);
  ok(bar <= 0, "phone: the selection bar fits", `${bar}px too wide`);
  await phone.getByRole("button", { name: "Copy to…" }).click();
  await phone.waitForTimeout(700);
  await shot(phone, "m8-copy");
  await phone.getByRole("button", { name: "Close" }).click();
  await phone.getByRole("dialog").waitFor({ state: "detached" });
  await phone.getByRole("button", { name: "Cancel" }).click();
  for (const [tab, file] of [["My foods", "m9-foods"], ["Settings", "m10-settings"]]) {
    await phone.locator(".tabbar").getByRole("button", { name: tab }).click();
    await phone.waitForTimeout(900);
    await shot(phone, file);
    await checkContrast(phone, `phone ${tab}`);
    ok(await phone.locator("main .card").evaluateAll((cards) => cards.every((c) => parseFloat(getComputedStyle(c).paddingLeft) >= 18)), `phone ${tab}: cards keep their padding`);
    ok((await overflow(phone)) <= 0, `phone ${tab}: no sideways scrolling`);
  }
  // Safari's engine lays out form fields differently from Chrome, so check every field stays inside its card there.
  const safari = await webkit.launch();
  for (const width of [390, 320]) {
    const page = await (await safari.newContext({ ...devices["iPhone 14"], viewport: { width, height: 740 } })).newPage();
    await page.goto(BASE);
    const spill = () => page.evaluate(() => [...document.querySelectorAll("[role=dialog] input, [role=dialog] textarea, main .card input, main .card button, .calendar button")].filter((i) => i.offsetParent && !i.closest(".date-label")).filter((i) => { const c = i.closest("[role=dialog], .card").getBoundingClientRect(); const r = i.getBoundingClientRect(); return r.right > c.right - 8 || r.left < c.left + 6; }).map((i) => i.ariaLabel || i.type || i.innerText));
    await page.locator(".tabbar").getByRole("button", { name: "Settings" }).click();
    for (const f of [/^Applies from: /, /^Days: /]) await page.getByRole("button", { name: f }).click();
    await page.waitForTimeout(900);
    const settings = await spill();
    await shot(page, `w${width}-settings`, true);
    await page.locator(".tabbar").getByRole("button", { name: "Log" }).click();
    await page.locator("ul.entries .row-main").first().click();
    await page.getByRole("dialog").waitFor();
    await page.getByRole("dialog").getByRole("button", { name: /^Day: / }).click();
    await page.waitForTimeout(900);
    const edit = await spill();
    await shot(page, `w${width}-edit`);
    ok(settings.length === 0 && edit.length === 0 && (await overflow(page)) <= 0, `Safari engine, ${width}px: every field fits its container`, JSON.stringify({ settings, edit }));
  }
  await safari.close();
  const tiny = await open({ viewport: { width: 320, height: 640 } });
  ok((await overflow(tiny)) <= 0, "smallest phone (320px): no sideways scrolling", String(await overflow(tiny)));
  await shot(tiny, "s1-small");
  const covered = (page) => page.evaluate(() => { const b = document.querySelector(".bloom").getBoundingClientRect(); return [...document.querySelectorAll(".macro.p .lbl, .macro.p .val, .macro.p .of")].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(); return t.right > b.left + 3 && t.bottom > b.top + 4 && t.top < b.bottom - 4; }).map((e) => e.innerText); });
  ok((await covered(tiny)).length === 0, "smallest phone: the flower covers no text", JSON.stringify(await covered(tiny)));
  ok(await tiny.locator(".macro .val, .macro .of, .macro .lbl").evaluateAll((m) => m.every((x) => x.scrollWidth <= x.clientWidth)), "smallest phone: macros fit their tiles");

  // ---------- calendar ----------
  const cal = await open({ ...devices["iPhone 14"] });
  ok((await cal.locator('input[type="date"]').count()) === 0, "no native date fields left");
  await cal.locator(".date-label").click();
  const box = cal.getByRole("dialog").locator(".calendar");
  await box.locator(".dot.on").first().waitFor();
  await cal.waitForTimeout(600);
  await shot(cal, "k1-day");
  await checkContrast(cal, "calendar");
  ok((await box.locator(`[data-date="${day(-1)}"] .dot.on, [data-date="${day(-2)}"] .dot.on`).count()) >= 1, "logged days have a dot");
  await box.locator(`[data-date="${day(0)}"]`).focus();
  await cal.keyboard.press("ArrowUp");
  await cal.waitForTimeout(500);
  ok((await cal.evaluate(() => document.activeElement?.dataset.date)) === day(-7), "arrow keys move through the days", String(await cal.evaluate(() => document.activeElement?.dataset.date)));
  await box.locator(".cal-title").click();
  await cal.waitForTimeout(300);
  await shot(cal, "k2-months");
  await box.locator(".cal-title").click();
  await pickDay(box, "2024-02-29");
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  ok(/February 29, 2024/.test(await cal.locator(".date-label small").innerText()), "one tap opens a day years back and closes the calendar", await cal.locator(".date-label small").innerText());
  await cal.getByRole("button", { name: "Jump to today" }).click();
  await cal.locator("ul.entries li").first().waitFor();
  await cal.getByRole("button", { name: "Day options" }).click();
  await cal.getByRole("button", { name: "Copy day to…" }).click();
  await cal.waitForTimeout(700);
  const many = cal.getByRole("dialog").locator(".calendar");
  for (const n of [-3, -5, -6]) { const cell = many.locator(`[data-date="${day(n)}"]`).last(); if (await cell.count()) await cell.click(); else { await many.getByRole("button", { name: "Previous month" }).click(); await cal.waitForTimeout(500); await many.locator(`[data-date="${day(n)}"]`).last().click(); } }
  await cal.waitForTimeout(500);
  await shot(cal, "k3-copy");
  ok(await cal.getByRole("button", { name: "Copy to 3 days" }).isVisible(), "several days can be tapped to copy to, with the button always in view");
  await cal.getByRole("button", { name: "Close" }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.locator("ul.entries .row-main").first().click();
  await cal.getByLabel("Note", { exact: true }).fill("keep me");
  await cal.getByRole("button", { name: /^Day: / }).click();
  await cal.waitForTimeout(700);
  await shot(cal, "k4-edit");
  await cal.getByRole("dialog").locator(`[data-date="${day(-1)}"]`).last().click();
  ok((await cal.getByLabel("Note", { exact: true }).inputValue()) === "keep me" && (await cal.getByRole("dialog").count()) === 1, "changing an entry's day keeps the rest of the form");
  await cal.getByRole("button", { name: "Close" }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });

  // ---------- dots, log today, every food ----------
  for (let i = 0; i < 45; i++) await post("/api/foods", { name: `Extra food ${i}`, serving: "1", kcal: 10, protein_g: 1, carbs_g: 1, fat_g: 0 });
  await post("/api/entries", { date: day(-4), servings: 1, note: "that day only", food: { ...bowl, name: "Big feast", kcal: 2600 } });
  await cal.goto(BASE + "/?sky=22:30");
  await cal.locator("ul.entries li").first().waitFor();
  const todayBefore = Number(await kcalEaten(cal));
  await cal.locator(".date-label").click();
  const dots = cal.getByRole("dialog").locator(".calendar");
  await dots.locator(".dot.on").first().waitFor();
  const colour = async (n) => { const cell = dots.locator(`[data-date="${day(n)}"]`).last(); if (!(await cell.count())) { await dots.getByRole("button", { name: "Previous month" }).click(); await cal.waitForTimeout(600); } return cell.locator(".dot").evaluate((e) => getComputedStyle(e).backgroundColor); };
  const [under, over] = [await colour(-2), await colour(-4)];
  ok(under !== over && /, within/.test(await dots.locator(`[data-date="${day(-2)}"]`).last().getAttribute("aria-label")), "a day within the limit has a green dot", under);
  ok(over === "rgb(255, 92, 92)", "a day over the limit has a red dot", over);
  await cal.waitForTimeout(500);
  await shot(cal, "n1-dots");
  await dots.locator(`[data-date="${day(-4)}"]`).last().click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.getByText("Big feast").click();
  await cal.getByRole("button", { name: "Log today" }).waitFor();
  await cal.waitForTimeout(600);
  await shot(cal, "n2-log-today");
  await checkContrast(cal, "old entry");
  await cal.getByRole("button", { name: "Log today" }).click();
  await cal.getByRole("button", { name: "View" }).waitFor();
  await shot(cal, "n3-added");
  ok((await cal.getByText("Big feast").count()) === 1, "the old day keeps its entry");
  await cal.getByRole("button", { name: "View" }).click();
  await cal.getByText("Big feast").waitFor();
  await cal.waitForTimeout(900);
  ok(Number(await kcalEaten(cal)) === todayBefore + 2600 && (await cal.locator("ul.entries li", { hasText: "Big feast" }).locator(".note-line").count()) === 0, "Log today adds it to today, without the old note", `${todayBefore} -> ${await kcalEaten(cal)}`);
  await cal.getByText("Big feast").click();
  await cal.getByRole("dialog").waitFor();
  ok((await cal.getByRole("button", { name: "Log today" }).count()) === 0, "no Log today button on today's own food");
  await cal.getByRole("button", { name: "Close" }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.locator(".tabbar").getByRole("button", { name: "My foods" }).click();
  await cal.waitForFunction(() => document.querySelectorAll("ul.list li").length > 45, null, { timeout: 8000 }).catch(() => {});
  ok((await cal.locator("ul.list li").count()) > 45, "My foods lists every food, past the first 40", String(await cal.locator("ul.list li").count()));
  await cal.locator(".tabbar").getByRole("button", { name: "Log" }).click();

  // ---------- a little over ----------
  await post("/api/targets", { effective_from: day(-12), kcal: 1850, kcal_max: 2000, protein_g: 150, carbs_g: 200, fat_g: 65, sodium_max: 2300, sugar_max: 36, creatine_min: 5 }, "PUT");
  await post("/api/targets", { effective_from: day(-11), kcal: 2000, protein_g: 150, carbs_g: 200, fat_g: 65, sodium_max: 2300, sugar_max: 36, creatine_min: 5 }, "PUT");
  await post("/api/entries", { date: day(-12), servings: 1, food: { ...bowl, name: "Bit much", kcal: 1930 } });
  await cal.goto(BASE + "/?sky=22:30");
  await cal.locator("ul.entries li").first().waitFor();
  await cal.locator(".date-label").click();
  const range = cal.getByRole("dialog").locator(".calendar");
  await range.locator(".dot.on").first().waitFor();
  const cell = range.locator(`[data-date="${day(-12)}"]`).last();
  if (!(await cell.count())) await range.getByRole("button", { name: "Previous month" }).click();
  await cal.waitForTimeout(600);
  ok((await cell.locator(".dot").evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgb(255, 210, 74)", "a day a little over has a yellow dot");
  await cell.click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.waitForTimeout(1200);
  ok((await cal.locator(".ring-in.near").count()) === 1 && /80\s+kcal over/.test(await cal.locator(".ring-in").innerText()), "the ring is yellow, not rose, a little over", await cal.locator(".ring-in").innerText());
  await checkContrast(cal, "a little over");
  await shot(cal, "n4-near");

  await cal.locator(".tabbar").getByRole("button", { name: "Settings" }).click();
  await cal.locator("ul.history li").first().waitFor();
  await cal.getByLabel("BMR").fill("1487");
  await cal.getByLabel("Activity").fill("1.35");
  await cal.getByLabel("Target deficit").fill("500");
  await cal.getByLabel("Min. deficit").fill("600");
  await cal.getByRole("button", { name: "Save targets" }).click();
  await cal.getByText(/can't be more/).waitFor();
  await cal.getByLabel("Min. deficit").fill("150");
  ok(/2007.*1507.*1857/.test((await cal.locator(".plan").innerText()).replace(/,/g, "")), "Settings shows the goal it works out from the BMR", await cal.locator(".plan").innerText());
  await cal.getByRole("button", { name: "Save targets" }).click();
  await cal.getByText(/Saved\./).waitFor();
  await cal.locator("ul.history li", { hasText: /1,?507–1,?857 kcal/ }).first().waitFor({ timeout: 5000 }).then(() => ok(true, "the worked-out goal and max are saved"), () => ok(false, "the worked-out goal and max are saved"));
  await cal.waitForTimeout(500);
  await checkContrast(cal, "settings");
  await shot(cal, "n5-settings");
  await cal.locator(".tabbar").getByRole("button", { name: "Log" }).click();

  // ---------- creatine, sodium, sugar ----------
  await post("/api/entries", { date: day(0), servings: 2, food: { name: "Salty sweet", serving: "1", kcal: 10, protein_g: 0, carbs_g: 0, fat_g: 0, sodium_mg: 1300, sugar_g: 9 } });
  await cal.goto(BASE + "/?sky=22:30");
  await cal.locator(".mini.sodium").waitFor();
  const [ringBox, macroBox, miniBox] = [await cal.locator(".ring").boundingBox(), await cal.locator(".macros").boundingBox(), await cal.locator(".minis").boundingBox()];
  ok(Math.abs(ringBox.height - (miniBox.y + miniBox.height - macroBox.y)) <= 3 && miniBox.x > ringBox.x + ringBox.width, "the ring takes the full height, with the trackers under the macros", JSON.stringify({ ringBox, macroBox, miniBox }));
  ok((await cal.locator(".mini.sodium.over").innerText()).includes("+") && /18g/.test(await cal.locator(".mini.sugar").innerText()), "sodium and sugar add up, marked over and incomplete", (await cal.locator(".minis").innerText()).replace(/\s+/g, " "));
  await cal.locator(".mini.creatine").click();
  await cal.locator(".mini.creatine.done").waitFor();
  ok(/5g/.test(await cal.locator(".mini.creatine").innerText()), "one tap logs the creatine dose");
  await cal.locator(".pane").click();
  await cal.getByLabel("Creatine taken (g)").fill("7");
  await cal.getByLabel("Creatine taken (g)").press("Enter");
  await cal.locator(".mini.creatine", { hasText: "7g" }).waitFor();
  await cal.reload();
  await cal.locator(".mini.creatine", { hasText: "7g" }).waitFor();
  ok(true, "the amount can be edited and is kept");
  await cal.waitForTimeout(1200);
  await shot(cal, "n6-trackers");
  await checkContrast(cal, "trackers");
  await cal.locator(".mini.creatine").click();
  await cal.locator(".mini.creatine", { hasText: "0/5g" }).waitFor();
  ok(true, "tapping again undoes it");
  await cal.getByText("Salty sweet").click();
  await cal.getByLabel("Sodium mg").fill("100");
  await cal.getByRole("button", { name: "Save", exact: true }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.waitForTimeout(600);
  ok(/200\+/.test(await cal.locator(".mini.sodium").innerText()), "a food's sodium can be corrected", await cal.locator(".mini.sodium").innerText());
  await shot(cal, "n7-frost-full", true);

  // ---------- workouts ----------
  const xml = (rows) => Buffer.from('<?xml version="1.0"?>\n<HealthData locale="en_US">\n' + rows.map(([d, t, kcal, src]) => ` <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" sourceName="${src}" startDate="${d} ${t}:00 -0800">\n  <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="${kcal}" unit="Cal"/>\n </Workout>\n`).join("") + "</HealthData>\n");
  await post("/api/targets", { effective_from: day(-11), kcal: 1500, kcal_max: 1820, protein_g: 150, carbs_g: 200, fat_g: 65, sodium_max: 2300, sugar_max: 36, creatine_min: 5, workout_pct: 80 }, "PUT");
  await cal.goto(BASE + "/?sky=22:30");
  await cal.locator(".ring").waitFor();
  const leftNow = async () => Number((await cal.locator(".ring .big").innerText()).replace(/\D/g, ""));
  await cal.waitForTimeout(1200);
  const overBefore = await leftNow();
  await cal.locator(".pane").click();
  await cal.locator(".workouts").getByRole("button", { name: "Add workout" }).click();
  await cal.getByLabel("Calories burned").fill("250");
  await cal.getByRole("button", { name: "Save", exact: true }).click();
  await cal.locator(".bonus").waitFor();
  await cal.waitForTimeout(1200);
  ok((await cal.locator(".bonus").innerText()) === "+200 workout" && (await leftNow()) === overBefore - 200, "a typed workout adds 80% to the day", `${overBefore} -> ${await leftNow()}`);
  await cal.locator(".tabbar").getByRole("button", { name: "Settings" }).click();
  await cal.locator('input[type="file"]').setInputFiles({ name: "export.xml", mimeType: "text/xml", buffer: xml([[day(0), "07:00", 260, "Connect"], [day(0), "07:05", 260, "Cal AI"], [day(-1), "08:00", 500, "Connect"]]) });
  await cal.getByRole("status").filter({ hasText: /new workout/ }).waitFor();
  ok(/2 new workouts on 2 days\. 1 typed entry replaced/.test(await cal.getByRole("status").innerText()), "import skips copies and replaces what was typed", await cal.getByRole("status").innerText());
  await cal.waitForTimeout(400);
  await shot(cal, "n8-import", true);
  await checkContrast(cal, "settings with import");
  await cal.locator('input[type="file"]').setInputFiles({ name: "export.xml", mimeType: "text/xml", buffer: xml([[day(0), "07:00", 260, "Connect"]]) });
  await cal.getByRole("status").filter({ hasText: /up to date/ }).waitFor();
  ok(true, "importing again adds nothing");
  await cal.locator(".tabbar").getByRole("button", { name: "Log" }).click();
  await cal.locator(".bonus", { hasText: "+208" }).waitFor();
  await cal.locator(".pane").click();
  await cal.locator(".workout").waitFor();
  await cal.waitForTimeout(1000);
  await shot(cal, "n9-workout");
  await checkContrast(cal, "workout details");
  await cal.locator(".workout").click();
  await cal.getByRole("button", { name: "Delete workout" }).click();
  await cal.locator(".bonus").waitFor({ state: "detached" });
  ok(true, "a workout can be deleted, and the extra goes with it");

  // ---------- recomp ----------
  await cal.locator(".tabbar").getByRole("button", { name: "Settings" }).click();
  await cal.locator("ul.history li").first().waitFor();
  await cal.getByRole("button", { name: "Recomp" }).click();
  await cal.getByLabel("Max surplus").waitFor();
  ok(/1757.*2007.*2157/.test((await cal.locator(".plan").innerText()).replace(/,/g, "")) && (await cal.getByLabel("Target deficit").count()) === 0, "recomp shows its own range", await cal.locator(".plan").innerText());
  await cal.getByRole("button", { name: "Save targets" }).click();
  await cal.getByText(/Saved\./).waitFor();
  await cal.locator("ul.history li", { hasText: /Recomp/ }).first().waitFor();
  await cal.waitForTimeout(500);
  await checkContrast(cal, "recomp settings");
  await shot(cal, "n14-recomp");
  await cal.getByRole("button", { name: "Lose weight" }).click();
  await cal.getByRole("button", { name: "Save targets" }).click();
  await cal.locator("ul.history li", { hasText: /1,?507–1,?857/ }).first().waitFor();
  await cal.locator(".tabbar").getByRole("button", { name: "Log" }).click();

  // ---------- the day's deficit ----------
  await cal.locator(".pane").click();
  await cal.locator(".deficit").waitFor();
  const [said, eatenNow, goalNow] = [await cal.locator(".deficit b").innerText(), await kcalEaten(cal), await (await fetch(BASE + `/api/day/${day(0)}`)).json()];
  ok(Number(said.replace(/\D/g, "")) === Math.abs(goalNow.targets.kcal + 500 - Number(eatenNow)), "the pane shows the day's deficit", `${said} eaten ${eatenNow} goal ${goalNow.targets.kcal}`);
  await cal.waitForTimeout(600);
  await shot(cal, "n13-deficit");
  await checkContrast(cal, "deficit details");
  await cal.locator(".pane").click();

  // ---------- the workout button and calendar marks ----------
  for (const [name, size] of [["regular", { width: 390, height: 844 }], ["small", { width: 320, height: 640 }]]) {
    await cal.setViewportSize(size);
    await cal.goto(BASE + "/?sky=22:30");
    await cal.locator(".logbar").waitFor();
    await cal.waitForTimeout(900);
    const fits = await cal.locator(".logtext").evaluate((e) => { const c = document.createElement("canvas").getContext("2d"); const s = getComputedStyle(e); const h = getComputedStyle(e, "::placeholder"); c.font = `${h.fontWeight} ${h.fontSize} ${s.fontFamily}`; return c.measureText(e.placeholder).width <= e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1; });
    ok(fits && (await cal.getByRole("button", { name: "Add workout" }).isVisible()), `${name} phone: the workout button is in the food bar and the prompt still fits`);
    await shot(cal, `n10-bar-${name}`);
  }
  await cal.setViewportSize({ width: 390, height: 844 });
  await cal.getByLabel("Describe what you ate").fill("toast");
  ok((await cal.getByRole("button", { name: "Add workout" }).count()) === 0, "it steps aside while typing");
  await cal.getByLabel("Describe what you ate").fill("");
  await post("/api/workouts", { date: day(-2), kcal: 200 });
  await post("/api/workouts", { date: day(-20), kcal: 200 });
  await cal.reload();
  await cal.getByRole("button", { name: "Add workout" }).click();
  await cal.getByLabel("Calories burned").fill("150");
  await cal.getByRole("button", { name: "Save", exact: true }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });
  await cal.locator(".week .sel .lift").waitFor({ timeout: 4000 }).then(() => ok(true, "one tap adds a workout, and the day gets a dumbbell"), () => ok(false, "one tap adds a workout, and the day gets a dumbbell"));
  await cal.waitForTimeout(800);
  await shot(cal, "n11-week");
  await cal.locator(".date-label").click();
  await cal.getByRole("dialog").locator(".calendar .lift").first().waitFor();
  await cal.waitForTimeout(700);
  ok(/, workout/.test(await cal.getByRole("dialog").locator(`[data-date="${day(0)}"]`).getAttribute("aria-label")), "the calendar says so too");
  await shot(cal, "n12-calendar");
  const plain = await (await fetch(BASE + `/api/days?from=${day(-30)}&to=${day(0)}`)).json();
  ok(plain.length > 0 && plain.every((d) => d.food), "syncs and exports still only list days with food");
  await cal.getByRole("button", { name: "Close" }).click();
  await cal.getByRole("dialog").waitFor({ state: "detached" });

  // ---------- frost and the day menu ----------
  await cal.getByRole("button", { name: "Day options" }).click();
  await cal.waitForTimeout(500);
  await cal.mouse.click(20, 300);
  await cal.locator(".menu").waitFor({ state: "detached", timeout: 3000 }).then(() => ok(true, "tapping anywhere else closes the day menu"), () => ok(false, "tapping anywhere else closes the day menu"));

  await cal.getByRole("button", { name: "Day options" }).click();
  await cal.getByRole("button", { name: "Select", exact: true }).click({ timeout: 3000 }).then(() => ok(true, "the day menu's items can be tapped"), () => ok(false, "the day menu's items can be tapped"));
  await cal.getByRole("button", { name: "Cancel" }).click();

  // ---------- the sky through the day ----------
  const tones = [];
  for (const [name, at] of [["sunrise", "07:25"], ["morning", "09:30"], ["noon", "12:15"], ["golden", "16:10"], ["sunset", "17:00"], ["dusk", "17:25"], ["night", "23:30"]]) {
    await cal.goto(BASE + "/?sky=" + at);
    await cal.locator("ul.entries li").first().waitFor();
    await cal.waitForTimeout(1500);
    await shot(cal, "sky-" + name);
    await checkContrast(cal, `${name} sky`);
    tones.push(await cal.evaluate(() => getComputedStyle(document.documentElement).backgroundColor));
    const orb = await cal.locator(".orb").boundingBox();
    const title = await cal.locator(".date-label span").evaluate((e) => { const c = e.cloneNode(); c.textContent = "Wednesday"; c.style.cssText = "position:absolute;width:max-content"; e.after(c); const r = c.getBoundingClientRect(); c.remove(); return { right: r.right, bottom: r.bottom }; });
    ok(orb.x > title.right || orb.y > title.bottom + 24, `${name}: the sun or moon stays clear of the day's name`, JSON.stringify({ orb, title }));
  }
  for (const at of ["09:30", "12:15", "15:30", "20:00", "23:30", "04:00"]) {
    await cal.goto(BASE + "/?sky=" + at);
    await cal.locator(".week").waitFor();
    const seen = await cal.locator(".orb").evaluate((o) => o.getBoundingClientRect().bottom - document.querySelector(".week").getBoundingClientRect().top < 4);
    ok(seen, `${at}: the sun or moon is in view, not behind a card`);
  }
  ok(new Set(tones).size === tones.length, "every part of the day has its own sky", tones.join(" "));
  ok((await cal.locator(".moon").count()) === 1 && (await cal.locator(".sun").count()) === 0, "the moon is out at night, not the sun");

  // ---------- desktop ----------
  const desk = await open({ viewport: { width: 1440, height: 900 } });
  await shot(desk, "d1-today");
  ok((await desk.locator(".side-cal").isVisible()) && (await desk.locator(".aside").isVisible()), "desktop: calendar and side panels are shown");
  ok((await overflow(desk)) <= 0, "desktop: no sideways scrolling");
  await checkContrast(desk, "desktop day");
  const before = Number(await kcalEaten(desk));
  await desk.getByRole("button", { name: "Log Greek yogurt" }).click();
  await desk.waitForTimeout(1200);
  ok(Number(await kcalEaten(desk)) === before + 100, "desktop: one click in 'Your usuals' logs it and the day updates");
  await desk.getByRole("button", { name: "Previous month" }).click();
  await desk.waitForTimeout(300);
  await desk.locator(".cal button:not(.out)").nth(9).click();
  await desk.waitForTimeout(600);
  ok(/ 10\b/.test(await desk.locator(".date-label small").innerText()), "desktop: clicking the calendar opens that past day", await desk.locator(".date-label small").innerText());
  const drop = async (type) => {
    const data = await desk.evaluateHandle(async (type) => {
      const blob = await (await fetch("/icon-512.png")).blob();
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "x.png", { type: "image/png" }));
      if (type === "paste") window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, cancelable: true }));
      return dt;
    }, type);
    if (type === "drop") await desk.locator(".logbar").dispatchEvent("drop", { dataTransfer: data });
  };
  await drop("drop");
  await desk.locator(".thumb-wrap").first().waitFor();
  await desk.waitForTimeout(500);
  await drop("paste");
  await desk.locator(".thumb-wrap").nth(1).waitFor();
  ok(true, "desktop: photos can be dropped on the composer and pasted");
  await desk.getByLabel("Describe what you ate").fill("2 eggs scrambled");
  await desk.getByRole("button", { name: "Send", exact: true }).click();
  await desk.locator(".ritem").first().waitFor();
  await desk.waitForTimeout(800);
  await shot(desk, "d2-review");
  await desk.getByRole("button", { name: "Close" }).click();
  await desk.getByRole("dialog").waitFor({ state: "detached" });
  await desk.locator(".tabbar").getByRole("button", { name: "Settings" }).click();
  await desk.waitForTimeout(900);
  await shot(desk, "d3-settings");
  const tablet = await open({ viewport: { width: 820, height: 1100 } });
  await shot(tablet, "t1-tablet");
  ok((await overflow(tablet)) <= 0, "tablet: no sideways scrolling");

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
