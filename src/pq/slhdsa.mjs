// SLH-DSA (FIPS 205), a stateless hash-based signature, in plain JavaScript.
//
// Its security rests on the hash function alone (SHAKE256 here), so a signature
// holds up against a quantum computer and needs no outside library to check.
//
// Ported from memvo's src/memvo/pq/slhdsa.py (MIT, Copyright (c) 2026 Memvo
// contributors, https://github.com/memvo/memvo); see THIRD_PARTY_NOTICES.md.
// Tested against the same NIST ACVP vectors, and cross-checked against
// OpenSSL's own SLH-DSA in test/pq.test.mjs.
//
// Only the "pure" interface is exposed (no pre-hash). The internal functions are
// exported so the ACVP vectors can exercise them. Signing is not constant-time:
// it is meant for a key that lives on the signer's own machine.
import { createHash, createHmac, randomBytes } from "node:crypto";

const WOTS_HASH = 0, WOTS_PK = 1, TREE = 2, FORS_TREE = 3, FORS_ROOTS = 4, WOTS_PRF = 5, FORS_PRF = 6;

function params(name, n, h, d, hp, a, k, m) {
  const len = 2 * n + 3;
  return Object.freeze({ name, n, h, d, hp, a, k, m, len, sha2: name.includes("-SHA2-"), sigBytes: (1 + k * (1 + a) + h + d * len) * n, pkBytes: 2 * n, skBytes: 4 * n });
}

export const PARAMS = Object.freeze(Object.fromEntries([
  params("SLH-DSA-SHAKE-128s", 16, 63, 7, 9, 12, 14, 30),
  params("SLH-DSA-SHAKE-128f", 16, 66, 22, 3, 6, 33, 34),
  params("SLH-DSA-SHAKE-192s", 24, 63, 7, 9, 14, 17, 39),
  params("SLH-DSA-SHAKE-192f", 24, 66, 22, 3, 8, 33, 42),
  params("SLH-DSA-SHAKE-256s", 32, 64, 8, 8, 14, 22, 47),
  params("SLH-DSA-SHAKE-256f", 32, 68, 17, 4, 9, 35, 49),
  params("SLH-DSA-SHA2-128s", 16, 63, 7, 9, 12, 14, 30),
].map((p) => [p.name, p])));

const cat = (...a) => Buffer.concat(a);
const shake = (data, n) => createHash("shake256", { outputLength: n }).update(data).digest();
const sha256 = (data) => createHash("sha256").update(data).digest();
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };

function mgf1(seed, n) {
  const out = [];
  for (let i = 0; i < Math.ceil(n / 32); i++) out.push(sha256(cat(seed, u32(i))));
  return cat(...out).subarray(0, n);
}
function prfMsg(p, skPrf, optRand, m) {
  if (p.sha2) return createHmac("sha256", skPrf).update(cat(optRand, m)).digest().subarray(0, p.n);
  return shake(cat(skPrf, optRand, m), p.n);
}
function hMsg(p, r, pkSeed, pkRoot, m) {
  if (p.sha2) return mgf1(cat(r, pkSeed, sha256(cat(r, pkSeed, pkRoot, m))), p.m);
  return shake(cat(r, pkSeed, pkRoot, m), p.m);
}

// The 32-byte address: layer(4) tree(12) type(4) then three 4-byte words.
class Adrs {
  constructor(b) { this.b = b ? Buffer.from(b) : Buffer.alloc(32); }
  copy() { return new Adrs(this.b); }
  layer(v) { this.b.writeUInt32BE(v, 0); }
  tree(v) { // v is a BigInt: the tree index can exceed 2^53
    let x = BigInt(v);
    for (let i = 15; i >= 4; i--) { this.b[i] = Number(x & 0xffn); x >>= 8n; }
  }
  typeClear(t) { this.b.writeUInt32BE(t, 16); this.b.fill(0, 20, 32); }
  keypair(v) { this.b.writeUInt32BE(v, 20); }
  getKeypair() { return this.b.readUInt32BE(20); }
  chain(v) { this.b.writeUInt32BE(v, 24); }
  treeHeight(v) { this.b.writeUInt32BE(v, 24); }
  hash(v) { this.b.writeUInt32BE(v, 28); }
  treeIndex(v) { this.b.writeUInt32BE(v, 28); }
  getTreeIndex() { return this.b.readUInt32BE(28); }
}

