# SMARK backend (API)

```
npm install
npm start            # http://localhost:5950/api
```

Settings (environment variables, see `.env.example`):

| Var | Default | Meaning |
|---|---|---|
| `PORT` | 5950 | Port |
| `HOST` | all | Bind address |
| `CORS_ORIGIN` | `*` | Frontend origin(s) allowed, comma separated, e.g. `https://myfrontend.com` |
| `RPC_URL` | Robinhood Chain mainnet RPC | Chain RPC for `/api/chain` |
| `WEB_DIR` | `frontend` | Folder served at `/` |
| `SERVE_WEB` | `1` | `0` = API only |
| `PQ_PASSPHRASE` / `PQ_PASSPHRASE_FILE` | – | Unlocks the post-quantum signing key. Without it receipts are recorded but not sealed |
| `PQ_DIR` | `data/pq` | Where the key, receipts and seals live |
| `PQ_SEAL_EVERY` | 600 | Seconds between seals |
| `PQ_RECEIPT_EVERY` | 60 | Minimum seconds between two receipts for one stock |

## Endpoints (all `GET`, JSON)

| Path | What it returns | Refresh |
|---|---|---|
| `/api/health` | `{ ok, uptimeSec, chainCachedAt }` | – |
| `/api/live` | NYSE clock (`OPEN` / `OVERNIGHT` / `WEEKEND`) and per market: perps `mid`, `basis`, `anchor`, `lastClose`, `gapPct`, `sigmaPct`, `bandBps`, `feeBps`, hourly `path` | cached 15 s |
| `/api/chain` | Deployed contracts, pool reserves/price, buy and sell fee, oracle anchor and last 8 rounds, pool activity (swaps, liquidity) | cached 60 s, background refresh every 20 s |
| `/api/backtest` | `data/backtest.json`: 27 weekends per stock, flat vs anchored LP loss | static file |
| `/api/markets` | Tracked markets (TSLA, NVDA, SPY) with perp and token address | static |
| `/api/sessions` | NYSE session calendar (open/close timestamps) | static file |
| `/api/pq` | Receipt ledger status: algorithms, key id, receipt and seal counts, latest seal | live |
| `/api/pq/key` | Public key (`pqpub/1`): SLH-DSA key and ML-KEM-768 + X25519 key | static |
| `/api/pq/seals?limit=` | Latest seals, newest first | live |
| `/api/pq/seals/:seq` | One full seal with its signature | live |
| `/api/pq/receipts?sym=&limit=` | Latest receipts, each with the seal that covers it (`null` = not sealed yet) | live |
| `/api/pq/proof/:receiptId` | Proof (`pqproof/1`) for one receipt: receipt, Merkle path, seal. 409 while not sealed yet | live |

Example from a frontend:

```js
const live = await fetch("http://localhost:5950/api/live").then(r => r.json());
live.clock.state;          // "OVERNIGHT"
live.markets[0].anchor;    // 365.31
```

If Hyperliquid, Yahoo or the RPC fails, the last good value is returned with `stale: true` instead of an error.

## Post-quantum receipts (`src/pq/`)

Every anchor the backend computes becomes a **receipt**: symbol, time, session,
perps `mid`, `basis`, `anchor`, `lastClose`, `sigmaPct`, `feeBps`, and the
SHA-256 of the exact Hyperliquid and Yahoo responses it was computed from.
Receipts are appended to `data/pq/receipts.jsonl`.

Every `PQ_SEAL_EVERY` seconds the new receipts are **sealed**: a Merkle tree
over the batch (RFC 9162 layout), its root signed with **SLH-DSA-SHAKE-128s**
(FIPS 205). Each seal also signs the hash of the seal before it, so the seals
form one chain and none can be dropped or reordered unnoticed. Seals go to
`data/pq/seals.jsonl`. Signing runs in a worker thread (about 5 s), so the API
keeps answering.

