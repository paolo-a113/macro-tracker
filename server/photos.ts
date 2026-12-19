import { HttpError } from "./http.ts";

const MAX_PHOTO_BYTES = 1_500_000;
const RETENTION_DAYS = 30;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export function decodeDataUrl(dataUrl: unknown): { bytes: Uint8Array; contentType: string } {
  const m = typeof dataUrl === "string" ? /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
  if (!m || !TYPES.includes(m[1])) throw new HttpError(400, "Photos must be JPEG, PNG or WebP images");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  } catch {
    throw new HttpError(400, "That photo could not be read");
  }
  if (bytes.length > MAX_PHOTO_BYTES) throw new HttpError(413, "That photo is too large");
  return { bytes, contentType: m[1] };
}

export async function purgeOldPhotos(db: D1Database, now = Date.now()) {
  await db.batch([
    db.prepare("delete from photos where created_at < ?1").bind(now - RETENTION_DAYS * 86_400_000),
    db.prepare("update entries set photo_id = null where photo_id is not null and photo_id not in (select id from photos)"),
  ]);
}

export async function storePhoto(db: D1Database, dataUrl: string): Promise<string> {
  const { bytes, contentType } = decodeDataUrl(dataUrl);
  const id = crypto.randomUUID();
  await db.prepare("insert into photos (id, data, content_type, created_at) values (?1, ?2, ?3, ?4)").bind(id, bytes.buffer, contentType, Date.now()).run();
  return id;
}

export async function photoResponse(db: D1Database, id: string): Promise<Response> {
  const row = await db.prepare("select data, content_type from photos where id = ?1").bind(id).first<{ data: ArrayBuffer | number[]; content_type: string }>();
  if (!row) throw new HttpError(404, "Photo not found or expired");
  const body = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data).buffer;
  return new Response(body, { headers: { "content-type": row.content_type, "cache-control": "private, max-age=86400" } });
}
