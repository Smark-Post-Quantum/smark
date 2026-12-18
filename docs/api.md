# API reference

Base URL: **`https://smarkprotocol.xyz/api`**. Every endpoint is a public `GET` that returns JSON. No key, no sign-up.

```js
const live = await fetch("https://smarkprotocol.xyz/api/live").then((r) => r.json());
live.clock.state;         // "OPEN" | "OVERNIGHT" | "WEEKEND"
live.markets[0].anchor;   // e.g. 393.15
```

If Hyperliquid, Yahoo or the chain RPC does not answer, the last good value is returned with `stale: true` instead of an error.

## Prices

| Endpoint | Returns | Updates |
|---|---|---|
| [`/api/live`](https://smarkprotocol.xyz/api/live) | Market clock, and per stock: perps `mid`, `basis`, `anchor`, `lastClose`, `gapPct`, `sigmaPct`, `bandBps`, `feeBps`, hourly `path` | every 15 s |
| [`/api/markets`](https://smarkprotocol.xyz/api/markets) | The tracked stocks (TSLA, NVDA, SPY) with their perps market and token address | static |
| [`/api/sessions`](https://smarkprotocol.xyz/api/sessions) | NYSE sessions (open and close times) | static |
| [`/api/backtest`](https://smarkprotocol.xyz/api/backtest) | Backtest results, see [backtest.md](backtest.md) | static |
| [`/api/health`](https://smarkprotocol.xyz/api/health) | `{ ok, uptimeSec, … }` | live |

## Receipts and seals

| Endpoint | Returns |
|---|---|
| [`/api/pq`](https://smarkprotocol.xyz/api/pq) | Ledger status: algorithms, key id, number of receipts and seals, latest seal |
| [`/api/pq/key`](https://smarkprotocol.xyz/api/pq/key) | Public key (`pqpub/1`): SLH-DSA key and ML-KEM-768 + X25519 key |
| `/api/pq/receipts?sym=TSLA&limit=20` | Latest receipts, newest first. `seal` is the number of the seal that covers each one, or `null` if not sealed yet |
| `/api/pq/seals?limit=10` | Latest seals, newest first |
| `/api/pq/seals/:seq` | One full seal with its signature |
| `/api/pq/proof/:receiptId` | Proof (`pqproof/1`) for one receipt: the receipt, its Merkle path and the seal. **409** while it is not sealed yet |

A receipt looks like this:

```json
{
  "id": "r_0381414f78a7ce1a",
  "t": 1797637781,
  "sym": "TSLA",
  "session": "WEEKEND",
  "mid": 392.865,
  "basis": 1.000738,
  "anchor": 393.154857,
  "lastClose": 393.329987,
  "sigmaPct": 0.813189,
  "feeBps": 114.658283,
  "src": { "mids": "14de0d…", "close": "ce5bdd…", "candles": "0910f6…" },
  "seal": null
}
```

`t` is a Unix time in seconds. `src` holds the SHA-256 of each upstream response the price was computed from. To check a proof, see [verify.md](verify.md).

## On-chain

| Endpoint | Returns |
|---|---|
| [`/api/chain`](https://smarkprotocol.xyz/api/chain) | `{ "deployed": false }` today: no SMARK contract is live yet. Once they are: contract addresses, pool reserves and price, fees, oracle anchor and recent rounds |

## Self-hosting

The same API runs locally with `npm start` on `http://localhost:5950/api`. Settings are in [development.md](development.md#settings).
