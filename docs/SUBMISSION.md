# DoraHacks submission text (copy into the BUIDL form)

> Replace the bracketed items once the live snapshot, repo, video and X post exist.

**Name:** Unwrapped

**One-liner (short description):**
Every wrapped BTC says it's worth 1 BTC. Unwrapped shows which ones are: peg, custodian and exit capacity for every wrapped BTC on CoinMarketCap, as ACCEPT / CAUTION / AVOID for your size and chain. $17.96B of on-chain "bitcoin", 80.7% held by three custodians, and only 4 of 23 wrappers can absorb a $1M sale in a day.

**Track:** Markets and Trading Tools

**Links:**
- Repo: [https://github.com/<you>/unwrapped]
- Live demo (no key, no login): [https://<you>.github.io/unwrapped/]
- Demo video: [YouTube link]
- X post: [link]

---

## The problem

WBTC, cbBTC, BTCB, tBTC, LBTC, SolvBTC, FBTC: more than 20 tokens on CoinMarketCap say they are worth exactly 1 BTC. Each is an IOU from a different custodian, deployed on different chains, with very different markets behind it. A DeFi lender choosing collateral, a treasury choosing what to hold, or a holder who might need to sell $1M tomorrow has to answer three questions: **is it really 1 BTC, who am I trusting, and can I get out?** CoinMarketCap has the data for most of that, but nothing joins it up.

## What it does

- **Finds every wrapper automatically.** One `/v1/cryptocurrency/listings/latest` call asks for every asset priced near BTC (±25% by default, wide enough to catch a badly depegged wrapper; the committed snapshot used ±10% and found 30). A Dow Jones derivative is dropped, with the reason shown.
- **Peg now and over 90 days**, from daily closes matched to BTC's closes. When CMC's aggregate price and its DEX price disagree, it says whether the gap is real.
- **Who you're trusting:** custodian, custody model and concentration (HHI, effective number of custodians).
- **Exit capacity:** days to sell at 10% of daily volume, plus buyers actually in DEX pools on each chain. It also spots one-sided pools: tBTC/WBTC on Uniswap holds $4.4M of tBTC opposite $64k of WBTC.
- **A verdict for *your* size and chain** (ACCEPT / CAUTION / AVOID), with every reason listed.
- **Where CMC disagrees with itself:** symbol clashes, market cap without trading, off-peg prices on no volume, 0 holders reported for WBTC.
- **A receipt for every number:** endpoint, params, HTTP status, credits, SHA-256 and a curl line, with the raw response one click away.
- **Where the bitcoin is moving:** 90-day minting and redemption per wrapper, in BTC, derived from the same OHLCV responses (`market_cap ÷ close`) at no extra API cost.
- **Alerts:** `unwrapped watch` checks your thresholds and exits with code 2 on a breach, for cron or CI. It can post to Slack or Discord.
- A yellow **answer box** states the decision for your size and chain. Shareable links (`?size=5000000&chain=Base&token=cbBTC`), sortable columns and CSV export.
- Three ways to use it: dashboard, CLI and an **MCP server** for AI agents. Zero dependencies, Node 18+, 21 offline tests.

**What we found (live CMC data, 9 Dec 2026 15:41 UTC, 121 calls, 112 credits):**
- $17.96B of on-chain "bitcoin" across 23 tokens. BitGo, Coinbase and Binance hold 80.7% of it (HHI 2,342, about 4.3 equal-sized custodians).
- $2.38B sits in 10 tokens that trade under 0.1% of their value a day; 6 of them are priced 1%+ below BTC.
- Only 4 of 23 can absorb a $1M sale in a day: WBTC, cbBTC, BTCB and cirBTC.
- For $5M on Base, only cbBTC passes ($32.5M of buyers in Base pools).
- uniBTC closed 1%+ away from BTC on 44 of the last 90 days (worst −7.9%, 21 Nov), with $1 of volume in 24h.
- tBTC's Uniswap v3 pool: $4.51M of liquidity, only $55k of it WBTC.
- Over 90 days, cbBTC minted +7,420 BTC and Circle's cirBTC +3,871 BTC, while SolvBTC lost 584 BTC (−9.1%), FBTC 294 and eBTC 41%: +12,401 BTC into custodial wrappers, −770 BTC out of yield-bearing ones.
- CMC's circulating supply for LBTC, uniBTC, rBTC and ckBTC ($932M) didn't move on any of the last 90 days.
- 99% of LBTC's $8.8M of DEX buyers, and 100% of SolvBTC's $9.6M, are other BTC wrappers: selling there swaps one IOU for another.
- CMC's aggregate puts LBTC 1.86% below BTC; its own DEX price says 0.17%. CMC's DEX price for xSolvBTC is 21.9× BTC.

## CoinMarketCap API endpoints used

- `GET /v1/key/info`: plan and credits recorded with each snapshot
- `GET /v2/cryptocurrency/quotes/latest`: BTC reference
- `GET /v1/cryptocurrency/listings/latest` (`price_min`/`price_max`): discovery
- `GET /v2/cryptocurrency/info`: contract addresses per chain
- `GET /v2/cryptocurrency/ohlcv/historical`: 90-day daily closes (peg history) and, from `market_cap ÷ close`, daily supply (mint and redemption)
- `GET /v2/cryptocurrency/quotes/historical`: fallback history
- `GET /v1/dex/platform/list`: chain-name mapping
- `GET /v1/dex/token/pools`: pools and liquidity per side, per chain
- `GET /v1/dex/token/price`: DEX price vs aggregate
- `GET /v1/dex/token`: DEX token detail

## Evidence of a real API call: code and response

The request (`src/cmc.js`):

```js
res = await fetch(url, {
  method,
  headers: { 'X-CMC_PRO_API_KEY': this.key, Accept: 'application/json' },
  signal: AbortSignal.timeout(20000),
});
```

Discovery call (`src/collect.js`):

```js
const l = await cmc.get('/v1/cryptocurrency/listings/latest', {
  price_min: Math.floor(btcQ.price * 0.9), price_max: Math.ceil(btcQ.price * 1.1), limit: 5000, sort: 'market_cap' });
```

The response, trimmed to two of its 30 assets (values as returned, receipt `r002-v1-cryptocurrency-listings-latest`):

```json
{
  "status": { "timestamp": "2026-12-09T15:41:35.756Z", "error_code": 0, "elapsed": 16, "credit_count": 1, "total_count": 30 },
  "data": [
    { "id": 3717, "symbol": "WBTC", "slug": "wrapped-bitcoin", "num_market_pairs": 2743,
      "quote": { "USD": { "price": 50700.976496167525, "volume_24h": 232254968.91928372, "market_cap": 5971973005.052897 } } },
    { "id": 33312, "symbol": "SolvBTC", "slug": "solv-btc", "num_market_pairs": 53,
      "quote": { "USD": { "price": 48502.32340132465, "volume_24h": 46.1008358047726, "market_cap": 283503765.76877964 } } }
  ]
}
```

Against BTC at $50,679 that is WBTC +4.3 bps on $232M of volume, and SolvBTC -430 bps on **$46** of volume for a $284M token. The first is a market; the second is a number.

DEX pools (`/v1/dex/token/pools?platform=ethereum&address=0x1808…3a88`), one pool, trimmed (receipt `r059-v1-dex-token-pools`):

```json
{ "status": { "timestamp": "2026-12-09T15:42:18.775Z", "error_code": "0", "credit_count": 1 },
  "data": [{ "exn": "Uniswap v3 (Ethereum)", "liqUsd": "4507876.64",
    "t0": { "sym": "tBTC", "liqUsd": "4452544.05" }, "t1": { "sym": "WBTC", "liqUsd": "55332.59" } }] }
```

Every call behind the demo (121 calls, 112 credits, 9 Dec 2026 15:41 UTC) is committed raw in `data/receipts/`, and its metadata in `data/snapshot.json`.

## What the API made possible, and where it got in the way

**Made possible:** discovery of 30 BTC-priced assets in one 1-credit call, using `price_min`/`price_max`; contracts on every chain from `/v2/cryptocurrency/info`; liquidity per pool side from `/v1/dex/token/pools`, which reveals one-sided pools; CMC's DEX price next to its aggregate; and `credit_count` on every response for per-call receipts.

**Got in the way:**
- `/v5/cryptocurrency/ohlcv/historical` refuses the hackathon Startup key (1006), though the docs list it, so we use `/v2`.
- The `/v1/cryptocurrency/airdrops` data stops in 2022, but still reports campaigns as ONGOING.
- `symbol=BTC.b` is rejected as non-alphanumeric.
- Symbol collisions (two `XBTC`s; a NEAR token using `BTC`).
- `/v1/dex/token` reports 0 holders for 10 tokens, including WBTC.
- CMC's DEX price is broken for some wrappers (xSolvBTC 21.9× BTC, rBTC 13.3×).
- Chain names differ between core and DEX APIs.
- `/v2/cryptocurrency/market-pairs/latest` (CEX venues) is Growth-plan only, so exchange-level exit depth isn't possible on Startup.
- Circulating supply never changes for some wrappers (LBTC, uniBTC, rBTC, ckBTC: $932M).
- Daily `quotes/historical` points stamped 00:00 are the previous close, and joining naively fakes a 14.6% depeg.
- `/v1/dex/token-liquidity/query` returns "Parameter error" with the documented parameters.

Full list: `docs/API-FEEDBACK.md`.

## Built for this hackathon

Everything in this repo was written for Build with CMC Round 2 on 9 Dec 2026. No pre-existing code.
