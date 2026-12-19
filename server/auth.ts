import type { Env } from "./env.ts";
import { HttpError, json } from "./http.ts";

const SESSION_DAYS = 90;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;

const isLocal = (req: Request) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(req.url).hostname);

const sha256 = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (value: string) => hex(await sha256(value));
const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function cookie(req: Request, name: string) {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

function setCookie(req: Request, value: string, maxAge: number) {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `session=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

/** Compares hashes of both values so neither length nor content leaks through timing. */
async function safeEqual(a: string, b: string) {
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual(x: ArrayBufferView, y: ArrayBufferView): boolean };
  return subtle.timingSafeEqual(await sha256(a), await sha256(b));
}

export async function isAuthed(req: Request, env: Env): Promise<boolean> {
  if (env.DEV_AUTH_BYPASS === "1" && isLocal(req)) return true;
  const token = cookie(req, "session");
  if (!token) return false;
  const row = await env.DB.prepare("select 1 as ok from sessions where id = ?1 and expires > ?2")
    .bind(await sha256Hex(token), Date.now())
    .first();
  return !!row;
}

export async function login(req: Request, env: Env): Promise<Response> {
  if (!env.PASSCODE) throw new HttpError(503, "Sign-in is not configured (PASSCODE secret is not set)");

  const ip = req.headers.get("cf-connecting-ip") ?? "local";
  const now = Date.now();
  const failures = await env.DB.prepare("select count(*) as n from login_failures where ip = ?1 and at > ?2")
    .bind(ip, now - FAILURE_WINDOW_MS)
    .first<{ n: number }>();
  if ((failures?.n ?? 0) >= MAX_FAILURES) throw new HttpError(429, "Too many wrong attempts. Try again in 15 minutes.");

  let given = "";
  try {
    given = String(((await req.json()) as { passcode?: unknown }).passcode ?? "");
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }

  if (!(await safeEqual(given, env.PASSCODE))) {
    await env.DB.batch([
      env.DB.prepare("insert into login_failures (ip, at) values (?1, ?2)").bind(ip, now),
      env.DB.prepare("delete from login_failures where at < ?1").bind(now - FAILURE_WINDOW_MS),
    ]);
    throw new HttpError(401, "Wrong passcode");
  }

  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare("delete from sessions where expires < ?1").bind(now),
    env.DB.prepare("delete from login_failures where ip = ?1").bind(ip),
    env.DB.prepare("insert into sessions (id, expires) values (?1, ?2)").bind(await sha256Hex(token), now + SESSION_DAYS * 86_400_000),
  ]);
  return json(200, { ok: true }, { "set-cookie": setCookie(req, token, SESSION_DAYS * 86_400) });
}

export async function logout(req: Request, env: Env): Promise<Response> {
  const token = cookie(req, "session");
  if (token) await env.DB.prepare("delete from sessions where id = ?1").bind(await sha256Hex(token)).run();
  return json(200, { ok: true }, { "set-cookie": setCookie(req, "", 0) });
}
