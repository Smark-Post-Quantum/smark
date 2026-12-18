# Verify a receipt

This guide checks one SMARK price receipt on your own computer. It takes about five minutes, needs no account and no SMARK server: once the two files are downloaded, the check runs offline.

## What you need

- [Node.js](https://nodejs.org) 24.7 or newer (`node --version` to check)
- [Git](https://git-scm.com), or download this repository as a ZIP from GitHub

## 1. Get the tool

```bash
git clone https://github.com/Smark-Post-Quantum/smark.git
cd smark
```

No `npm install` is needed for verifying: the checker only uses Node's built-in modules.

## 2. Download a proof and the public key

On [smarkprotocol.xyz/#receipts](https://smarkprotocol.xyz/#receipts):

- pick a receipt that has been sealed and click **proof**: you get `r_….proof.json`
- click **Download the public key**: you get `key.json`

Or with the API:

```bash
curl -o proof.json https://smarkprotocol.xyz/api/pq/proof/<receipt id>
curl -o key.json   https://smarkprotocol.xyz/api/pq/key
```

A receipt that is not sealed yet returns `409`. Seals are made every 10 minutes, so wait for the next one.

## 3. Check that the key is the real one

Open `key.json` and compare its `id` and `sign.pk` with the values published in the [README](../README.md#check-it-yourself), outside the website:

| Key id | SLH-DSA-SHAKE-128s public key |
|---|---|
| `pk_8ad6f140946d9a0c` | `fe0f9f94427ea223606dfe324289bb2bc7207d2e036acacdab4a07bbb1eee308` |

This step matters: a proof is only as trustworthy as the key you check it against.

## 4. Run the check

```bash
npm run pq -- verify proof.json --pub key.json
```

A real receipt:

```
OK: proof, SLH-DSA-SHAKE-128s signature valid
  seal #66  2026-12-18T23:46:18Z  30 receipts  root 1b7d31af34245e87…  key pk_8ad6f140946d9a0c
  receipt r_d47a0857cf41b815  2026-12-18T23:45:41.000Z  TSLA  anchor 393.164865  (WEEKEND)
```

It says which seal covers the receipt, when it was sealed, the stock, the time and the price.

## 5. See a forged receipt fail

Open `proof.json`, change the `anchor` price by one cent, save, and run the same command:

```
FAILED: proof, SLH-DSA-SHAKE-128s signature valid
  …
  receipt r_d47a0857cf41b815  2026-12-18T23:45:41.000Z  TSLA  anchor 393.1749  (WEEKEND)
  problem: receipt is not part of the sealed batch
```

The seal's signature is still valid, but the edited receipt no longer belongs to it. The command exits with code `1`, so scripts can rely on it.

## Checking the whole ledger

If you run your own copy of the ledger (see [development.md](development.md)), one command checks every seal: its signature, that each seal points to the one before, and every Merkle root:

```bash
npm run pq -- audit
```

## What a passing check means

A passing check proves that SMARK recorded this price, at this time, computed from upstream responses with these SHA-256 fingerprints, and that nothing in it has changed since. It does **not** prove that the upstream market price was right. See [how-it-works.md](how-it-works.md#what-a-seal-proves).
