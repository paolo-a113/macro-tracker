import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { prepareImage } from "../image.ts";
import type { Prepared } from "../image.ts";
import type { ParseResult } from "../types.ts";

const MAX_PHOTOS = 4;

export function LogBar(props: { onResult: (r: ParseResult) => void; onManual: () => void }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Prepared[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<{ ai: boolean; remaining: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.config().then(setStatus, () => setStatus(null));
  }, [busy]);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError("");
    setPreparing(true);
    try {
      const room = MAX_PHOTOS - photos.length;
      const next: Prepared[] = [];
      for (const file of [...files].slice(0, room)) next.push(await prepareImage(file));
      setPhotos((p) => [...p, ...next]);
      if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos at a time.`);
    } catch {
      setError("That photo couldn't be read. Try another one.");
    } finally {
      setPreparing(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function send() {
    if (busy || preparing || (!text.trim() && photos.length === 0)) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.parse({
        text: text.trim(),
        images: photos.map((p) => p.dataUrl),
        barcodes: photos.flatMap((p, image) => (p.barcode ? [{ code: p.barcode, image }] : [])),
      });
      setText("");
      setPhotos([]);
      props.onResult(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const ready = !!text.trim() || photos.length > 0;
  return (
    <div className="logbar">
      {photos.length > 0 && (
        <div className="thumbs">
          {photos.map((p, i) => (
            <div key={i} className="thumb-wrap">
              <img src={p.dataUrl} alt={`Photo ${i + 1}`} />
              {p.barcode && <span className="bc">▮▯ {p.barcode}</span>}
              <button aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="logrow">
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} aria-label="Add photos" />
        <button className="cam" aria-label="Take or choose photos" disabled={busy || photos.length >= MAX_PHOTOS} onClick={() => fileInput.current?.click()}>
          📷
        </button>
        <input
          className="logtext"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          placeholder="What did you eat?"
          enterKeyHint="send"
          maxLength={2000}
          aria-label="Describe what you ate"
        />
        <button className="send" aria-label="Send" disabled={!ready || busy || preparing} onClick={() => void send()}>
          {busy || preparing ? "…" : "➤"}
        </button>
      </div>
      {preparing && <p className="note">Reading photos…</p>}
      {busy && <p className="note">Working it out… this can take a few seconds.</p>}
      {error && (
        <p className="error">
          {error}{" "}
          <button className="link" onClick={props.onManual}>
            Add it manually
          </button>
        </p>
      )}
      {status && !status.ai && <p className="note">AI logging isn't set up yet. Barcodes, search and manual entry still work.</p>}
      {status?.ai && status.remaining <= 10 && <p className="note">{status.remaining} AI logs left today.</p>}
      <button className="link manual" onClick={props.onManual}>
        Search my foods or enter manually
      </button>
    </div>
  );
}
