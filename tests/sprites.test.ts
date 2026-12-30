import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeSprite, spriteKey, spritePrompt, spriteSubject, visible } from "../server/sprites.ts";

test("a picture is drawn from the full description, else from name and brand", () => {
  assert.equal(spriteSubject({ name: "Banana" }), "Banana");
  assert.equal(spriteSubject({ name: "Frappe", brand: "Earthbar" }), "Frappe from Earthbar");
  assert.equal(spriteSubject({ name: "Frappe", brand: "Earthbar", description: "no whip, 340 cal" }), "Frappe from Earthbar: no whip");
  assert.equal(spriteSubject({ name: "Frappe", brand: "Earthbar", look: "Frappe, no whip" }), "Frappe, no whip");
  const cup = { name: "Frappe", brand: "Earthbar" };
  assert.equal(spriteSubject({ ...cup, look: "Blended frappe in a takeaway cup." }), 'Blended frappe in a takeaway cup, with the word "Earthbar" on it', "a forgotten brand is added");
  assert.equal(spriteSubject({ ...cup, look: "Frappe in an Earthbar cup" }), "Frappe in an Earthbar cup");
  assert.equal(spriteSubject({ name: "Salad", brand: "Sweetgreen", look: "Green salad with chicken" }), "Green salad with chicken");
  assert.match(spritePrompt("Banana."), /^Banana\. Draw this as a continuous line/);
  assert.equal(spriteSubject({ ...cup, look: "Latte in a tall clear glass." }), "Latte in a tall clear glass.", "no logo is forced onto a glass");
});

test("foods that look the same share a picture; visible differences do not", () => {
  const key = (name: string, look?: string) => spriteKey(spriteSubject({ name, look }));
  assert.equal(key("  Oat  MILK-latte "), key("oat milk latte"));
  assert.notEqual(key("Frappe", "Frappe with whipped cream"), key("Frappe", "Frappe, no whipped cream"));
  assert.equal(key("Crème brûlée"), "crème brûlée");
});

test("only real, reasonably small PNG or WebP bytes are stored", () => {
  const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
  assert.equal(decodeSprite(b64("RIFF1234WEBPdata"))?.contentType, "image/webp");
  assert.equal(decodeSprite(b64("\x89PNG\r\n\x1a\n0000"))?.contentType, "image/png");
  for (const bad of [b64("<svg onload=alert(1)>"), b64("<html>"), "", null, 5, "%%%"]) assert.equal(decodeSprite(bad), null);
  assert.equal(decodeSprite(Buffer.alloc(1_000_000).toString("base64")), null);
});

test("numbers never reach the picture, so correcting them never redraws it", () => {
  assert.equal(visible("crispy chickpeas, estimated 590 calories, 43g protein, 27g carbs, 34g fat, 1225mg sodium"), "crispy chickpeas");
  assert.equal(visible("mocha fit frappe from earthbar, 340 cal 22p 45c 8f"), "mocha fit frappe from earthbar");
  assert.equal(visible("iced triple espresso, 1 pump classic syrup"), "iced triple espresso, 1 pump classic syrup");
});
