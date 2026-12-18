# Backtest

The question: if a liquidity pool for a tokenized stock priced its weekend fee from the SMARK anchor, how much would its liquidity providers (LPs) lose to arbitrage compared with a normal flat fee?

## Data

All real, fetched by [`engine/backtest.mjs`](../engine/backtest.mjs):

| | Source |
|---|---|
| Stock price | Yahoo Finance, 1-hour candles, regular session |
| Anchor | Hyperliquid HIP-3 perps (`xyz:TSLA`, `xyz:NVDA`, `xyz:SP500`), 1-hour candles, basis-adjusted at the Friday close |
| Period | 27 weekends, 18 June to 14 December 2026 |

## Model

- **Pool:** constant product (like Uniswap v2), $1,000,000 at the Friday close, half stock, half dollars.
- **Arbitrage:** every closed hour, a trader who watches the perps market trades the pool to the perps price if it pays after the fee. At the Monday open a last trade moves the pool to the real opening price.
- **Flat pool:** 0.30% fee on every trade, the usual AMM default.
- **Anchored pool:** 0.30% base fee, plus a volatility band (recent hourly volatility of the perps market) while the market is closed, plus 75% of the gap between the pool price and the anchor for trades that move the pool toward the anchor. Capped at 50%. The anchor is deliberately taken **one hour late**, to model a report followed by a challenge window.
- **LP loss:** what the LPs would have had by simply holding at the Monday open, minus what the pool holds.

## Results

| Stock | LP loss, flat fee | LP loss, anchored fee | Less loss | Friday close vs Monday open | Anchor vs Monday open | Avg. weekend fee |
|---|---:|---:|---:|---:|---:|---:|
| TSLA | $2,102.76 | $1,101.23 | **47.6%** | 1.79% off | 0.51% off | 0.94% |
| NVDA | $12,178.19 | $8,206.46 | **32.6%** | 2.44% off | 0.61% off | 1.08% |
| SPY | $224.70 | $115.74 | **48.5%** | 0.59% off | 0.11% off | 0.62% |

Totals over 27 weekends per $1M pool. "Off" is the average distance from the real Monday open: for TSLA the anchor was about **3.5× closer** than Friday's close.

Every weekend, with its hourly path, is in [`data/backtest.json`](../data/backtest.json) and on [smarkprotocol.xyz/#backtest](https://smarkprotocol.xyz/#backtest).

## Limits

- It is a simulation of one pool design, not the result of a live pool.
- Arbitrage is modelled once an hour; real traders act faster.
- The Monday open is the first 1-hour candle's open from Yahoo, which can differ slightly from the official opening print (for TSLA on 14 December: 361.00 in the data versus 357.10 as Yahoo's daily open).
- Higher weekend fees also mean less weekend trading volume; the model does not estimate that.

## Run it again

```bash
npm run backtest      # fetches fresh data and rewrites data/backtest.json
```
