# How SMARK works

## The problem

A tokenized stock (a token that tracks TSLA, for example) can be traded at any hour. The stock exchange is open about 6.5 hours a day, five days a week. The rest of the time, about 80% of the week, there is no official price.

Apps still need a price at those hours. Today each one picks its own, usually the last close, and nobody can check later which number was used or where it came from.

## The weekend price (anchor)

Hyperliquid runs perpetual futures ("perps") on US stocks that trade around the clock. SMARK uses them as the price signal when the exchange is shut:

```
anchor = perps mid price × (last official close ÷ perps price at that close)
```

The second part, the **basis**, removes the usual small gap between the perps market and the stock, so the anchor starts exactly at the last close and then follows the perps market.

SMARK tracks **TSLA**, **NVDA** and **SPY** (S&P 500). The market calendar (open, overnight, weekend) comes from the NYSE session list in [`data/sessions.json`](../data/sessions.json).

## Receipts

Every minute, for each stock, SMARK writes a **receipt**:

| Field | Meaning |
|---|---|
| `sym`, `t`, `session` | stock, time, and whether the market is open, overnight or in a weekend |
| `mid`, `basis`, `anchor`, `lastClose` | the perps price, the basis, the resulting anchor, the last official close |
| `sigmaPct`, `feeBps` | recent volatility and the fee a pool would charge |
| `src` | SHA-256 of the exact Hyperliquid and Yahoo responses used (`mids`, `close`, `candles`) |

Receipts are only ever appended. If a source is stale or down, no receipt is written for that minute rather than a guessed one.

## Seals

Every 10 minutes the new receipts are **sealed**:

1. **Merkle tree.** The receipts are hashed into a Merkle tree (the RFC 9162 layout, as used by Certificate Transparency). The root is one fingerprint for the whole batch. A proof for one receipt is its path to the root: it shows that receipt and reveals nothing about the others.
2. **Signature.** The root is signed with **SLH-DSA-SHAKE-128s** (NIST FIPS 205).
3. **Chain.** Each seal also signs the hash of the seal before it. Dropping, reordering or back-dating a seal breaks the chain, and `npm run pq -- audit` finds it.

Ledger backups are encrypted with **ML-KEM-768 + X25519** (post-quantum plus classic key exchange), so a backup also stays private against a future quantum computer.

| Job | Algorithm | Code |
|---|---|---|
| Sign a seal | SLH-DSA-SHAKE-128s (FIPS 205) | [`src/pq/slhdsa.mjs`](../src/pq/slhdsa.mjs) |
| Link receipts to a seal | SHA-256 Merkle tree, RFC 9162 | [`src/pq/seal.mjs`](../src/pq/seal.mjs) |
| Encrypt a backup | ML-KEM-768 + X25519, then AES-256-GCM | [`src/pq/box.mjs`](../src/pq/box.mjs) |
| Protect the signing key | scrypt, then AES-256-GCM | [`src/pq/box.mjs`](../src/pq/box.mjs) |

## What a seal proves

A valid proof shows that **SMARK recorded this price, at this time, from upstream responses with these fingerprints, and has not changed it since.**

It does **not** show that the upstream market price was right. If Hyperliquid's price was wrong, the receipt faithfully records a wrong price. What SMARK removes is the doubt about *which* price was used and *where* it came from.

## Planned: on-chain oracle and pool

[`engine/contracts`](../engine/contracts) holds the next step, with tests:

- **SmarkOracle**: anyone posts the anchor with a bond; during a challenge window anyone can correct a wrong report by posting a bigger bond.
- **SmarkPool**: a liquidity pool that charges a higher fee to trades that exploit the gap between a stale pool price and the anchor while the market is closed, and passes that fee to liquidity providers.
- **MarketClock**: the NYSE calendar on-chain.

**These contracts are not deployed on any chain yet.** The website shows "Not deployed yet" until they are, and their addresses will be published in the README.

## FAQ

**Why post-quantum, and why now?**
A price record is useful for years: for disputes, audits and settlement. A signature made today with ECDSA or RSA could be forged once a large quantum computer exists, so an old record could be rewritten. SLH-DSA has no such weakness.

**Why SLH-DSA and not ML-DSA?**
SLH-DSA relies only on the security of a hash function, the most conservative assumption available. It is slower and its signatures are larger, which does not matter here: one signature covers a whole batch of receipts.

**Can SMARK change an old price?**
Not without it being visible. Changing a receipt changes the Merkle root, which no longer matches the signed seal; re-signing a seal breaks the chain to every later seal; and anyone who saved an older proof still holds the original.

**What if the signing key leaks?**
Someone could sign new, fake seals, but could not quietly fit them into the existing chain that people have already downloaded. The key id is published outside the website so a key change is noticed.

**Is it audited?**
No. See [SECURITY.md](../SECURITY.md).
