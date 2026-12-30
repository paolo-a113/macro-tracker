// A stand-in for the AI service and Open Food Facts, so browser tests cost nothing and need no network.
// It answers from canned rules keyed on the prompt, and records every request so tests can assert on them
// (for example: a barcode-only log must make ZERO AI calls).
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

export const PORT = 5290;
const log = { ai: [], off: [], sprites: [] };
const SPRITE = readFileSync(new URL("./fixtures/sprite.webp", import.meta.url)).toString("base64");

const KNOWN = {
  "4006381333931": { status: 1, product: { product_name: "Test Cola", brands: "Acme, Other", serving_size: "1 can (330 ml)", nutriments: { "energy-kcal_serving": 139, proteins_serving: 0, carbohydrates_serving: 35, fat_serving: 0 } } },
};

const item = (o) => ({ serving: "1 serving", servings: 1, protein_g: 0, carbs_g: 0, fat_g: 0, source: "estimate", food_id: null, barcode: null, assumptions: "", ...o });

function answer(prompt, imageCount) {
  const text = prompt.toLowerCase();
  if (text.includes("garbage")) return "this is not json at all";
  if (text.includes("previous items:")) {
    const prev = JSON.parse(prompt.split("PREVIOUS ITEMS:\n")[1].split("\n")[0]);
    const instr = prompt.split("INSTRUCTION: ")[1].split("\n")[0].toLowerCase();
    let items = prev.map((p) => ({ ...p }));
    if (instr.includes("2 slices")) items = items.map((p) => (/toast/i.test(p.name) ? { ...p, servings: 2 } : p));
    if (instr.includes("no butter")) items = items.filter((p) => !/butter/i.test(p.name));
    if (instr.includes("double the cola")) items = items.map((p) => (/cola/i.test(p.name) ? { ...p, servings: 2, kcal: 1 } : p));
    return JSON.stringify({ items });
  }
  const desc = (prompt.match(/DESCRIPTION: (.*)/) || [])[1] ?? "";
  if (imageCount > 0 && /label misread/i.test(desc)) {
    return JSON.stringify({ items: [item({ name: "Mystery bar", serving: "1 bar", kcal: 900, protein_g: 5, carbs_g: 10, fat_g: 2, source: "label" })] });
  }
  if (imageCount > 0 && /label/i.test(desc)) {
    return JSON.stringify({ items: [item({ name: "Almond protein bar", serving: "1 bar (60 g)", kcal: 210, protein_g: 20, carbs_g: 22, fat_g: 7, source: "label" })], message: "Read from the label." });
  }
  const lib = [...prompt.matchAll(/^id=(\d+) \| ([^|]+) \|/gm)].find((m) => desc.toLowerCase().includes(m[2].trim().toLowerCase().replace(/^scan test /, "")));
  if (lib) {
    return JSON.stringify({ items: [item({ name: lib[2].trim(), servings: /half/i.test(desc) ? 0.5 : 1, kcal: 99999, source: "library", food_id: Number(lib[1]) })] });
  }
  if (/kebab shop/i.test(desc)) {
    return JSON.stringify({ items: [item({ name: "Chicken protein bowl", brand: "The Kebab Shop", serving: "1 bowl", kcal: 590, protein_g: 43, carbs_g: 27, fat_g: 34, look: "Wide shallow bowl of greens, truffle brown rice, grilled chicken and crispy chickpeas, sauces in small dishes" })] });
  }
  if (/eggs/i.test(desc)) {
    return JSON.stringify({ items: [
      item({ name: "Scrambled eggs", serving: "1 large egg", servings: 2, kcal: 90, protein_g: 6, carbs_g: 0.5, fat_g: 7, assumptions: "cooked in a little butter" }),
      item({ name: "Sourdough toast", serving: "1 slice", kcal: 120, protein_g: 4, carbs_g: 23, fat_g: 1, assumptions: "medium slice" }),
      item({ name: "Butter", serving: "1 tsp", kcal: 35, fat_g: 4, assumptions: "thin spread" }),
      item({ name: "Oat milk latte", serving: "12 oz", kcal: 130, protein_g: 3, carbs_g: 17, fat_g: 5 }),
    ] });
  }
  if (imageCount > 0) {
    return JSON.stringify({ items: [
      item({ name: "Grilled chicken breast", serving: "100 g", servings: 1.5, kcal: 165, protein_g: 31, fat_g: 3.6, assumptions: "~150 g, no skin" }),
      item({ name: "White rice", serving: "1 cup cooked", kcal: 205, protein_g: 4, carbs_g: 45, fat_g: 0.4, assumptions: "~1 cup" }),
    ] });
  }
  return JSON.stringify({ items: [], message: "I don't see any food in that." });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (status, body, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
  let raw = "";
  for await (const c of req) raw += c;

  if (url.pathname === "/v1/chat/completions" && req.method === "POST") {
    const body = JSON.parse(raw);
    const user = body.messages.find((m) => m.role === "user").content;
    const prompt = user.find((p) => p.type === "text").text;
    const images = user.filter((p) => p.type === "image_url").length;
    log.ai.push({ prompt, images, auth: req.headers.authorization, model: body.model, hasSystem: body.messages[0].role === "system", sentResponseFormat: !!body.response_format });
    if (/error500/i.test(prompt)) return send(500, { error: "boom" });
    return send(200, { choices: [{ message: { content: answer(prompt, images) } }] });
  }
  if (url.pathname === "/v1/images/generations" && req.method === "POST") {
    log.sprites.push(JSON.parse(raw));
    return send(200, { data: [{ b64_json: SPRITE }] });
  }
  const off = url.pathname.match(/^\/api\/v2\/product\/(\d+)\.json$/);
  if (off) {
    log.off.push(off[1]);
    return send(200, KNOWN[off[1]] ?? { status: 0 });
  }
  if (url.pathname === "/__log") return send(200, log);
  if (url.pathname === "/__reset") { log.ai.length = 0; log.off.length = 0; log.sprites.length = 0; return send(200, { ok: true }); }
  send(404, { error: "not found" });
});

if (import.meta.url === `file://${process.argv[1]}`) server.listen(PORT, () => console.log(`mock AI + OFF on ${PORT}`));
export const start = () => new Promise((resolve) => server.listen(PORT, () => resolve(server)));