function base2b(x, b, outLen) {
  const out = []; let i = 0, bits = 0, total = 0n;
  const mask = (1n << BigInt(b)) - 1n;
  for (let o = 0; o < outLen; o++) {
    while (bits < b) { total = (total << 8n) | BigInt(x[i++]); bits += 8; }
    bits -= b;
    out.push(Number((total >> BigInt(bits)) & mask));
    total &= (1n << BigInt(bits)) - 1n;
  }
  return out;
}
const toInt = (buf) => buf.reduce((a, v) => (a << 8n) | BigInt(v), 0n);

// Per-key hashing context, so PK.seed and SK.seed are not passed everywhere.
class Ctx {
  constructor(p, pkSeed, skSeed = null) {
    this.p = p; this.pkSeed = pkSeed; this.skSeed = skSeed;
    // SHA2 pads PK.seed to one 64-byte block, so that block is hashed once
    this.block = p.sha2 ? createHash("sha256").update(cat(pkSeed, Buffer.alloc(64 - p.n))) : null;
  }
  // what goes before the data: PK.seed and the address, or the 22-byte ADRSc for SHA2
  prefix(b) {
    if (this.block) return cat(b.subarray(3, 4), b.subarray(8, 16), b.subarray(19, 20), b.subarray(20));
    return cat(this.pkSeed, b);
  }
  hashN(data) {
    if (!this.block) return shake(data, this.p.n);
    return this.block.copy().update(data).digest().subarray(0, this.p.n);
  }
  f(adrs, m) { return this.hashN(cat(this.prefix(adrs.b), m)); }
  h(adrs, m) { return this.f(adrs, m); }
  t(adrs, m) { return this.f(adrs, m); }
  prf(adrs) { return this.f(adrs, this.skSeed); }

  // WOTS+
  chainHash(x, i, s, adrs) {
    const pre = this.prefix(adrs.b.subarray(0, 28));
    for (let j = i; j < i + s; j++) x = this.hashN(cat(pre, u32(j), x));
    return x;
  }
  wotsMsg(m) {
    const msg = base2b(m, 4, 2 * this.p.n);
    const csum = msg.reduce((a, v) => a + 15 - v, 0) << 4;
    return msg.concat(base2b(Buffer.from([(csum >> 8) & 0xff, csum & 0xff]), 4, 3));
  }
  wotsSk(adrs, i) {
    const sk = adrs.copy(); sk.typeClear(WOTS_PRF); sk.keypair(adrs.getKeypair()); sk.chain(i);
    return this.prf(sk);
  }
  wotsPk(adrs, tops) {
    const pk = adrs.copy(); pk.typeClear(WOTS_PK); pk.keypair(adrs.getKeypair());
    return this.t(pk, cat(...tops));
  }
  wotsPkgen(adrs) {
    const tops = [];
    for (let i = 0; i < this.p.len; i++) { const sk = this.wotsSk(adrs, i); adrs.chain(i); tops.push(this.chainHash(sk, 0, 15, adrs)); }
    return this.wotsPk(adrs, tops);
  }
  wotsSign(m, adrs) {
    return cat(...this.wotsMsg(m).map((v, i) => { const sk = this.wotsSk(adrs, i); adrs.chain(i); return this.chainHash(sk, 0, v, adrs); }));
  }
  wotsPkFromSig(sig, m, adrs) {
    const n = this.p.n;
    const tops = this.wotsMsg(m).map((v, i) => { adrs.chain(i); return this.chainHash(sig.subarray(i * n, (i + 1) * n), v, 15 - v, adrs); });
    return this.wotsPk(adrs, tops);
  }

