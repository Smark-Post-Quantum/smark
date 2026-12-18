import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";

// SQLite through Node's built-in node:sqlite. On the server data/ is a symlink to a folder deploys never touch.
const DATA = path.join(process.cwd(), "data");
mkdirSync(DATA, { recursive: true });

const SCHEMA = `
create table if not exists meta (k text primary key, v text);
create table if not exists accounts (id integer primary key, addr_hash text unique not null, address text not null, created integer not null);
create table if not exists nonces (nonce text primary key, created integer not null);
create table if not exists sessions (token_hash text primary key, account_id integer not null, expires integer not null);
create table if not exists admin_sessions (token_hash text primary key, expires integer not null);
`;

const g = globalThis as unknown as { __db?: DatabaseSync };
export const db: DatabaseSync =
  g.__db ??
  (() => {
    const d = new DatabaseSync(path.join(DATA, "smark.db"));
    d.exec("pragma busy_timeout = 5000; pragma journal_mode = wal;"); // busy_timeout first: switching to WAL can itself hit a lock (parallel build workers)
    d.exec(SCHEMA);
    g.__db = d;
    return d;
  })();

export const now = () => Date.now();

export function meta(k: string): string | undefined {
  return (db.prepare("select v from meta where k = ?").get(k) as { v: string } | undefined)?.v;
}
export function setMeta(k: string, v: string | null) {
  if (v) db.prepare("insert into meta (k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(k, v);
  else db.prepare("delete from meta where k = ?").run(k);
}
