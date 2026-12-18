<p align="center">
  <a href="https://smarkprotocol.xyz"><img src="media/smark-x-banner-3000x1000.png" alt="SMARK: Every price, signed. Still checkable after quantum." width="100%"></a>
</p>

<h3 align="center">Post-quantum price receipts for tokenized stocks</h3>

<p align="center">
  <a href="https://smarkprotocol.xyz"><img alt="Live" src="https://img.shields.io/badge/live-smarkprotocol.xyz-7b96ff?style=flat-square"></a>
  <a href="https://x.com/smark_protocol"><img alt="X" src="https://img.shields.io/badge/X-@smark__protocol-0a0b0e?style=flat-square&logo=x"></a>
  <img alt="SLH-DSA FIPS 205" src="https://img.shields.io/badge/SLH--DSA-FIPS%20205-3ddc97?style=flat-square">
  <img alt="ML-KEM-768 FIPS 203" src="https://img.shields.io/badge/ML--KEM--768-FIPS%20203-3ddc97?style=flat-square">
  <img alt="Node 24+" src="https://img.shields.io/badge/node-%E2%89%A524.7-339933?style=flat-square&logo=node.js&logoColor=white">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js">
</p>

<p align="center">
  <a href="https://smarkprotocol.xyz">Website</a> ·
  <a href="https://smarkprotocol.xyz/#receipts">Live ledger</a> ·
  <a href="https://smarkprotocol.xyz/chat">Chat</a> ·
  <a href="https://x.com/smark_protocol">X</a>
</p>

---

When the exchange closes, the price of a stock lives on **perps**. SMARK computes that anchor, keeps each one as a **receipt** with the hash of the data it came from, and seals the receipts with **SLH-DSA**, a hash-based signature a quantum computer does not break.

**Don't trust a price. Check its receipt.**

<p align="center"><img src="media/readme/preview.gif" alt="SMARK site preview" width="80%"></p>

## ✦ Why

| | |
|---|---|
| 🌙 **Markets close, tokens don't** | Between Friday's close and Monday's open, tokenized stocks keep trading. SMARK anchors them to the Hyperliquid HIP-3 perps price, scaled by its basis to the last close. |
| 🧾 **Every price has a receipt** | One receipt per stock per minute: symbol, session, perps mid, basis, fee, and the SHA-256 of every upstream response used. Append only. |
| 🔐 **Signed for the long run** | A price record has to hold up for years. ECDSA and RSA fall to a large quantum computer; SLH-DSA rests on hashing alone, so a seal made today stays trustworthy. |
| ✅ **Checkable by anyone** | Verifying a receipt needs no secret key and no network. Change one digit of the price and the check fails. |

## ✦ From a price to a proof

```mermaid
flowchart LR
    A["Perps 24/7<br/>Hyperliquid HIP-3"] --> B["Receipt<br/>anchor + SHA-256 of sources"]
    B --> C["Merkle tree<br/>every 10 min"]
    C --> D["Seal<br/>SLH-DSA-SHAKE-128s"]
    D --> E["Previous seal<br/>hash chain"]
    D --> F["Proof<br/>verify offline"]
```

1. **The receipt.** Each anchor is written down with where it came from.
2. **The Merkle seal.** Receipts are hashed into a Merkle tree (RFC 9162). A proof for one receipt is its path to the root: it shows that row and nothing about the others.
3. **The signature.** The root is signed with SLH-DSA-SHAKE-128s (FIPS 205). Shor's algorithm has nothing to attack.
4. **The chain.** Every seal signs the one before it. No seal can be dropped, reordered or slipped in later. Ledger backups are encrypted with ML-KEM-768 + X25519.

<p align="center"><img src="media/readme/how.jpg" alt="How SMARK works" width="80%"></p>

## ✦ Verify a receipt yourself