  // XMSS: every node of one tree, bottom level first
  xmssLevels(adrs) {
    const leaves = [];
    for (let i = 0; i < 1 << this.p.hp; i++) { adrs.typeClear(WOTS_HASH); adrs.keypair(i); leaves.push(this.wotsPkgen(adrs)); }
    const levels = [leaves];
    adrs.typeClear(TREE);
    for (let z = 1; z <= this.p.hp; z++) {
      const prev = levels.at(-1), cur = [];
      adrs.treeHeight(z);
      for (let i = 0; i < prev.length / 2; i++) { adrs.treeIndex(i); cur.push(this.h(adrs, cat(prev[2 * i], prev[2 * i + 1]))); }
      levels.push(cur);
    }
    return levels;
  }
  xmssRoot(adrs) { return this.xmssLevels(adrs).at(-1)[0]; }
  xmssSign(m, idx, adrs) {
    const levels = this.xmssLevels(adrs);
    const auth = cat(...Array.from({ length: this.p.hp }, (_, j) => levels[j][(idx >> j) ^ 1]));
    adrs.typeClear(WOTS_HASH); adrs.keypair(idx);
    return [cat(this.wotsSign(m, adrs), auth), levels.at(-1)[0]];
  }
  xmssPkFromSig(idx, sig, m, adrs) {
    const { n, len, hp } = this.p, wl = len * n;
    adrs.typeClear(WOTS_HASH); adrs.keypair(idx);
    let node = this.wotsPkFromSig(sig.subarray(0, wl), m, adrs);
    adrs.typeClear(TREE); adrs.treeIndex(idx);
    for (let k = 0; k < hp; k++) {
      const auth = sig.subarray(wl + k * n, wl + (k + 1) * n);
      adrs.treeHeight(k + 1);
      if (((idx >> k) & 1) === 0) { adrs.treeIndex(Math.floor(adrs.getTreeIndex() / 2)); node = this.h(adrs, cat(node, auth)); }
      else { adrs.treeIndex(Math.floor((adrs.getTreeIndex() - 1) / 2)); node = this.h(adrs, cat(auth, node)); }
    }
    return node;
  }

  // Hypertree
  htSign(m, idxTree, idxLeaf) {
    const p = this.p, mask = (1n << BigInt(p.hp)) - 1n;
    const adrs = new Adrs(); adrs.tree(idxTree);
    let [sig, root] = this.xmssSign(m, idxLeaf, adrs);
    const out = [sig];
    for (let j = 1; j < p.d; j++) {
      idxLeaf = Number(idxTree & mask); idxTree >>= BigInt(p.hp);
      adrs.layer(j); adrs.tree(idxTree);
      [sig, root] = this.xmssSign(root, idxLeaf, adrs);
      out.push(sig);
    }
    return cat(...out);
  }
  htVerify(m, sig, idxTree, idxLeaf, pkRoot) {
    const p = this.p, step = (p.len + p.hp) * p.n, mask = (1n << BigInt(p.hp)) - 1n;
    const adrs = new Adrs(); adrs.tree(idxTree);
    let node = this.xmssPkFromSig(idxLeaf, sig.subarray(0, step), m, adrs);
    for (let j = 1; j < p.d; j++) {
      idxLeaf = Number(idxTree & mask); idxTree >>= BigInt(p.hp);
      adrs.layer(j); adrs.tree(idxTree);
      node = this.xmssPkFromSig(idxLeaf, sig.subarray(j * step, (j + 1) * step), node, adrs);
    }
    return node.equals(pkRoot);
  }

  // FORS
  forsSk(adrs, idx) {
    const sk = adrs.copy(); sk.typeClear(FORS_PRF); sk.keypair(adrs.getKeypair()); sk.treeIndex(idx);
    return this.prf(sk);
  }
  forsSign(md, adrs) {
    const p = this.p, out = [];
    base2b(md, p.a, p.k).forEach((leaf, i) => {
      const base = i << p.a;
      const sks = Array.from({ length: 1 << p.a }, (_, j) => this.forsSk(adrs, base + j));
      adrs.treeHeight(0);
      let level = sks.map((sk, j) => { adrs.treeIndex(base + j); return this.f(adrs, sk); });
      const auth = [];
      for (let z = 1; z <= p.a; z++) {
        auth.push(level[(leaf >> (z - 1)) ^ 1]);
        adrs.treeHeight(z);
        const off = i << (p.a - z), nxt = [];
        for (let j = 0; j < level.length / 2; j++) { adrs.treeIndex(off + j); nxt.push(this.h(adrs, cat(level[2 * j], level[2 * j + 1]))); }
        level = nxt;
      }
      out.push(sks[leaf], ...auth);
    });
    return cat(...out);
  }
  forsPkFromSig(sig, md, adrs) {
    const p = this.p, n = p.n, roots = [];
    base2b(md, p.a, p.k).forEach((leaf, i) => {
      const part = sig.subarray(i * (p.a + 1) * n, (i + 1) * (p.a + 1) * n);
      adrs.treeHeight(0); adrs.treeIndex((i << p.a) + leaf);
      let node = this.f(adrs, part.subarray(0, n));
      for (let j = 0; j < p.a; j++) {
        const auth = part.subarray((j + 1) * n, (j + 2) * n);
        adrs.treeHeight(j + 1);
        if (((leaf >> j) & 1) === 0) { adrs.treeIndex(Math.floor(adrs.getTreeIndex() / 2)); node = this.h(adrs, cat(node, auth)); }
        else { adrs.treeIndex(Math.floor((adrs.getTreeIndex() - 1) / 2)); node = this.h(adrs, cat(auth, node)); }
      }
      roots.push(node);
    });
    const pk = adrs.copy(); pk.typeClear(FORS_ROOTS); pk.keypair(adrs.getKeypair());
    return this.t(pk, cat(...roots));
  }
}

