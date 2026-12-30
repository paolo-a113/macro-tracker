/** Side of the square the food's outline is read at, and the margin added so a shadow can spill past the picture. */
export const N = 64;
export const PAD = 8;
const SIZE = N + 2 * PAD;

/**
 * A resting shadow for a cut-out picture, from its opacity alone (N x N, 0-255). It only appears where the lower edge
 * runs level, since that is what touches down: under a cup's base but not its sides, and under each dish separately.
 * Returns opacity for a square of N + 2 * PAD.
 */
export function restingShadow(alpha: ArrayLike<number>): Uint8ClampedArray<ArrayBuffer> {
  const bottom = Array.from({ length: N }, (_, x) => {
    for (let y = N - 1; y >= 0; y--) if (alpha[y * N + x] > 128) return y;
    return -1;
  });
  const touch = bottom.map((y, x) => {
    if (y < 0) return 0;
    const [l, r] = [bottom[Math.max(0, x - 2)], bottom[Math.min(N - 1, x + 2)]];
    const slope = Math.max(l < 0 ? 0 : Math.abs(y - l), r < 0 ? 0 : Math.abs(y - r)) / 2;
    return Math.max(0, 1 - slope / 0.9);
  });

  // A short level bit well above the lowest point, like the underside of a mug's handle, hangs in the air.
  const lowest = Math.max(...bottom);
  for (let x = 0; x < N; x++) {
    if (touch[x] === 0) continue;
    let end = x;
    while (end < N && touch[end] > 0) end++;
    const hangs = end - x < 12 && lowest - Math.max(...bottom.slice(x, end)) > 6;
    for (; x < end; x++) if (hangs) touch[x] = 0;
  }

  const out = new Float32Array(SIZE * SIZE);
  // A tight dark line where it meets the surface, then a wide soft one leaning right: the light comes from upper left.
  for (const { rx, ry, dx, dy, strength } of [
    { rx: 2, ry: 1, dx: 0.3, dy: 0.3, strength: 1 },
    { rx: 6.5, ry: 2.9, dx: 2.2, dy: 1.3, strength: 0.78 },
  ]) {
    for (let x = 0; x < N; x++) {
      if (touch[x] === 0) continue;
      const [cx, cy] = [x + PAD + dx, bottom[x] + PAD + dy];
      for (let py = Math.max(0, Math.floor(cy - 2.6 * ry)); py <= Math.min(SIZE - 1, cy + 2.6 * ry); py++) {
        for (let px = Math.max(0, Math.floor(cx - 2.6 * rx)); px <= Math.min(SIZE - 1, cx + 2.6 * rx); px++) {
          const v = strength * touch[x] * Math.exp(-(((px - cx) / rx) ** 2) - ((py - cy) / ry) ** 2);
          const i = py * SIZE + px;
          if (v > out[i]) out[i] = v;
        }
      }
    }
  }
  return Uint8ClampedArray.from(out, (v) => v * 255);
}

const made = new Map<string, string>();

/** The shadow for a loaded picture as an image URL; remembered per picture. */
export function shadowFor(id: string, img: HTMLImageElement): string {
  const known = made.get(id);
  if (known !== undefined) return known;
  let url = "";
  try {
    const read = document.createElement("canvas");
    read.width = read.height = N;
    const g = read.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, N, N);
    const rgba = g.getImageData(0, 0, N, N).data;
    const shade = restingShadow(Uint8Array.from({ length: N * N }, (_, i) => rgba[i * 4 + 3]));
    const write = document.createElement("canvas");
    write.width = write.height = SIZE;
    const w = write.getContext("2d")!;
    const pixels = w.createImageData(SIZE, SIZE);
    shade.forEach((a, i) => pixels.data.set([5, 1, 10, a], i * 4));
    w.putImageData(pixels, 0, 0);
    url = write.toDataURL();
  } catch {
    // No shadow is better than no picture.
  }
  made.set(id, url);
  return url;
}
