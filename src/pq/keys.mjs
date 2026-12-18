// The backend's signing identity: one SLH-DSA-SHAKE-128s key for seals and one
// ML-KEM-768 + X25519 key for encrypted backups.
//
//   data/pq/signer.pub.json  public, safe to publish (also served at /api/pq/key)
//   data/pq/signer.key       secret, encrypted under PQ_PASSPHRASE or the file PQ_PASSPHRASE_FILE (scrypt + AES-256-GCM)
//
// Set PQ_DIR to keep them elsewhere, e.g. outside the project folder.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as slh from "./slhdsa.mjs";
import * as box from "./box.mjs";
import { ALG, canonical } from "./seal.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const DIR = process.env.PQ_DIR || join(ROOT, "data", "pq");
export const PUB_FILE = join(DIR, "signer.pub.json");
export const KEY_FILE = join(DIR, "signer.key");

/** The passphrase from PQ_PASSPHRASE, or from the file PQ_PASSPHRASE_FILE names. */
export function passphrase() {
  if (process.env.PQ_PASSPHRASE) return process.env.PQ_PASSPHRASE;
  const f = process.env.PQ_PASSPHRASE_FILE;
  return f && existsSync(f) ? readFileSync(f, "utf8").trim() : null;
}

export const keyId = (body) => "pk_" + createHash("sha256").update(canonical(body)).digest("hex").slice(0, 16);

export function loadPublic(file = PUB_FILE) {
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Make a new key pair. Refuses to overwrite one. */
export function create(passphrase, N) {
  if (!passphrase || passphrase.length < 12) throw new Error("set PQ_PASSPHRASE to a passphrase of at least 12 characters");
  if (existsSync(KEY_FILE) || existsSync(PUB_FILE)) throw new Error(`a key already exists in ${DIR}; move it away first to make a new one`);
  const { sk, pk } = slh.keygen(slh.PARAMS[ALG]);
  const kem = box.available() ? box.newKemKeys() : null;
  const body = { sign: { alg: ALG, pk: pk.toString("hex") }, kem: kem?.pub ?? null };
  const pub = { format: "pqpub/1", id: keyId(body), ...body, created: new Date().toISOString() };
  mkdirSync(DIR, { recursive: true });
  box.saveSecret(KEY_FILE, { id: pub.id, sign: sk.toString("hex"), kem: kem?.sec ?? null }, passphrase, N);
  writeFileSync(PUB_FILE, JSON.stringify(pub, null, 1));
  return pub;
}

/** Unlock the secret key. Returns null when there is no key or no passphrase. */
export function unlock(passphrase) {
  const pub = loadPublic();
  if (!pub || !existsSync(KEY_FILE) || !passphrase) return null;
  const sec = box.loadSecret(KEY_FILE, passphrase);
  if (sec.id !== pub.id) throw new Error("signer.key and signer.pub.json are not the same key pair");
  return { pub, sk: Buffer.from(sec.sign, "hex"), pk: Buffer.from(pub.sign.pk, "hex"), kem: sec.kem };
}