function splitDigest(p, digest) {
  const mdLen = Math.ceil((p.k * p.a) / 8), treeLen = Math.ceil((p.h - p.hp) / 8), leafLen = Math.ceil(p.hp / 8);
  const md = digest.subarray(0, mdLen);
  const idxTree = toInt(digest.subarray(mdLen, mdLen + treeLen)) % (1n << BigInt(p.h - p.hp));
  const idxLeaf = Number(toInt(digest.subarray(mdLen + treeLen, mdLen + treeLen + leafLen)) % (1n << BigInt(p.hp)));
  return [md, idxTree, idxLeaf];
}

/** Returns { sk, pk } as FIPS 205 byte strings. */
export function keygenInternal(p, skSeed, skPrf, pkSeed) {
  const adrs = new Adrs(); adrs.layer(p.d - 1);
  const root = new Ctx(p, pkSeed, skSeed).xmssRoot(adrs);
  return { sk: cat(skSeed, skPrf, pkSeed, root), pk: cat(pkSeed, root) };
}

export function signInternal(p, m, sk, addrnd = null) {
  const n = p.n;
  if (sk.length !== 4 * n) throw new Error("wrong secret key length");
  const [skSeed, skPrf, pkSeed, pkRoot] = [0, 1, 2, 3].map((i) => sk.subarray(i * n, (i + 1) * n));
  const ctx = new Ctx(p, pkSeed, skSeed);
  const r = prfMsg(p, skPrf, addrnd ?? pkSeed, m);
  const [md, idxTree, idxLeaf] = splitDigest(p, hMsg(p, r, pkSeed, pkRoot, m));
  const adrs = new Adrs(); adrs.tree(idxTree); adrs.typeClear(FORS_TREE); adrs.keypair(idxLeaf);
  const sigFors = ctx.forsSign(md, adrs);
  const pkFors = ctx.forsPkFromSig(sigFors, md, adrs);
  return cat(r, sigFors, ctx.htSign(pkFors, idxTree, idxLeaf));
}

export function verifyInternal(p, m, sig, pk) {
  const n = p.n;
  if (sig.length !== p.sigBytes || pk.length !== p.pkBytes) return false;
  const pkSeed = pk.subarray(0, n), pkRoot = pk.subarray(n);
  const ctx = new Ctx(p, pkSeed);
  const r = sig.subarray(0, n), forsLen = p.k * (1 + p.a) * n;
  const sigFors = sig.subarray(n, n + forsLen), sigHt = sig.subarray(n + forsLen);
  const [md, idxTree, idxLeaf] = splitDigest(p, hMsg(p, r, pkSeed, pkRoot, m));
  const adrs = new Adrs(); adrs.tree(idxTree); adrs.typeClear(FORS_TREE); adrs.keypair(idxLeaf);
  const pkFors = ctx.forsPkFromSig(sigFors, md, adrs);
  return ctx.htVerify(pkFors, sigHt, idxTree, idxLeaf, pkRoot);
}

function wrap(m, context) {
  if (context.length > 255) throw new Error("context is longer than 255 bytes");
  return cat(Buffer.from([0, context.length]), context, m);
}

export function keygen(p) { return keygenInternal(p, randomBytes(p.n), randomBytes(p.n), randomBytes(p.n)); }

export function sign(p, m, sk, context = Buffer.alloc(0), deterministic = false) {
  return signInternal(p, wrap(Buffer.from(m), Buffer.from(context)), Buffer.from(sk), deterministic ? null : randomBytes(p.n));
}

export function verify(p, m, sig, pk, context = Buffer.alloc(0)) {
  if (context.length > 255) return false;
  return verifyInternal(p, wrap(Buffer.from(m), Buffer.from(context)), Buffer.from(sig), Buffer.from(pk));
}
