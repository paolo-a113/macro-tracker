import { ArrowUp, Camera, Dumbbell, LoaderCircle, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api.ts";
import { prepareImage } from "../image.ts";
import type { Prepared } from "../image.ts";
import { soft, spring } from "../motion.tsx";
import type { ParseResult } from "../types.ts";

const MAX_PHOTOS = 4;

export function LogBar(props: {
  /** Floats above the tab bar, always in thumb reach. */
  pinned?: boolean;
  hidden?: boolean;
  onResult: (r: ParseResult) => void; onManual: () => void; onWorkout: () => void;
}) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<(Prepared & { key: number })[]>([]);
  const [dragging, setDragging] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<{ ai: boolean; remaining: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const field = useRef<HTMLTextAreaElement>(null);

  // Grows with the description, up to a few lines.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 3, 132)}px`;
  }, [text]);

  useEffect(() => {
    api.config().then(setStatus, () => setStatus(null));
  }, [busy]);

  // Pasting a copied photo anywhere on the page adds it, unless a dialog is open.
  const addFiles = useRef(onFiles);
  addFiles.current = onFiles;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (files.length === 0 || document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      void addFiles.current(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  async function onFiles(files: File[]) {
    if (files.length === 0 || busy || preparing) return;
    setError("");
    setPreparing(true);
    try {
      const room = MAX_PHOTOS - photos.length;
      const next: (Prepared & { key: number })[] = [];
      for (const file of files.slice(0, room)) next.push({ ...(await prepareImage(file)), key: nextKey.current++ });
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
    <section
      className={`card logbar ${props.pinned ? "pinned" : ""} ${dragging ? "drag" : ""}`}
      hidden={props.hidden}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void onFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
      }}
    >
      {photos.length > 0 && (
        <div className="thumbs">
          <AnimatePresence initial={true} mode="popLayout">
          {photos.map((p, i) => (
            <motion.div key={p.key} className="thumb-wrap" {...soft} transition={spring}>
              <img src={p.dataUrl} alt={`Photo ${i + 1}`} />
              {p.barcode && <span className="bc">{p.barcode}</span>}
              <button aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((_, j) => j !== i))}>
                <X />
              </button>
            </motion.div>
          ))}
          </AnimatePresence>
        </div>
      )}
      <div className="logrow">
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles([...(e.target.files ?? [])])} aria-label="Add photos" />
        <button className="cam" aria-label="Take or choose photos" disabled={busy || photos.length >= MAX_PHOTOS} onClick={() => fileInput.current?.click()}>
          <Camera />
        </button>
        <textarea
          ref={field}
          className="logtext"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void send();
          }}
          placeholder="What did you eat?"
          enterKeyHint="send"
          maxLength={2000}
          aria-label="Describe what you ate"
        />
        {ready || busy || preparing ? (
          <button className="send" aria-label="Send" disabled={!ready || busy || preparing} onClick={() => void send()}>
            {busy || preparing ? <LoaderCircle className="breathe" /> : <ArrowUp />}
          </button>
        ) : (
          <>
            <button className="find" aria-label="Add workout" onClick={props.onWorkout}>
              <Dumbbell />
            </button>
            <button className="find" aria-label="Search my foods or enter manually" onClick={props.onManual}>
              <Search />
            </button>
          </>
        )}
      </div>
      {preparing && <p className="note breathe">Reading photos…</p>}
      {busy && <p className="note breathe">Working it out… this can take a few seconds.</p>}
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
    </section>
  );
}