Download a proof and the public key from the [Receipts section](https://smarkprotocol.xyz/#receipts), then:

```bash
git clone https://github.com/Smark-Post-Quantum/SmarkProject_.git
cd SmarkProject_
npm run pq -- verify proof.json --pub key.json
# OK: proof, SLH-DSA-SHAKE-128s signature valid
```

The key you download must match the signing key published here, outside the site:

| Key id | SLH-DSA-SHAKE-128s public key |
|---|---|
| `pk_8ad6f140946d9a0c` | `fe0f9f94427ea223606dfe324289bb2bc7207d2e036acacdab4a07bbb1eee308` |

| Command | What it does |
|---|---|
| `npm run pq -- verify <file> [--pub F]` | Check a seal or proof file. No key, no network. |
| `npm run pq -- audit` | Check every seal in the ledger: signature, chain, roots. |
| `npm run pq -- keys` | Make the signing key (needs `PQ_PASSPHRASE`). |
| `npm run pq -- backup <out>` | Encrypt receipts + seals (ML-KEM-768 + X25519). |
| `npm run pq -- restore <in> <dir>` | Decrypt a backup (needs `PQ_PASSPHRASE`). |

## ✦ Backtest

A $1M constant-product pool per stock, arbitraged every closed hour to the perps price and then to the real Monday open, across 27 real weekends:

<table>
  <tr>
    <td align="center"><h3>48.5%</h3>SPY weekend LP loss cut</td>
    <td align="center"><h3>3.5×</h3>closer to Monday's open (TSLA)</td>
    <td align="center"><h3>0.94%</h3>average weekend fee (TSLA)</td>
  </tr>
</table>

Spot from Yahoo Finance, perps from Hyperliquid. Method in [`engine/backtest.mjs`](engine/backtest.mjs), results in [`data/backtest.json`](data/backtest.json). A backtest, not a promise.

## ✦ What's inside

```
src/            API engine: live anchors, receipts, post-quantum seals (src/pq)
frontend/       the smarkprotocol.xyz landing page
platform/       Next.js 16 app: site, admin, free AI chat trial, deploy scripts
engine/         Solidity contracts (MarketClock, SmarkOracle, SmarkPool; not deployed yet), backtest, keeper
test/           post-quantum tests and fixtures
media/          banner, film and their sources
```

### On-chain: planned

`engine/contracts` holds the oracle (report-and-challenge window) and the pool that prices the weekend gap into its fee, with tests. They are **not deployed yet**: no SMARK contract is live on any chain, and the site says so. Addresses will be listed here once they are.

## ✦ Run it

Requires Node ≥ 24.7.

```bash
npm install
npm start                      # API + site on http://localhost:5950
npm run test:pq                # post-quantum tests
npm run test:contracts         # Solidity tests
npm run backtest               # real data -> data/backtest.json
```

Platform (Next.js):

```bash
cd platform
cp .env.example .env.local     # set SESSION_SECRET, NVIDIA_API_KEY
npm install
npm run admin-password         # set the /admin password
npm run dev
```

## ✦ FAQ

<details><summary><b>Why post-quantum, and why now?</b></summary>
A price record is useful for years: for disputes, audits and settlement. A signature made today with ECDSA or RSA could be forged once a large quantum computer exists, so an old record could be rewritten. SLH-DSA has no such weakness.
</details>

<details><summary><b>Why SLH-DSA and not ML-DSA?</b></summary>
SLH-DSA rests on the hash function alone, the most conservative assumption there is. It is slower and its signatures are larger, which does not matter here: one signature covers a whole batch of receipts.
</details>

<details><summary><b>What does a seal prove, exactly?</b></summary>
That this backend recorded this price, at this time, from upstream responses with these hashes, and has not changed it since. It does not prove the upstream price itself was right.
</details>

<details><summary><b>Is it audited?</b></summary>
No. The SLH-DSA code passes NIST's ACVP vectors and agrees with OpenSSL, and the contracts have tests, but neither has had an outside audit.
</details>

---

<p align="center">
  <img src="frontend/logo.svg" width="40" alt=""><br>
  <b>SMARK</b> · Prices with receipts. Signatures that outlast quantum.<br>
  <sub>Not audited. Nothing here is investment advice.</sub>
</p>
