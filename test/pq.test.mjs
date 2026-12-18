// Post-quantum layer tests: node --test test/
//  - SLH-DSA against NIST ACVP vectors (fixture from memvo, MIT; see THIRD_PARTY_NOTICES.md)
//  - our SLH-DSA cross-checked against OpenSSL's, both ways
//  - Merkle tree, seals, proofs, tamper detection
//  - the ML-KEM-768 + X25519 box
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import * as slh from "../src/pq/slhdsa.mjs";
import * as seal from "../src/pq/seal.mjs";
import * as box from "../src/pq/box.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const V = JSON.parse(readFileSync(join(HERE, "fixtures", "slhdsa_acvp.json"), "utf8"));
const H = (s) => Buffer.from(s, "hex");

test("SLH-DSA keyGen matches ACVP", () => {
  for (const t of V.keyGen) {
    const { sk, pk } = slh.keygenInternal(slh.PARAMS[t.set], H(t.skSeed), H(t.skPrf), H(t.pkSeed));
    assert.equal(sk.toString("hex"), t.sk.toLowerCase(), t.set);
    assert.equal(pk.toString("hex"), t.pk.toLowerCase(), t.set);
  }
});

test("SLH-DSA sigVer matches ACVP", () => {
  for (const t of V.sigVer) {
    const p = slh.PARAMS[t.set];
    const got = t.interface === "internal"
      ? slh.verifyInternal(p, H(t.message), H(t.signature), H(t.pk))
      : slh.verify(p, H(t.message), H(t.signature), H(t.pk), H(t.context));
    assert.equal(got, t.testPassed, `${t.set} ${t.interface} #${t.tcId} ${t.reason || ""}`);
  }
});

test("SLH-DSA sigGen matches ACVP", () => {
  for (const t of V.sigGen) {
    const p = slh.PARAMS[t.set];
    let m = H(t.message);
    if (t.interface === "external") { const c = H(t.context); m = Buffer.concat([Buffer.from([0, c.length]), c, m]); }
    const sig = slh.signInternal(p, m, H(t.sk), t.deterministic ? null : H(t.additionalRandomness));
    assert.equal(sig.toString("hex"), t.signature.toLowerCase(), `${t.set} #${t.tcId}`);
  }
});

test("SLH-DSA agrees with OpenSSL both ways", { skip: !hasNative() && "this Node has no native SLH-DSA" }, () => {
  const p = slh.PARAMS["SLH-DSA-SHAKE-128s"], msg = Buffer.from("anchor 373.64");
  // ours signs, OpenSSL verifies
  const { sk, pk } = slh.keygen(p);
  const sig = slh.sign(p, msg, sk);
  const pub = crypto.createPublicKey({ key: { kty: "AKP", alg: p.name, pub: pk.toString("base64url") }, format: "jwk" });
  assert.ok(crypto.verify(null, msg, pub, sig));
  // OpenSSL signs, ours verifies
  const kp = crypto.generateKeyPairSync("slh-dsa-shake-128s");
  const raw = Buffer.from(kp.publicKey.export({ format: "jwk" }).pub, "base64url");
  const sig2 = crypto.sign(null, msg, kp.privateKey);
  assert.ok(slh.verify(p, msg, sig2, raw));
  assert.ok(!slh.verify(p, Buffer.from("anchor 373.65"), sig2, raw));
});

test("SLH-DSA round trip and limits", () => {
  const p = slh.PARAMS["SLH-DSA-SHAKE-128f"];
  const { sk, pk } = slh.keygen(p);
  const sig = slh.sign(p, "hello", sk, Buffer.from("ctx"));
  assert.equal(sig.length, 17088);
  assert.ok(slh.verify(p, "hello", sig, pk, Buffer.from("ctx")));
  assert.ok(!slh.verify(p, "hello", sig, pk, Buffer.from("other")));
  assert.ok(!slh.verify(p, "hello", sig, pk, Buffer.alloc(256)));
  assert.throws(() => slh.sign(p, "a", sk, Buffer.alloc(256)));
  assert.equal(slh.PARAMS["SLH-DSA-SHAKE-128s"].sigBytes, 7856);
});

test("Merkle paths prove every leaf, for every tree size", () => {
  for (let n = 1; n <= 17; n++) {
    const leaves = Array.from({ length: n }, (_, i) => seal.leafHash({ i }));
    const root = seal.merkleRoot(leaves);
    for (let i = 0; i < n; i++) {
      const path = seal.merklePath(i, leaves);
      assert.ok(seal.rootFromPath(i, n, leaves[i], path).equals(root), `n=${n} i=${i}`);
      assert.equal(seal.rootFromPath(i, n, seal.leafHash({ i: -1 }), path)?.equals(root) ?? false, false);
    }
  }
});

test("seal, proof and tamper detection", () => {
  const p = slh.PARAMS[seal.ALG];
  const { sk, pk } = slh.keygen(p);
  const receipts = [1, 2, 3, 4, 5].map((i) => ({ id: "r_" + i, t: 1797550000 + i, sym: "TSLA", anchor: 370 + i }));
  const s = seal.makeSeal({ receipts, prev: null, seq: 0, sk, pk, keyId: "k" });
  assert.ok(seal.checkSeal(s, pk).ok);
  const proof = seal.makeProof(receipts, 2, s);
  assert.ok(seal.checkProof(proof, pk).ok);
  // a changed price is caught
  const bad = structuredClone(proof); bad.receipt.anchor = 999;
  assert.equal(seal.checkProof(bad, pk).ok, false);
  // a changed seal is caught
  const bad2 = structuredClone(s); bad2.signed.receipts = 6;
  assert.equal(seal.checkSeal(bad2, pk).ok, false);
  // another key is caught
  assert.equal(seal.checkSeal(s, slh.keygen(p).pk).ok, false);
  // seals chain
  const s2 = seal.makeSeal({ receipts: receipts.slice(0, 1), prev: s, seq: 1, sk, pk, keyId: "k" });
  assert.equal(s2.signed.prev, seal.sealHash(s));
});

test("ML-KEM-768 + X25519 box round trip", { skip: !box.available() && "this Node has no ML-KEM" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "pq-"));
  const k = box.newKemKeys();
  const data = Buffer.from("receipts.jsonl contents");
  const sealed = box.encrypt(data, k.pub);
  assert.ok(sealed.subarray(0, box.MAGIC.length).equals(box.MAGIC));
  assert.ok(box.decrypt(sealed, k.sec).equals(data));
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => box.decrypt(sealed, k.sec));
  // secret key file under a passphrase
  const file = join(dir, "kem.key");
  box.saveSecret(file, { a: 1 }, "pass phrase", 2 ** 10);
  assert.deepEqual(box.loadSecret(file, "pass phrase"), { a: 1 });
  assert.throws(() => box.loadSecret(file, "wrong"));
});

function hasNative() { try { crypto.generateKeyPairSync("slh-dsa-shake-128s"); return true; } catch { return false; } }
