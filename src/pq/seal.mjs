// Seals and proofs for price receipts, signed with SLH-DSA-SHAKE-128s.
//
// A receipt is one anchor observation (symbol, time, perps price, basis, anchor,
// fee, and the SHA-256 of the raw upstream responses it came from). Receipts are
// sealed in batches: a Merkle tree over the batch (RFC 9162 shape: leaf =
// SHA-256(0x00 || canonical JSON), node = SHA-256(0x01 || left || right)), and
// the root is signed. Each seal also signs the hash of the seal before it, so
// the seals form one chain: none can be dropped or reordered unnoticed.
//
// A proof hands one receipt to someone else with its Merkle path and the seal.
// Checking a seal or a proof needs no key and no network.
//
// The Merkle layout and the seal/proof idea follow memvo's src/memvo/pq/seal.py
// (MIT, Copyright (c) 2026 Memvo contributors); see THIRD_PARTY_NOTICES.md.
import { createHash } from "node:crypto";
import * as slh from "./slhdsa.mjs";

export const SEAL_FORMAT = "pqseal/1";
export const PROOF_FORMAT = "pqproof/1";
export const ALG = "SLH-DSA-SHAKE-128s";
export const CONTEXT = Buffer.from(SEAL_FORMAT);
const P = slh.PARAMS[ALG];

const sha256 = (...parts) => { const h = createHash("sha256"); for (const p of parts) h.update(p); return h.digest(); };

/** JSON with sorted keys and no spaces, so the same object always hashes the same. */
export function canonical(v) {
  const walk = (x) => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, walk(x[k])]));
    if (typeof x === "number" && !Number.isFinite(x)) throw new Error("non-finite number in signed data");
    return x;
  };
  return Buffer.from(JSON.stringify(walk(v)));
}

export const leafHash = (receipt) => sha256(Buffer.from([0]), canonical(receipt));
const node = (l, r) => sha256(Buffer.from([1]), l, r);
const split = (n) => { let k = 1; while (k * 2 < n) k *= 2; return k; };

export function merkleRoot(leaves) {
  if (!leaves.length) return sha256(Buffer.alloc(0));
  if (leaves.length === 1) return leaves[0];
  const k = split(leaves.length);
  return node(merkleRoot(leaves.slice(0, k)), merkleRoot(leaves.slice(k)));
}

export function merklePath(m, leaves) {
  if (leaves.length <= 1) return [];
  const k = split(leaves.length);
  if (m < k) return [...merklePath(m, leaves.slice(0, k)), merkleRoot(leaves.slice(k))];
  return [...merklePath(m - k, leaves.slice(k)), merkleRoot(leaves.slice(0, k))];
}

export function rootFromPath(m, n, leaf, path) {
  if (n < 1 || m < 0 || m >= n) return null;
  if (n === 1) return path.length ? null : leaf;
  if (!path.length) return null;
  const k = split(n), last = path.at(-1);
  if (m < k) { const l = rootFromPath(m, k, leaf, path.slice(0, -1)); return l && node(l, last); }
  const r = rootFromPath(m - k, n - k, leaf, path.slice(0, -1));
  return r && node(last, r);
}

/** The id a seal is referred to by: SHA-256 of its signed body. */
export const sealHash = (s) => sha256(canonical(s.signed)).toString("hex");

/** Seal a batch of receipts. `prev` is the previous seal (or null for the first). */
export function makeSeal({ receipts, prev, seq, sk, pk, keyId, signFn }) {
  const root = merkleRoot(receipts.map(leafHash));
  const signed = {
    seq,
    root: root.toString("hex"),
    receipts: receipts.length,
    first: receipts[0]?.id ?? null,
    last: receipts.at(-1)?.id ?? null,
    prev: prev ? sealHash(prev) : null,
    sealedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    key: keyId,
  };
  const sig = (signFn || ((m) => slh.sign(P, m, sk, CONTEXT)))(canonical(signed));
  return { format: SEAL_FORMAT, alg: ALG, signed, pk: Buffer.from(pk).toString("hex"), sig: Buffer.from(sig).toString("hex") };
}

export function checkSeal(s, expectPk = null) {
  const c = { ok: false, signature: false, kind: "seal", problems: [], notes: [], signed: s?.signed ?? {} };
  if (s?.format !== SEAL_FORMAT || s?.alg !== ALG) { c.problems.push("not a pqseal/1 seal, or an unknown algorithm"); return c; }
  let pk, sig;
  try { pk = Buffer.from(s.pk, "hex"); sig = Buffer.from(s.sig, "hex"); canonical(s.signed); }
  catch { c.problems.push("seal is malformed"); return c; }
  c.signature = slh.verify(P, canonical(s.signed), sig, pk, CONTEXT);
  if (!c.signature) c.problems.push("signature does not match: the seal was altered or signed with another key");
  if (expectPk && !pk.equals(Buffer.from(expectPk))) c.problems.push("seal was signed by a different key than the one given");
  else if (!expectPk) c.notes.push(`signer key ${s.signed?.key ?? "?"}: compare it with the published public key`);
  c.ok = !c.problems.length;
  return c;
}

/** Proof that receipts[index] is in `s`. `receipts` must be exactly the batch the seal covers. */
export function makeProof(receipts, index, s) {
  const leaves = receipts.map(leafHash);
  if (merkleRoot(leaves).toString("hex") !== s.signed.root) throw new Error("these receipts are not the batch this seal covers");
  return { format: PROOF_FORMAT, receipt: receipts[index], index, size: receipts.length, path: merklePath(index, leaves).map((h) => h.toString("hex")), seal: s };
}

export function checkProof(proof, expectPk = null) {
  const c = checkSeal(proof?.seal, expectPk);
  c.kind = "proof";
  let path;
  try { path = proof.path.map((h) => Buffer.from(h, "hex")); } catch { c.problems.push("proof is malformed"); c.ok = false; return c; }
  c.receipt = proof.receipt;
  const root = rootFromPath(+proof.index, +proof.size, leafHash(proof.receipt), path);
  if (!root || root.toString("hex") !== c.signed.root || +proof.size !== c.signed.receipts) c.problems.push("receipt is not part of the sealed batch");
  c.ok = !c.problems.length;
  return c;
}

export const checkFile = (doc, expectPk) => (doc?.format === PROOF_FORMAT ? checkProof(doc, expectPk) : checkSeal(doc, expectPk));
