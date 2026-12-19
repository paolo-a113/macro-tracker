export interface Prepared {
  /** A downscaled JPEG, small enough to upload quickly and cheap for the AI to read. */
  dataUrl: string;
  /** Digits of a barcode found in the photo, read on the phone before anything is uploaded. */
  barcode: string | null;
}

const UPLOAD_SIDE = 1280;
const DECODE_SIDE = 1600;
const MAX_DATA_URL = 1_900_000;

type ZXing = typeof import("zxing-wasm/reader");
let zxing: Promise<ZXing> | null = null;

// The reader and its ~1 MB WebAssembly file are only fetched the first time a photo is scanned.
function loadReader(): Promise<ZXing> {
  zxing ??= (async () => {
    const mod = await import("zxing-wasm/reader");
    const wasm = (await import("zxing-wasm/reader/zxing_reader.wasm?url")).default;
    await mod.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasm : prefix + path) },
      fireImmediately: true,
    });
    return mod;
  })();
  return zxing;
}

function draw(bitmap: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't process photos");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function findBarcode(canvas: HTMLCanvasElement): Promise<string | null> {
  try {
    const { readBarcodes } = await loadReader();
    const ctx = canvas.getContext("2d")!;
    const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
      formats: ["EAN13", "EAN8", "UPCA", "UPCE"],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });
    const hit = results.find((r) => r.isValid && /^\d{8}$|^\d{12,14}$/.test(r.text));
    return hit ? hit.text : null;
  } catch {
    // A failed scan just means the AI reads the photo instead.
    return null;
  }
}

export async function prepareImage(file: File): Promise<Prepared> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const barcode = await findBarcode(draw(bitmap, DECODE_SIDE));
    const small = draw(bitmap, UPLOAD_SIDE);
    let dataUrl = small.toDataURL("image/jpeg", 0.75);
    if (dataUrl.length > MAX_DATA_URL) dataUrl = small.toDataURL("image/jpeg", 0.5);
    return { dataUrl, barcode };
  } finally {
    bitmap.close();
  }
}
