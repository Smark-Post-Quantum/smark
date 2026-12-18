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
</p>

<p align="center">
  <a href="https://smarkprotocol.xyz">Website</a> ·
  <a href="https://smarkprotocol.xyz/#receipts">Live ledger</a> ·
  <a href="docs/verify.md">Verify a receipt</a> ·
  <a href="docs/how-it-works.md">How it works</a> ·
  <a href="https://x.com/smark_protocol">X</a>
</p>

---

## SMARK in 30 seconds

Tokenized stocks trade 24/7, but the stock exchange does not. On a weekend there is no official price, so every app has to pick one, and nobody can check later which price was used or where it came from.

SMARK answers "where did this price come from?":

1. **It computes a fair weekend price** for each stock from the Hyperliquid perps market, adjusted to the last official close.
2. **It writes a receipt for every price**, once a minute per stock, with a fingerprint (SHA-256) of the raw data it was computed from.
3. **It signs the receipts with SLH-DSA**, a signature standardised by NIST (FIPS 205) that stays secure even against a future quantum computer.
4. **Anyone can check a receipt offline**, with one command and no account. Change a single digit and the check fails.

> **Don't trust a price. Check its receipt.**

<p align="center"><img src="media/readme/preview.gif" alt="SMARK site preview" width="80%"></p>

## What is live today

| | Status | Where to see it |
|---|---|---|
| Live weekend price (anchor) for TSLA, NVDA and SPY | ✅ Live | [smarkprotocol.xyz](https://smarkprotocol.xyz) · [`/api/live`](https://smarkprotocol.xyz/api/live) |
| Signed receipt ledger: one receipt per stock per minute, sealed every 10 minutes | ✅ Live | [Receipts](https://smarkprotocol.xyz/#receipts) · [`/api/pq`](https://smarkprotocol.xyz/api/pq) |
| Offline verification tool | ✅ In this repo | [docs/verify.md](docs/verify.md) |
| Backtest on 27 real weekends | ✅ Published with its data | [docs/backtest.md](docs/backtest.md) |
| Free AI chat | ✅ Live | [smarkprotocol.xyz/chat](https://smarkprotocol.xyz/chat) |
| On-chain oracle and pool | 🛠 **Planned, not deployed** | Code and tests in [`engine/`](engine/) |
| External security audit | ❌ Not done yet | [SECURITY.md](SECURITY.md) |

## Check it yourself

You need [Node.js 24.7 or newer](https://nodejs.org).

```bash
git clone https://github.com/Smark-Post-Quantum/smark.git
cd smark
# download a proof and the public key from https://smarkprotocol.xyz/#receipts, then:
npm run pq -- verify proof.json --pub key.json
# OK: proof, SLH-DSA-SHAKE-128s signature valid
```

The key you download must match the signing key published here, outside the website:

| Key id | SLH-DSA-SHAKE-128s public key |
|---|---|
| `pk_8ad6f140946d9a0c` | `fe0f9f94427ea223606dfe324289bb2bc7207d2e036acacdab4a07bbb1eee308` |

Step by step, including how to watch a tampered receipt fail: **[docs/verify.md](docs/verify.md)**.

## How it works

```mermaid
flowchart LR
    A["Perps market 24/7<br/>Hyperliquid"] --> B["Receipt<br/>price + SHA-256 of sources"]
    B --> C["Merkle tree<br/>every 10 min"]
    C --> D["Seal<br/>SLH-DSA signature"]
    D --> E["Linked to the previous seal"]
    D --> F["Proof<br/>checked offline"]
```

Every seal also signs the seal before it, so no seal can be removed, reordered or added later without breaking the chain. The algorithms, and what a seal does and does not prove: **[docs/how-it-works.md](docs/how-it-works.md)**.

## Results so far

A simulated $1M liquidity pool per stock, over 27 real weekends (June to December 2026):

<table>
  <tr>
    <td align="center"><h3>48.5%</h3>less weekend LP loss (SPY)</td>
    <td align="center"><h3>3.5×</h3>closer to Monday's open than Friday's close (TSLA)</td>
    <td align="center"><h3>0.94%</h3>average weekend fee (TSLA)</td>
  </tr>
</table>

Real prices from Yahoo Finance and Hyperliquid. A backtest, not a promise: method, every number and the limits are in **[docs/backtest.md](docs/backtest.md)**.

## Documentation

| Document | For |
|---|---|
| [How it works](docs/how-it-works.md) | Everyone: receipts, seals, why post-quantum, FAQ |
| [Verify a receipt](docs/verify.md) | Anyone who wants to check a price |
| [Backtest](docs/backtest.md) | Method and results |
| [API reference](docs/api.md) | Integrators: every endpoint, with examples |
| [Development](docs/development.md) | Running, testing and deploying SMARK |
| [Security](SECURITY.md) | Audit status and how to report a problem |

## Repository map

```
src/         API engine: live prices, receipts and post-quantum seals (src/pq)
frontend/    the smarkprotocol.xyz website
platform/    Next.js app around the site: admin panel, free AI chat, deploy scripts
engine/      Solidity contracts (planned, not deployed), backtest, keeper
data/        published data: backtest results and the NYSE calendar
test/        post-quantum tests with NIST vectors
docs/        documentation
media/       logo, banner and README images
```

---

<p align="center">
  <img src="frontend/logo.svg" width="40" alt=""><br>
  <b>SMARK</b> · Prices with receipts. Signatures that outlast quantum.<br>
  <sub>Not audited. Nothing here is investment advice.</sub>
</p>
