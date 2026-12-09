# DoraHacks submission text (copy into the BUIDL form)

> Replace the bracketed items once the live snapshot, repo, video and X post exist.

**Name:** Unwrapped

**One-liner (short description):**
Every wrapped BTC says it's worth 1 BTC. Unwrapped shows which ones are: peg, custodian and exit capacity for every wrapped BTC on CoinMarketCap, as ACCEPT / CAUTION / AVOID for your size and chain. $17.99B of on-chain "bitcoin", 80.8% held by three custodians, and only 4 of 24 wrappers can absorb a $1M sale in a day.

**Track:** Markets and Trading Tools

**Links:**
- Repo: [https://github.com/<you>/unwrapped]
- Live demo (runs on a committed snapshot of 158 real CMC API responses; no sign-up needed): [https://<you>.github.io/unwrapped/]
- Demo video: https://youtu.be/qafShgwAwMc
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
- **Second discovery path:** CMC's *Wrapped Tokens* category finds wrappers that lost their peg, like renBTC at 14.5% of BTC.
- **Who is selling on DEX right now:** the last 24h of swaps as buys vs sells, and 7 days of liquidity added and removed, from `/v1/dex/tokens/transactions` and `/v1/dex/liquidity-change/list`.
- **Where the bitcoin is moving:** 90-day minting and redemption per wrapper, in BTC, derived from the same OHLCV responses (`market_cap ÷ close`) at no extra API cost.
- **Alerts:** `unwrapped watch` checks your thresholds and exits with code 2 on a breach, for cron or CI. It can post to Slack or Discord.
- A yellow **answer box** states the decision for your size and chain. Shareable links (`?size=5000000&chain=Base&token=cbBTC`), sortable columns and CSV export.
- Three ways to use it: dashboard, CLI and an **MCP server** for AI agents. Zero dependencies, Node 18+, 24 offline tests.

**What we found (live CMC data, 9 Dec 2026 16:40 UTC, 158 calls, 139 credits):**
- $17.99B of on-chain "bitcoin" across 24 tokens. BitGo, Coinbase and Binance hold 80.8% of it (HHI 2,349, about 4.3 equal-sized custodians).
- $1.79B sits in 10 tokens that trade under 0.1% of their value a day; 5 of them are priced 1%+ below BTC.
- Only 4 of 24 can absorb a $1M sale in a day: WBTC, cbBTC, BTCB and cirBTC.
- For $5M on Base, only cbBTC passes ($38.0M of buyers in Base pools).
- Over 90 days, cbBTC minted +7,420 BTC and Circle's cirBTC +3,871 BTC, while SolvBTC lost 584 BTC (−9.1%), FBTC 294 and eBTC 41%: +12,401 BTC into custodial wrappers, −770 BTC out of yield-bearing ones.
- renBTC, a dead wrapper, still trades at 14.5% of BTC with a $2.4M market cap. No price band finds it; CMC's Wrapped Tokens category does.
- uniBTC closed 1%+ away from BTC on 44 of the last 90 days (worst −7.9%, 21 Nov), with $0 of volume in 24h.
- tBTC's Uniswap v3 pool: $4.51M of liquidity, only $88k of it WBTC.
- 99% of LBTC's $9.1M of DEX buyers, and 100% of SolvBTC's $9.6M, are other BTC wrappers: selling there swaps one IOU for another.
- CMC disagrees with itself: its aggregate puts FBTC 0.35% below BTC while its DEX price says 6.6%; its DEX price for xSolvBTC is 21.9× BTC. CMC's circulating supply for LBTC, uniBTC, rBTC and ckBTC ($941M) didn't move on any of the last 90 days.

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
- `GET /v1/cryptocurrency/categories`, `/v1/cryptocurrency/category`: second discovery path (Wrapped Tokens)
- `GET /v1/dex/tokens/transactions`: 24h of swaps, buys vs sells
- `GET /v1/dex/liquidity-change/list`: 7 days of liquidity added and removed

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

The response, trimmed to two of its 32 assets (values as returned, receipt `r003-v1-cryptocurrency-listings-latest`):

```json
{
  "status": { "timestamp": "2026-12-09T16:40:31.400Z", "error_code": 0, "elapsed": 234, "credit_count": 1, "total_count": 32 },
  "data": [
    { "id": 3717, "symbol": "WBTC", "slug": "wrapped-bitcoin", "num_market_pairs": 2743,
      "quote": { "USD": { "price": 50692.82802319562, "volume_24h": 234296746.75674298, "market_cap": 5971013211.6922245 } } },
    { "id": 33312, "symbol": "SolvBTC", "slug": "solv-btc", "num_market_pairs": 53,
      "quote": { "USD": { "price": 48500.70792944375, "volume_24h": 0.28587581550676217, "market_cap": 283494323.07965446 } } }
  ]
}
```

Against BTC at $50,765 that is WBTC -14.3 bps on $234M of volume, and SolvBTC -446 bps on **$0.29** of volume for a $283M token. The first is a market; the second is a number.

DEX pools (`/v1/dex/token/pools?platform=ethereum&address=0x1808…3a88`), one pool, trimmed (receipt `r073-v1-dex-token-pools`):

```json
{ "status": { "timestamp": "2026-12-09T16:41:24.251Z", "error_code": "0", "credit_count": 1 },
  "data": [{ "exn": "Uniswap v3 (Ethereum)", "liqUsd": "4506175.15",
    "t0": { "sym": "tBTC", "liqUsd": "4418429.62" }, "t1": { "sym": "WBTC", "liqUsd": "87745.54" } }] }
```

Every call behind the demo (158 calls, 139 credits, 9 Dec 2026 16:40 UTC) is committed raw in `data/receipts/`, and its metadata in `data/snapshot.json`.

## What the API made possible, and where it got in the way

**Made possible:** discovery of 30 BTC-priced assets in one 1-credit call, using `price_min`/`price_max`; contracts on every chain from `/v2/cryptocurrency/info`; liquidity per pool side from `/v1/dex/token/pools`, which reveals one-sided pools; CMC's DEX price next to its aggregate; and `credit_count` on every response for per-call receipts.

**Got in the way:**
- `/v5/cryptocurrency/ohlcv/historical` refuses the hackathon Startup key (1006), though the docs list it, so we use `/v2`.
- The `/v1/cryptocurrency/airdrops` data stops in 2022, but still reports campaigns as ONGOING.
- `symbol=BTC.b` is rejected as non-alphanumeric.
- Symbol collisions (two `XBTC`s; a NEAR token using `BTC`).
- `/v1/dex/token` reports 0 holders for 11 tokens, including WBTC; `/v1/dex/holders/count` answers "Missing required parameter" with platform and address.
- CMC's DEX price is broken for some wrappers (xSolvBTC 21.9× BTC, rBTC 13.2×), and WrBTC has a $23.2M market cap but no price.
- Chain names differ between core and DEX APIs.
- `/v2/cryptocurrency/market-pairs/latest` (CEX venues) is Growth-plan only, so exchange-level exit depth isn't possible on Startup.
- Circulating supply never changes for some wrappers (LBTC, uniBTC, rBTC, ckBTC: $941M).
- Daily `quotes/historical` points stamped 00:00 are the previous close, and joining naively fakes a 14.6% depeg.
- `/v1/dex/token-liquidity/query` returns "Parameter error" with the documented parameters.

Full list: `docs/API-FEEDBACK.md`.

## Built for this hackathon

Everything in this repo was written for Build with CMC Round 2 on 9 Dec 2026. No pre-existing code.
