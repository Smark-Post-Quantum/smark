import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db, now } from "./db";

// Wallet sign-in (SIWE, EIP-4361): nonce -> signed message -> httpOnly session cookie.
const SECRET = process.env.SESSION_SECRET || "dev-only-secret";
export const SESSION_COOKIE = "smark_session";
const DAY = 86400_000;

/** HTTPS as seen by the visitor; behind Caddy the app itself only sees http on 127.0.0.1. */
export const isHttps = (req: Request) => req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https");
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const addrHash = (a: string) => createHmac("sha256", SECRET).update(a.toLowerCase()).digest("hex");

export type Account = { id: number; address: string; created: number };

export function newNonce() {
  const n = randomBytes(12).toString("hex");
  db.prepare("delete from nonces where created < ?").run(now() - 10 * 60_000);
  db.prepare("insert into nonces (nonce, created) values (?, ?)").run(n, now());
  return n;
}
export function useNonce(n: string) {
  return db.prepare("delete from nonces where nonce = ? and created > ?").run(n, now() - 10 * 60_000).changes === 1;
}

export function upsertAccount(address: string): Account {
  const h = addrHash(address);
  db.prepare("insert or ignore into accounts (addr_hash, address, created) values (?, ?, ?)").run(h, address.toLowerCase(), now());
  return db.prepare("select id, address, created from accounts where addr_hash = ?").get(h) as Account;
}

export function createSession(accountId: number) {
  const token = randomBytes(32).toString("hex");
  db.prepare("delete from sessions where expires < ?").run(now());
  db.prepare("insert into sessions (token_hash, account_id, expires) values (?, ?, ?)").run(sha(token), accountId, now() + DAY);
  return token;
}

export async function sessionAccount(): Promise<Account | null> {
  const t = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!t) return null;
  const s = db.prepare("select account_id from sessions where token_hash = ? and expires > ?").get(sha(t), now()) as { account_id: number } | undefined;
  if (!s) return null;
  return (db.prepare("select id, address, created from accounts where id = ?").get(s.account_id) as Account | undefined) ?? null;
}

export const err = (status: number, message: string, type = "invalid_request_error") =>
  Response.json({ error: { message, type } }, { status, headers: { "cache-control": "no-store" } });
