import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeSprite, spriteKey, spritePrompt } from "../server/sprites.ts";

test("the same food shares a picture however it is written", () => {
  assert.equal(spriteKey("  Mocha FIT-frappe "), "mocha fit frappe");
  assert.equal(spriteKey("Greek yogurt (Fage)"), "greek yogurt");
  assert.equal(spriteKey("Crème brûlée"), "crème brûlée");
  assert.notEqual(spriteKey("Oat milk"), spriteKey("Milk"));
  assert.equal(spriteKey("!!!"), "");
});

test("the prompt names the food", () => assert.match(spritePrompt("banana"), /this food: "banana"/));

test("only real, reasonably small PNG or WebP bytes are stored", () => {
  const b64 = (s: string) => Buffer.from(s, "latin1").toString("base64");
  assert.equal(decodeSprite(b64("RIFF1234WEBPdata"))?.contentType, "image/webp");
  assert.equal(decodeSprite(b64("\x89PNG\r\n\x1a\n0000"))?.contentType, "image/png");
  for (const bad of [b64("<svg onload=alert(1)>"), b64("<html>"), "", null, 5, "%%%"]) assert.equal(decodeSprite(bad), null);
  assert.equal(decodeSprite(Buffer.alloc(1_000_000).toString("base64")), null);
});
