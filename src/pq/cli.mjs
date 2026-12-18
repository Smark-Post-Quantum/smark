// npm run pq -- <command>
//
//   keys                         make the signing key (needs PQ_PASSPHRASE)
//   verify <file> [--pub F]      check a seal or proof file; no key, no network
//   audit                        check every seal in the ledger: signature, chain, roots
//   backup <out> [--to F]        encrypt receipts + seals (ML-KEM-768 + X25519) to our key, or another pqpub/1 file
//   restore <in> <dir>           decrypt a backup into <dir> (needs PQ_PASSPHRASE)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import * as seal from "./seal.mjs";
import * as keys from "./keys.mjs";
import * as box from "./box.mjs";

const [cmd, ...args] = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const die = (m) => { console.error(m); process.exit(1); };
const json = (f) => JSON.parse(readFileSync(f, "utf8"));

if (cmd === "keys") {
  const pub = keys.create(keys.passphrase());
  console.log(`made key ${pub.id}\n  public  ${keys.PUB_FILE}\n  secret  ${keys.KEY_FILE} (encrypted under PQ_PASSPHRASE; there is no reset)`);
} else if (cmd === "verify") {
  const pubFile = opt("--pub");
  const file = args[0] || die("usage: npm run pq -- verify <seal-or-proof.json> [--pub signer.pub.json]");
  const expect = pubFile ? Buffer.from(json(pubFile).sign.pk, "hex") : null;
  const c = seal.checkFile(json(file), expect);
  console.log(`${c.ok ? "OK" : "FAILED"}: ${c.kind}, ${seal.ALG} signature ${c.signature ? "valid" : "INVALID"}`);
  console.log(`  seal #${c.signed.seq}  ${c.signed.sealedAt}  ${c.signed.receipts} receipts  root ${String(c.signed.root).slice(0, 16)}…  key ${c.signed.key}`);
  if (c.receipt) console.log(`  receipt ${c.receipt.id}  ${new Date(c.receipt.t * 1000).toISOString()}  ${c.receipt.sym}  anchor ${c.receipt.anchor}  (${c.receipt.session})`);
  for (const p of c.problems) console.log("  problem: " + p);
  for (const n of c.notes) console.log("  note: " + n);
  process.exit(c.ok ? 0 : 1);
} else if (cmd === "audit") {
  const { createLedger } = await import("./ledger.mjs");
  const L = createLedger({ log: () => {} });
  const pub = L.publicKey();
  const problems = L.verifyAll();
  const st = L.status();
  for (let i = 0; i < st.seals; i++) {
    const c = seal.checkSeal(L.seal(i), pub ? Buffer.from(pub.sign.pk, "hex") : null);
    if (!c.ok) problems.push(`seal ${i}: ${c.problems.join(", ")}`);
  }
  console.log(`${problems.length ? "FAILED" : "OK"}: ${st.receipts} receipts, ${st.seals} seals, ${st.pending} not sealed yet, key ${st.key}`);
  for (const p of problems) console.log("  problem: " + p);
  process.exit(problems.length ? 1 : 0);
} else if (cmd === "backup") {
  const to = opt("--to");
  const out = args[0] || die("usage: npm run pq -- backup <out.pqbox> [--to someone.pub.json]");
  const pub = to ? json(to) : keys.loadPublic();
  if (!pub?.kem) die("no ML-KEM public key: run npm run pq -- keys first, or pass --to");
  const f = { receipts: join(keys.DIR, "receipts.jsonl"), seals: join(keys.DIR, "seals.jsonl") };
  const payload = Buffer.from(JSON.stringify({ format: "pqbackup/1", made: new Date().toISOString(), receipts: existsSync(f.receipts) ? readFileSync(f.receipts, "utf8") : "", seals: existsSync(f.seals) ? readFileSync(f.seals, "utf8") : "" }));
  writeFileSync(out, box.encrypt(payload, pub.kem));
  console.log(`wrote ${out} (${payload.length} bytes before encryption), for key ${pub.id}`);
} else if (cmd === "restore") {
  const [inp, dir] = args;
  if (!inp || !dir) die("usage: npm run pq -- restore <in.pqbox> <dir>");
  const k = keys.unlock(keys.passphrase()) || die("set PQ_PASSPHRASE to unlock the key");
  const b = JSON.parse(box.decrypt(readFileSync(inp), k.kem));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "receipts.jsonl"), b.receipts);
  writeFileSync(join(dir, "seals.jsonl"), b.seals);
  console.log(`restored the backup made ${b.made} into ${dir}`);
} else {
  die(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(0, 8).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
}
