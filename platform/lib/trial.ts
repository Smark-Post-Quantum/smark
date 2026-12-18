import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { sha } from "./auth";

// Free chat trial: a number of prompts per browser (an httpOnly random cookie, stored only as
// its hash), plus one daily pool shared by everyone, since anyone can clear a cookie. No IP, no account, no prompt is kept.
export const TRIAL_PROMPTS = Number(process.env.TRIAL_PROMPTS || 30);
export const TRIAL_DAILY = Number(process.env.TRIAL_DAILY || 2000);
const COOKIE = "smark_trial";
const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

db.exec(`
create table if not exists trial (client_hash text primary key, used integer not null default 0);
create table if not exists trial_daily (day text primary key, used integer not null default 0);
`);

async function trialId(create: boolean) {
  const jar = await cookies();
  let id = jar.get(COOKIE)?.value;
  if (!id && create) {
    id = randomBytes(16).toString("hex");
    jar.set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 365 * 86400 });
  }
  return id ? sha(id) : null;
}

const dailyLeft = () => {
  const r = db.prepare("select used from trial_daily where day = ?").get(utcDay()) as { used: number } | undefined;
  return Math.max(0, TRIAL_DAILY - (r?.used ?? 0));
};

/** This browser's free prompts left (also bounded by today's shared pool). Creates the trial cookie on first visit. */
export async function trialState() {
  const h = await trialId(true);
  const r = db.prepare("select used from trial where client_hash = ?").get(h) as { used: number } | undefined;
  const mine = Math.max(0, TRIAL_PROMPTS - (r?.used ?? 0));
  return { left: Math.min(mine, dailyLeft()), total: TRIAL_PROMPTS, dailyEmpty: dailyLeft() === 0 };
}

/** Spend one free prompt: "ok", "used_up" (this browser, or no trial cookie) or "daily_cap" (today's shared pool). */
export async function useTrial(): Promise<{ result: "ok" | "used_up" | "daily_cap"; refund: () => void }> {
  const none = { refund: () => {} };
  const h = await trialId(false);
  if (!h) return { result: "used_up", ...none };
  const day = utcDay();
  db.exec("begin immediate");
  try {
    db.prepare("insert or ignore into trial (client_hash) values (?)").run(h);
    if (db.prepare("update trial set used = used + 1 where client_hash = ? and used < ?").run(h, TRIAL_PROMPTS).changes !== 1) {
      db.exec("rollback");
      return { result: "used_up", ...none };
    }
    db.prepare("insert or ignore into trial_daily (day) values (?)").run(day);
    if (db.prepare("update trial_daily set used = used + 1 where day = ? and used < ?").run(day, TRIAL_DAILY).changes !== 1) {
      db.exec("rollback");
      return { result: "daily_cap", ...none };
    }
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
  let done = false;
  // a prompt the model host never answered is given back
  const refund = () => {
    if (done) return;
    done = true;
    db.prepare("update trial set used = max(0, used - 1) where client_hash = ?").run(h);
    db.prepare("update trial_daily set used = max(0, used - 1) where day = ?").run(day);
  };
  return { result: "ok", refund };
}
