// Hybrid post-quantum encryption for backups of the receipt log, and
// passphrase protection for secret key files.
//
// A file gets a fresh AES-256-GCM key. That key comes from running both
// ML-KEM-768 (FIPS 203) and X25519 (RFC 7748) and hashing the two shared
// secrets together with SHA3-256, so a file stays closed unless both are broken.
// ML-KEM, X25519, AES-GCM and scrypt come from Node's own crypto (OpenSSL 3.5+).
//
// The hybrid construction follows memvo's src/memvo/pq/box.py (MIT, Copyright
// (c) 2026 Memvo contributors); see THIRD_PARTY_NOTICES.md.
import crypto from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const MAGIC = Buffer.from("pqbox/1\n");
export const KEM_ALG = "ML-KEM-768+X25519";
const LABEL = Buffer.from("pqbox/1 kem");

export function available() {
  try { crypto.generateKeyPairSync("ml-kem-768"); return typeof crypto.encapsulate === "function"; } catch { return false; }
}

const pem = (k, type) => k.export({ type, format: "pem" });

/** A fresh ML-KEM-768 + X25519 key pair, as PEM strings. */
export function newKemKeys() {
  const m = crypto.generateKeyPairSync("ml-kem-768"), x = crypto.generateKeyPairSync("x25519");
  return {
    pub: { alg: KEM_ALG, mlkem768: pem(m.publicKey, "spki"), x25519: pem(x.publicKey, "spki") },
    sec: { alg: KEM_ALG, mlkem768: pem(m.privateKey, "pkcs8"), x25519: pem(x.privateKey, "pkcs8") },
  };
}

const rawX = (k) => Buffer.from(k.export({ format: "jwk" }).x, "base64url");
function deriveKey(ssM, ssX, ct, eph, recipX) {
  return crypto.createHash("sha3-256").update(LABEL).update(ssM).update(ssX).update(ct).update(eph).update(recipX).digest();
}

/** Encrypt `data` to a public key from newKemKeys().pub. */
export function encrypt(data, pub) {
  const mPub = crypto.createPublicKey(pub.mlkem768), xPub = crypto.createPublicKey(pub.x25519);
  const { sharedKey: ssM, ciphertext: ct } = crypto.encapsulate(mPub);
  const e = crypto.generateKeyPairSync("x25519");
  const ssX = crypto.diffieHellman({ privateKey: e.privateKey, publicKey: xPub });
  const eph = rawX(e.publicKey);
  const key = deriveKey(ssM, ssX, ct, eph, rawX(xPub));
  const nonce = crypto.randomBytes(12);
  const header = Buffer.from(JSON.stringify({ kem: KEM_ALG, aead: "AES-256-GCM", ct: ct.toString("base64"), eph: eph.toString("base64"), nonce: nonce.toString("base64") }));
  const c = crypto.createCipheriv("aes-256-gcm", key, nonce);
  c.setAAD(header);
  const body = Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
  const len = Buffer.alloc(4); len.writeUInt32BE(header.length);
  return Buffer.concat([MAGIC, len, header, body]);
}

/** Decrypt a box with a secret key from newKemKeys().sec. Throws if anything was changed. */
export function decrypt(file, sec) {
  if (!file.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("not a pqbox/1 file");
  const hl = file.readUInt32BE(MAGIC.length), h0 = MAGIC.length + 4;
  const header = file.subarray(h0, h0 + hl), body = file.subarray(h0 + hl);
  const hd = JSON.parse(header);
  if (hd.kem !== KEM_ALG) throw new Error("unknown key exchange " + hd.kem);
  const mSec = crypto.createPrivateKey(sec.mlkem768), xSec = crypto.createPrivateKey(sec.x25519);
  const ct = Buffer.from(hd.ct, "base64"), eph = Buffer.from(hd.eph, "base64");
  const ssM = crypto.decapsulate(mSec, ct);
  const ephKey = crypto.createPublicKey({ key: { kty: "OKP", crv: "X25519", x: eph.toString("base64url") }, format: "jwk" });
  const ssX = crypto.diffieHellman({ privateKey: xSec, publicKey: ephKey });
  const key = deriveKey(ssM, ssX, ct, eph, rawX(crypto.createPublicKey(xSec)));
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(hd.nonce, "base64"));
  d.setAAD(header);
  d.setAuthTag(body.subarray(-16));
  return Buffer.concat([d.update(body.subarray(0, -16)), d.final()]);
}

// ---- secret key files: scrypt(passphrase) -> AES-256-GCM ------------------
// 2**17 * 8 * 128 bytes = 128 MiB of memory per unlock; tests lower N.
export const SCRYPT_N = 2 ** 17;

export function saveSecret(file, obj, passphrase, N = SCRYPT_N) {
  const salt = crypto.randomBytes(16), nonce = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const c = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ format: "pqsecret/1", kdf: { alg: "scrypt", N, r: 8, p: 1, salt: salt.toString("base64") }, aead: "AES-256-GCM", nonce: nonce.toString("base64"), ct: ct.toString("base64") }, null, 1), { mode: 0o600 });
}

export function loadSecret(file, passphrase) {
  const f = JSON.parse(readFileSync(file, "utf8"));
  if (f.format !== "pqsecret/1") throw new Error("not a pqsecret/1 file");
  const key = crypto.scryptSync(passphrase, Buffer.from(f.kdf.salt, "base64"), 32, { N: f.kdf.N, r: f.kdf.r, p: f.kdf.p, maxmem: 256 * 1024 * 1024 });
  const ct = Buffer.from(f.ct, "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(f.nonce, "base64"));
  d.setAuthTag(ct.subarray(-16));
  try { return JSON.parse(Buffer.concat([d.update(ct.subarray(0, -16)), d.final()])); }
  catch { throw new Error("wrong passphrase, or the key file was changed"); }
}
