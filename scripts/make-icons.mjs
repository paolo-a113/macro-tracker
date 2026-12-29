// Renders public/icon.svg into the PNG icons and the iPhone launch screens, using the Chrome that the browser tests use.
// Run after changing icon.svg: node scripts/make-icons.mjs
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { SPLASH } from "./splash-sizes.mjs";

const svg = readFileSync("public/icon.svg", "utf8");
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();

async function render(file, width, height, html) {
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>*{margin:0}body{width:${width}px;height:${height}px;background:#FBF6EF;overflow:hidden}svg{display:block}</style>${html}`);
  await page.screenshot({ path: `public/${file}` });
  console.log("wrote public/" + file);
}

for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
  await render(file, size, size, svg.replace("<svg ", `<svg width="${size}" height="${size}" `));
}

mkdirSync("public/splash", { recursive: true });
for (const [w, h, scale] of SPLASH) {
  const width = w * scale;
  const height = h * scale;
  const s = 120 * scale;
  const logo = svg.replace("<svg ", `<svg width="${s}" height="${s}" `);
  await render(`splash/${width}x${height}.png`, width, height, `<div style="position:absolute;left:${(width - s) / 2}px;top:${(height - s) / 2}px;border-radius:${30 * scale}px;overflow:hidden">${logo}</div>`);
}
await browser.close();
