// The receipt ledger: every anchor the backend computes becomes a receipt, and
// receipts are sealed in batches with a post-quantum signature.
//
//   data/pq/receipts.jsonl  one receipt per line, append-only
//   data/pq/seals.jsonl     one seal per line; seal n covers the receipts after seal n-1
//
// Env: PQ_PASSPHRASE unlocks the signing key (without it the ledger records but
// does not seal), PQ_SEAL_EVERY seconds between seals (600), PQ_RECEIPT_EVERY
// minimum seconds between two receipts for one stock (60).
import { existsSync, readFileSync, appendFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import * as seal from "./seal.mjs";
import * as keys from "./keys.mjs";

const RECEIPTS = join(keys.DIR, "receipts.jsonl");
const SEALS = join(keys.DIR, "seals.jsonl");
const RECEIPT_EVERY = +(process.env.PQ_RECEIPT_EVERY || 60);
const SEAL_EVERY = +(process.env.PQ_SEAL_EVERY || 600);

const readLines = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const r6 = (x) => (x == null || !Number.isFinite(+x) ? null : +(+x).toFixed(6));

export function createLedger({ log = console.log } = {}) {
  const receipts = readLines(RECEIPTS);
  const seals = readLines(SEALS);
  const byId = new Map(receipts.map((r, i) => [r.id, i]));
  // start index of each seal's batch
  const starts = [];
  let sealed = 0;
  for (const s of seals) { starts.push(sealed); sealed += s.signed.receipts; }
  const lastAt = new Map();
  for (const r of receipts) lastAt.set(r.sym, r.t);

  let signer = null, lockReason = null, sealing = false;
  try {
    signer = keys.unlock(keys.passphrase());
    if (!signer) lockReason = keys.loadPublic() ? "PQ_PASSPHRASE is not set" : "no key yet: run npm run pq -- keys";
  } catch (e) { lockReason = e.message; }
  const pub = signer?.pub ?? keys.loadPublic();

  // a quick self-check on start: the chain links and each batch matches its root
  const problems = verifyAll();
  if (problems.length) log("pq: ledger problems: " + problems.join("; "));
  log(`pq: ${receipts.length} receipts, ${seals.length} seals, signer ${pub?.id ?? "none"}${signer ? "" : " (locked: " + lockReason + ")"}`);

  function verifyAll() {
    const out = [];
    let at = 0;
    seals.forEach((s, i) => {
      if (s.signed.seq !== i) out.push(`seal ${i} has seq ${s.signed.seq}`);
      if (s.signed.prev !== (i ? seal.sealHash(seals[i - 1]) : null)) out.push(`seal ${i} does not link to seal ${i - 1}`);
      const batch = receipts.slice(at, at + s.signed.receipts);
      if (batch.length !== s.signed.receipts || seal.merkleRoot(batch.map(seal.leafHash)).toString("hex") !== s.signed.root) out.push(`seal ${i}: receipts do not match its root`);
      at += s.signed.receipts;
    });
    return out;
  }

  /** Turn a /api/live snapshot into receipts (only fresh, non-stale prices). */
  function record(snapshot) {
    if (!snapshot?.fresh) return 0;
    let n = 0;
    for (const m of snapshot.markets || []) {
      if (m.error || m.stale || !Number.isFinite(m.anchor)) continue;
      if (snapshot.now - (lastAt.get(m.sym) ?? 0) < RECEIPT_EVERY) continue;
      const body = {
        t: snapshot.now, sym: m.sym, session: snapshot.clock?.state ?? null,
        mid: r6(m.mid), basis: r6(m.basis), anchor: r6(m.anchor), lastClose: r6(m.lastClose),
        sigmaPct: r6(m.sigmaPct), feeBps: r6(m.feeBps), src: m.src ?? null,
      };
      const r = { id: "r_" + createHash("sha256").update(seal.canonical(body)).digest("hex").slice(0, 16), ...body };
      if (byId.has(r.id)) continue;
      mkdirSync(keys.DIR, { recursive: true });
      appendFileSync(RECEIPTS, JSON.stringify(r) + "\n");
      byId.set(r.id, receipts.length);
      receipts.push(r);
      lastAt.set(m.sym, r.t);
      n++;
    }
    return n;
  }

  function signInWorker(msg) {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL("./sign-worker.mjs", import.meta.url), { workerData: { alg: seal.ALG, msg: msg.toString("hex"), sk: signer.sk.toString("hex"), context: seal.CONTEXT.toString("hex") } });
      w.once("message", (hex) => resolve(Buffer.from(hex, "hex")));
      w.once("error", reject);
    });
  }

  /** Seal every receipt not yet sealed. Returns the new seal, or null. */
  async function sealPending() {
    if (!signer || sealing || receipts.length === sealed) return null;
    sealing = true;
    try {
      const batch = receipts.slice(sealed);
      const msgs = [];
      const draft = seal.makeSeal({ receipts: batch, prev: seals.at(-1) ?? null, seq: seals.length, sk: signer.sk, pk: signer.pk, keyId: signer.pub.id, signFn: (m) => (msgs.push(m), Buffer.alloc(0)) });
      draft.sig = (await signInWorker(msgs[0])).toString("hex");
      if (!seal.checkSeal(draft, signer.pk).ok) throw new Error("new seal does not verify");
      appendFileSync(SEALS, JSON.stringify(draft) + "\n");
      starts.push(sealed);
      seals.push(draft);
      sealed += batch.length;
      log(`pq: seal #${draft.signed.seq} over ${batch.length} receipts, root ${draft.signed.root.slice(0, 16)}…`);
      return draft;
    } finally { sealing = false; }
  }

  const sealOf = (idx) => (idx >= sealed ? null : starts.findLastIndex((s) => s <= idx));
  const summary = (s) => ({ seq: s.signed.seq, root: s.signed.root, receipts: s.signed.receipts, first: s.signed.first, last: s.signed.last, prev: s.signed.prev, sealedAt: s.signed.sealedAt, key: s.signed.key, hash: seal.sealHash(s) });

  return {
    record, sealPending, verifyAll,
    start() {
      const t = setInterval(() => sealPending().catch((e) => log("pq: seal failed: " + e.message)), SEAL_EVERY * 1000);
      t.unref();
    },
    status: () => ({
      alg: seal.ALG, kem: pub?.kem?.alg ?? null, key: pub?.id ?? null,
      signing: !!signer, locked: signer ? null : lockReason, sealing,
      receipts: receipts.length, pending: receipts.length - sealed, seals: seals.length,
      sealEverySec: SEAL_EVERY, receiptEverySec: RECEIPT_EVERY,
      latest: seals.length ? summary(seals.at(-1)) : null,
    }),
    publicKey: () => pub,
    seals: (limit = 20) => seals.slice(-limit).reverse().map(summary),
    seal: (seq) => seals[seq] ?? null,
    receipts(limit = 30, sym) {
      const out = [];
      for (let i = receipts.length - 1; i >= 0 && out.length < limit; i--) if (!sym || receipts[i].sym === sym) out.push({ ...receipts[i], seal: sealOf(i) });
      return out;
    },
    proof(id) {
      const i = byId.get(id);
      if (i == null) return { error: "no such receipt" };
      const seq = sealOf(i);
      if (seq == null) return { error: "not sealed yet", pending: true };
      const s = seals[seq], start = starts[seq];
      return seal.makeProof(receipts.slice(start, start + s.signed.receipts), i - start, s);
    },
    // for backups
    files: () => ({ receipts: RECEIPTS, seals: SEALS }),
  };
}