| Job | Algorithm | Where |
|---|---|---|
| Sign a seal | SLH-DSA-SHAKE-128s (FIPS 205), our own JS implementation | `src/pq/slhdsa.mjs` |
| Link receipts to a seal | SHA-256 Merkle tree, RFC 9162 layout | `src/pq/seal.mjs` |
| Encrypt a backup | ML-KEM-768 + X25519, then AES-256-GCM | `src/pq/box.mjs` (Node's OpenSSL) |
| Protect the secret key | scrypt, then AES-256-GCM | `src/pq/box.mjs` |

```
npm run pq -- keys                                 # once; needs PQ_PASSPHRASE (12+ characters)
npm run pq -- verify proof.json --pub key.json     # check a seal or proof: no key, no network
npm run pq -- audit                                # every seal: signature, chain, Merkle roots
npm run pq -- backup out.pqbox [--to their.pub.json]
npm run pq -- restore out.pqbox some-folder        # needs PQ_PASSPHRASE
npm run test:pq                                    # NIST ACVP vectors, OpenSSL cross-check, seals, box
```

Running with sealing on:

```powershell
$env:PQ_PASSPHRASE_FILE="C:\keys\pq-passphrase.txt"; npm start
```

Notes:

- `data/pq/DEV-PASSPHRASE.txt` and the key next to it are a **local development key**. For a
  public deployment make a new key (`PQ_DIR` outside the project, passphrase kept elsewhere)
  and publish its key id somewhere other than this site (GitHub, X) so people can compare.
- There is no passphrase reset. Lose it and the key, and existing backups, stay locked.
- A seal proves the backend recorded this price at this time from responses with these hashes.
  It does not prove the upstream price itself was right.
- The SLH-DSA code passes NIST's ACVP vectors and agrees with OpenSSL both ways, but it has
  not had an outside audit. Signing is not constant-time.
- The design and the ACVP fixture come from [memvo](https://github.com/memvo/memvo) (MIT);
  see `THIRD_PARTY_NOTICES.md`.

## Keeping data fresh

- `npm run sessions`: rebuild `data/sessions.json` (NYSE calendar; check holidays first).
- `npm run backtest`: rebuild `data/backtest.json` from real data.

## Contracts (not deployed yet)

SMARK has no contracts on mainnet yet: until it does, `/api/chain` returns `{deployed:false}` and the site says so.
`/api/chain` reads `data/deploy-mainnet.json` if it exists, otherwise `data/deploy-local.json`.

**Local chain (free, for development), three terminals:**

```
npm run chain:local                                  # local chain on :8546
$env:SMARK_START_PRICE=372; npm run deploy:local    # mock TSLA/USDG, clock, oracle, $1M pool
npm run keeper:local                                 # reports the perps anchor, settles rounds
```

Then `npm start`. The local chain forgets everything when stopped: deploy again after each restart.

**Robinhood Chain mainnet (real money):**

1. Use a fresh wallet just for deploying. It needs ETH on Robinhood Chain for gas, and a little TSLA + USDG for the keeper's report bundles (0.01 TSLA and about 4 USDG).
2. Put its private key in a file outside this folder, e.g. `C:\keys\deployer.key`, and never commit or share it.
3. Run:
   ```
   $env:SMARK_MAINNET_KEY="C:\keys\deployer.key"; npm run deploy:mainnet
   ```
   This writes `data/deploy-mainnet.json` with your addresses, and the site switches to them.
4. Keep the keeper running so anchors keep arriving:
   ```
   $env:SMARK_KEY_FILE="C:\keys\deployer.key"; npm run keeper:mainnet
   ```

The contracts are not audited. Start with small amounts.


## Frontend (`frontend/`)

`npm start` also serves the site at http://localhost:5950/ (set `SERVE_WEB=0` for API only).

| File | What to change |
|---|---|
| `frontend/config.js` | Product name, tagline, links (X, GitHub, buy), and `api` if the API lives on another domain |
| `frontend/logo.svg` | Placeholder logo: replace with your own (also used as the favicon) |
| `frontend/index.html` | Page copy |
| `frontend/style.css` | Colours for dark and light themes are at the top |
| `frontend/illos.js` | Isometric illustrations, drawn in code; labels with `id` update live |

If the frontend is hosted elsewhere, set `api` in `config.js` and `CORS_ORIGIN` on the server.
