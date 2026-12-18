# Development

Requires **Node.js 24.7 or newer**.

## Run the API and website

```bash
npm install
npm start                 # API and site on http://localhost:5950
```

Without a signing key, receipts are recorded but not sealed. To seal locally:

```bash
PQ_PASSPHRASE="a long passphrase of your own" npm run pq -- keys   # once
PQ_PASSPHRASE="a long passphrase of your own" npm start
```

There is no passphrase reset: lose it and the key and its backups stay locked.

## Settings

Environment variables (see [`.env.example`](../.env.example)):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `5950` | Port |
| `HOST` | all interfaces | Bind address |
| `CORS_ORIGIN` | `*` | Allowed frontend origins, comma separated |
| `RPC_URL` | Robinhood Chain mainnet | Chain RPC for `/api/chain` |
| `WEB_DIR` | `frontend` | Folder served at `/` |
| `SERVE_WEB` | `1` | `0` serves the API only |
| `PQ_PASSPHRASE` / `PQ_PASSPHRASE_FILE` | – | Unlocks the signing key |
| `PQ_DIR` | `data/pq` | Where the key, receipts and seals live |
| `PQ_SEAL_EVERY` | `600` | Seconds between seals |
| `PQ_RECEIPT_EVERY` | `60` | Minimum seconds between two receipts for one stock |

## Tests

```bash
npm run test:pq           # SLH-DSA against NIST ACVP vectors, OpenSSL cross-check, Merkle, seals, backups (a few minutes)
npm run test:contracts    # Solidity tests (run `npm install` in engine/ first)
```

## Ledger tools

| Command | What it does |
|---|---|
| `npm run pq -- verify <file> [--pub key.json]` | Check a seal or proof file. No key, no network |
| `npm run pq -- audit` | Check every seal in the ledger: signature, chain, Merkle roots |
| `npm run pq -- keys` | Make the signing key (needs `PQ_PASSPHRASE`) |
| `npm run pq -- backup <out.pqbox> [--to their.pub.json]` | Encrypted backup of receipts and seals |
| `npm run pq -- restore <in.pqbox> <dir>` | Decrypt a backup (needs `PQ_PASSPHRASE`) |

## Data

| Command | Rebuilds |
|---|---|
| `npm run sessions` | `data/sessions.json`, the NYSE calendar (check holidays first) |
| `npm run backtest` | `data/backtest.json` from fresh market data |

## Contracts (not deployed yet)

`/api/chain` reads `data/deploy-mainnet.json` if it exists, otherwise `data/deploy-local.json`, otherwise reports `{ "deployed": false }`.

Local chain for development, in three terminals:

```bash
npm run chain:local                          # local chain on :8546
SMARK_START_PRICE=372 npm run deploy:local   # mock TSLA/USDG, clock, oracle, $1M pool
npm run keeper:local                         # reports the anchor, settles rounds
```

Then `npm start`. The local chain forgets everything when stopped.

Robinhood Chain mainnet (real money; the contracts are not audited):

1. Use a fresh wallet only for deploying, with ETH for gas and a little TSLA and USDG for the keeper's report bonds.
2. Keep its private key in a file outside this folder. Never commit or share it.
3. `SMARK_MAINNET_KEY=/path/to/deployer.key npm run deploy:mainnet` writes `data/deploy-mainnet.json`, and the site switches to it.
4. `SMARK_KEY_FILE=/path/to/deployer.key npm run keeper:mainnet` keeps anchors arriving.

## Website

| File | What it holds |
|---|---|
| [`frontend/config.js`](../frontend/config.js) | Name, tagline, links, and `api` if the API lives on another domain |
| [`frontend/index.html`](../frontend/index.html) | Page text |
| [`frontend/style.css`](../frontend/style.css) | Colours for dark and light themes, at the top |
| [`frontend/illos.js`](../frontend/illos.js) | Illustrations drawn in code |

## Platform (Next.js)

[`platform/`](../platform) wraps the site in a Next.js app that adds the admin panel (token contract address), wallet sign-in and the free AI chat, and proxies the API paths to the engine. Setup, local run and deployment: [platform/README.md](../platform/README.md).
