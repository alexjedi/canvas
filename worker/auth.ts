import type { Role } from "../shared/api";
import type { Env } from "./env";
import { fail, json, readJson } from "./http";

const COOKIE = "canvas_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const FAILURE_WINDOW = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const encoder = new TextEncoder();

const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

const fromHex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));

const sessionKey = (env: Env) => crypto.subtle.importKey("raw", encoder.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export const hashToken = async (token: string) => toHex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));

async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !hash) return false;
  const expected = fromHex(hash);
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: fromHex(salt), iterations: Number(iterations) }, key, expected.length * 8);
  return crypto.subtle.timingSafeEqual(derived, expected);
}

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export async function isOwner(request: Request, env: Env): Promise<boolean> {
  const value = new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
  if (!value || !env.SESSION_SECRET) return false;
  const [expires, signature] = value.split(".");
  if (!signature || Number(expires) < Date.now() / 1000) return false;
  return crypto.subtle.verify("HMAC", await sessionKey(env), fromHex(signature), encoder.encode(expires));
}

export async function projectRole(request: Request, env: Env, project: string): Promise<Role | null> {
  if (await isOwner(request, env)) return "owner";
  const token =
    /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? /^canvas, ([0-9a-f]+)$/.exec(request.headers.get("sec-websocket-protocol") ?? "")?.[1];
  if (!token) return null;
  const link = await env.DB.prepare("SELECT role FROM links WHERE hash = ? AND project = ? AND revoked = 0")
    .bind(await hashToken(token), project)
    .first<{ role: Role }>();
  return link?.role ?? null;
}

export async function login(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request, 4096);
  if (!body || typeof body.password !== "string") return fail(400, "Password required");
  const now = Date.now();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS failures FROM logins WHERE at > ?")
    .bind(now - FAILURE_WINDOW)
    .first<{ failures: number }>();
  if ((recent?.failures ?? 0) >= MAX_FAILURES) return fail(429, "Too many attempts, try again later");
  if (!env.OWNER_PASSWORD_HASH || !env.SESSION_SECRET || !(await verifyPassword(env.OWNER_PASSWORD_HASH, body.password))) {
    await env.DB.prepare("INSERT INTO logins (at) VALUES (?)").bind(now).run();
    return fail(401, "Wrong password");
  }
  await env.DB.prepare("DELETE FROM logins").run();
  const expires = String(Math.floor(now / 1000) + SESSION_SECONDS);
  const signature = toHex(await crypto.subtle.sign("HMAC", await sessionKey(env), encoder.encode(expires)));
  return json({ owner: true }, 200, { "set-cookie": cookie(`${expires}.${signature}`, SESSION_SECONDS) });
}

export const logout = () => json({ owner: false }, 200, { "set-cookie": cookie("", 0) });
