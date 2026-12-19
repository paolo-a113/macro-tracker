import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";

// Draws the ring icon at several sizes with 3x supersampling, no image libraries needed.
const BG = [15, 19, 27], GREEN = [76, 201, 160], BLUE = [106, 166, 255];

function pixel(u, v) {
  const x = u - 0.5, y = v - 0.5, r = Math.hypot(x, y);
  if (Math.abs(r - 0.293) > 0.043) return BG;
  const a = (Math.atan2(y, x) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
  return a < 2 * Math.PI * 0.33 ? BLUE : GREEN;
}

function png(size) {
  const S = 3, rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = pixel((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
        r += c[0]; g += c[1]; b += c[2];
      }
      row[1 + px * 3] = r / (S * S); row[2 + px * 3] = g / (S * S); row[3 + px * 3] = b / (S * S);
    }
    rows.push(row);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
  writeFileSync(`public/${file}`, png(size));
  console.log("wrote public/" + file);
}
