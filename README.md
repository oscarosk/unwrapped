# Unwrapped: which bitcoin is actually bitcoin?

[![ci](https://github.com/oscarosk/unwrapped/actions/workflows/ci.yml/badge.svg)](https://github.com/oscarosk/unwrapped/actions/workflows/ci.yml)

- **🌐 Live demo (no sign-up, no key):** https://oscarosk.github.io/unwrapped/
- **▶ Demo video (3 min):** https://youtu.be/qafShgwAwMc
- **⚡ Jump straight to an answer:** [$5M of collateral on Base → only cbBTC passes](https://oscarosk.github.io/unwrapped/?size=5000000&chain=Base&token=cbBTC)

![Unwrapped dashboard](docs/screenshot.png)

> **$17.99B of on-chain "bitcoin" sits in 24 tokens on CoinMarketCap. BitGo, Coinbase and Binance hold 80.8% of it. $1.79B sits in 10 tokens that trade under 0.1% of their value a day, 5 of them priced 1%+ below BTC. Only 4 of the 24 can absorb a $1M sale in a day. Over 90 days, custodial wrappers grew by 12,401 BTC while yield-bearing ones lost 770 BTC to redemptions.**
> *(Live CoinMarketCap data, 9 Dec 2026 16:40 UTC: 158 calls, 139 credits, every response committed in `data/receipts/`.)*

WBTC, cbBTC, BTCB, tBTC, LBTC, SolvBTC, FBTC… every one of them says it is worth 1 BTC. Each is an IOU from a different custodian, on different chains, with very different markets behind it. CoinMarketCap lists them all, but it doesn't tell you which one to hold, which one to accept as collateral, or whether you could actually sell it.

**Unwrapped answers three questions for every wrapped BTC on CoinMarketCap, for *your* position size and *your* chain:**

1. **Is it really 1 BTC?** Peg now, and every day for 90 days. When CMC's aggregate price and its own DEX price disagree, Unwrapped says whether the gap is in the market or only in the aggregate.
2. **Who am I trusting?** Custodian and custody model (custodial, threshold signers, federated, yield-bearing, bridged, synthetic), and how concentrated "on-chain bitcoin" is.
3. **Can I get out?** Days to sell at 10% of daily volume, plus the buyers actually sitting in DEX pools on each chain. Pools made of mostly your token mean the sellers already drained the buyers.
4. **Is money leaving?** 90-day minting and redemption per wrapper, in BTC. A wrapper whose supply is shrinking is one its holders are redeeming.

Each token gets **ACCEPT / CAUTION / AVOID**, with every reason spelled out. The board sorts, exports to CSV, and every view has a shareable link. Every number links to the **CoinMarketCap response it came from**: endpoint, parameters, status, credits, SHA-256 and a curl line to reproduce it.

Built for **Build with CMC: API Hackathon, Round 2**, track **Markets and Trading Tools**. #BuildwithCMC

---

## What it found (9 Dec 2026, 16:40 UTC)

- **The bitcoin is moving to big custodians.** Over 90 days, cbBTC minted **+7,420 BTC** and Circle's new cirBTC **+3,871 BTC** (from 155 to 4,026). Meanwhile SolvBTC lost **584 BTC (−9.1%)**, FBTC 294 and eBTC 41% of its supply. That is +12,401 BTC custodial and −770 BTC yield-bearing, derived from CMC's own history at no extra API cost. In the last 7 days, cirBTC's Ethereum pools also gained a net **$4.9M** of liquidity.
- **Three custodians hold 80.8% of on-chain bitcoin**: BitGo (WBTC), Coinbase (cbBTC) and Binance (BTCB). That is an HHI of 2,349, the same as about 4.3 equal-sized custodians, and 90.2% of it is plain custodial.
- **For $5M of collateral on Base, exactly one wrapper passes: cbBTC.** It has $38.0M of buyers in Base pools and exits in about 3 hours at 10% of daily volume. tBTC has $309k of buyers on Base, and CMC lists no Base contract for WBTC.
- **A dead wrapper is still on the books.** renBTC trades at **14.5% of BTC** with a $2.4M market cap. No price band finds it; Unwrapped catches it through CMC's Wrapped Tokens category.
- **uniBTC closed 1%+ away from BTC on 44 of the last 90 days**, with its worst close at −7.9% on 21 Nov. It is a $193M token with $0 of volume in the last 24 hours.
- **tBTC's Uniswap v3 pool holds $4.51M of liquidity, but only $88k of it is WBTC.** Sellers have already drained the buyers.
- **Most DEX exits from yield-bearing BTC only lead into other wrappers.** 99% of LBTC's $9.1M of DEX buyers, and 100% of SolvBTC's $9.6M, are WBTC, cbBTC and similar pools. Selling there swaps one IOU for another.
- **CMC disagrees with itself.** Its aggregate puts FBTC 0.35% below BTC while its own DEX price says 6.6%. Its DEX price for xSolvBTC is $1.1M (21.9× BTC) and for rBTC 13.2× BTC. kBTC shows a $0 market cap with $7.6M of buyers in its pools, and WrBTC a $23.2M market cap with no price at all.

## Who it's for

- **DeFi lenders and risk teams** deciding which BTC wrappers to accept as collateral, and how much.
- **DAO and company treasuries** holding BTC on-chain, choosing which wrapper to hold and on which chain.
- **Holders** asking "if I need to sell $1M of this tomorrow, can I?"

## For judges: check it in 60 seconds

1. Open the [live demo](https://oscarosk.github.io/unwrapped/) (or run `node bin/unwrapped.js serve`). The headline at the top comes from the committed live snapshot.
2. Set **Position size** to $5M and **Chain** to Base. The yellow answer box says only cbBTC passes. Click it to see why: $38.0M of buyers in Base pools, 3 hours to exit at 10% of volume. Shareable: `?size=5000000&chain=Base&token=cbBTC`.
3. Click **tBTC**, then open the Ethereum pool table. The Uniswap v3 tBTC/WBTC pool holds $4.51M, only $88k of it WBTC.
4. Open **Broken DEX quotes** on the right, then click **see the response** next to xSolvBTC. You get the raw `/v1/dex/token/price` body returning $1.1M for a wrapped BTC, plus a curl line to reproduce it with your key.
5. Run `npm test`: 24 tests, offline, about 1 second. They replay real CMC responses through the real collector.

## Try it in 60 seconds

The demo opens on a committed snapshot of **158 real CoinMarketCap API responses** (raw bodies in `data/receipts/`), so you can check it without signing up. Add your own key to collect live data (see below).

```bash
git clone https://github.com/oscarosk/unwrapped && cd unwrapped
node bin/unwrapped.js serve        # Node 18+, zero dependencies, no npm install
# open http://localhost:8787
```

It runs on the committed live snapshot in `data/snapshot.json`, with every raw CoinMarketCap response it was built from in `data/receipts/`. Click any **receipt** link to see the exact response behind a number.

In the terminal:

```bash
node bin/unwrapped.js verdict --size 1000000              # rank every wrapper for a $1M position
node bin/unwrapped.js verdict --size 5000000 --chain Base # $5M, and it has to be on Base
node bin/unwrapped.js headline
npm test                                                  # 24 tests, offline, ~1s
```

## Run it live with your own key

```bash
# macOS / Linux
CMC_API_KEY=your_key node bin/unwrapped.js collect
# Windows PowerShell
$env:CMC_API_KEY="your_key"; node bin/unwrapped.js collect

node bin/unwrapped.js serve
```

Live mode, for demos or a desk screen: start the server with your key and it re-collects on a timer, with a **Refresh from CMC** button on the page.

```bash
$env:CMC_API_KEY="your_key"; node bin/unwrapped.js serve --live 10   # PowerShell; re-collect every 10 min
```

Every run collects into a temporary folder and only replaces `data/` when the whole run succeeded, so a failed refresh never leaves numbers without receipts.

`collect` makes about 160 calls (about 140 credits, out of 450,000 a month on the Startup tier) and takes about a minute. It writes `data/snapshot.json` plus one raw file per call in `data/receipts/`. The key is only ever sent as a request header: it is never written to disk or logs.

## Alerts for risk teams

```bash
node bin/unwrapped.js watch --tokens WBTC,cbBTC,tBTC --max-depeg 50 --max-exit-days 1 --size 1000000
node bin/unwrapped.js watch --collect --webhook https://hooks.slack.com/services/...   # fresh data, then post
```

The command prints every breach (depeg, slow exit, thin DEX buyers, redemptions) and exits with code 2 when anything breached, so it can gate a cron job or CI step. Webhooks get a Slack- and Discord-compatible message. A depeg alert uses the smaller of CMC's aggregate gap and its DEX gap, so an aggregation artefact alone doesn't page anyone.

## For AI agents (MCP)

Claude Code:

```bash
claude mcp add unwrapped -- node /absolute/path/to/unwrapped/src/mcp.js
```

Claude Desktop (`claude_desktop_config.json`):

```json
{ "mcpServers": { "unwrapped": { "command": "node", "args": ["C:\\path\\to\\unwrapped\\src\\mcp.js"] } } }
```

Then ask: *"Someone wants to post $5M of BTC collateral on Base. Which wrappers should I accept?"*

| Tool | What it answers |
|---|---|
| `which_btc(size_usd, chain)` | "I need to accept $5M of BTC collateral on Base. Which tokens, and why?" |
| `wrapper_detail(token)` | Custody, peg history, pools per chain, data checks and receipts for one token |
| `btc_headline(size_usd)` | The market-wide finding with its numbers |

The model chooses what to ask; the numbers come only from the snapshot, never from the model.

## CoinMarketCap endpoints used

| Endpoint | What Unwrapped uses it for |
|---|---|
| `GET /v1/key/info` | Plan, rate limit and credits left, recorded with each snapshot |
| `GET /v2/cryptocurrency/quotes/latest` | BTC reference price |
| `GET /v1/cryptocurrency/listings/latest` (`price_min`, `price_max`) | **Discovery:** every asset priced within ±25% of BTC, in one call, for 1 credit. The band is wide on purpose, so a wrapper that has badly depegged is still found |
| `GET /v2/cryptocurrency/info` | Contract addresses of each wrapper on every chain |
| `GET /v2/cryptocurrency/ohlcv/historical` | 90 daily closes per token and for BTC (peg history). The same response's `market_cap` ÷ `close` gives circulating supply per day (minting and redemption) |
| `GET /v2/cryptocurrency/quotes/historical` | Fallback history |
| `GET /v1/dex/platform/list` | Maps CMC chain names to DEX API platform names |
| `GET /v1/dex/token/pools` | Pools per contract per chain, with liquidity on each side |
| `GET /v1/dex/token/price` | CMC's DEX price, to test whether an aggregate peg gap is real |
| `GET /v1/dex/token` | DEX token detail (liquidity, holders) |
| `GET /v1/cryptocurrency/categories`, `GET /v1/cryptocurrency/category` | Second discovery path: CMC's *Wrapped Tokens* category, which finds wrappers that lost their peg (renBTC) |
| `GET /v1/dex/tokens/transactions` | Last 24h of swaps per wrapper, split into buys and sells |
| `GET /v1/dex/liquidity-change/list` | Last 7 days of liquidity added and removed per wrapper |

## How the verdict works

All rules live in [`src/analyze.js`](src/analyze.js) and are covered by tests.

| Signal | ACCEPT | CAUTION | AVOID |
|---|---|---|---|
| **Exit time** (position ÷ 10% of 24h volume, all venues) | ≤ 1 day | > 1 day | > 5 days *and* DEX buyers < position |
| **DEX buyers on your chain** | ≥ position | < position | not deployed on that chain |
| **Peg now** | < 50 bps | 50–200 bps (or ≥ 200 if yield-bearing) | ≥ 200 bps |
| **Peg, 90 days** | | worst day ≥ 200 bps, or 10+ days ≥ 1% off | |
| **Pools** | | ≥ 85% your token (one-sided), or ≥ 75% of buyers are other BTC wrappers | |
| **Supply, 90 days** | | down 5%+ (holders redeeming) | |
| **Custody** | verified | yield-bearing, or not verified | synthetic |

If CMC's aggregate price is ≥ 50 bps off but its DEX price is within 25 bps, the gap is treated as an aggregation artefact, not a depeg, and the reason says so.

**Estimates, stated plainly:** "10% of daily volume" is a common desk rule of thumb, not a guarantee. Volume includes CEX venues CMC tracks. DEX "buyers" is the counter-side liquidity CMC reports per pool; concentrated-liquidity pools can be deeper or shallower near the price. Custody is curated from issuers' own documentation (`src/custodians.js`, with sources), because CMC does not publish it.

## Where CoinMarketCap disagrees with itself

Unwrapped flags these automatically, each linked to the response that shows it:

- `SYMBOL_CLASH`: two different assets each for `XBTC`, `KBTC` and `IBTC`; a NEAR bridge token uses the symbol `BTC`.
- `DEAD_PEG`: renBTC at 14.5% of BTC, still carrying a $2.4M market cap.
- `UNPRICED_WITH_MCAP`: WrBTC has a $23.2M market cap in the Wrapped Tokens category but no price.
- `NOT_BTC_IN_BAND`: Dow Jones and Nikkei 225 derivatives and BinGold sit inside the BTC price band (excluded, with the reason shown).
- `MCAP_WITHOUT_TRADING`: e.g. "Bitcoin TRC20" with an $887M market cap and $309k of 24h volume (0.03%).
- `MCAP_MISSING`: kBTC shows a $0 market cap while $7.6M of buyers sit in its pools.
- `OFF_PEG_NO_VOLUME`: SolvBTC priced 446 bps below BTC on $0 of 24h volume. The price is not evidence of a market.
- `DEX_PRICE_BROKEN`: CMC's DEX price is 1.5×+ away from its own aggregate: xSolvBTC 21.9× BTC, rBTC 13.2×, GTBTC 4.0×.
- `ZERO_HOLDERS`: the DEX token endpoint reports 0 holders for 11 tokens, including WBTC ($5.97B).
- `DEX_VS_CMC`: CMC's aggregate vs its own DEX price, e.g. FBTC −35 bps vs −655 bps.
- `SUPPLY_FROZEN`: circulating supply for LBTC, uniBTC, rBTC and ckBTC ($941M together) didn't change on any of the last 90 days, so mints and redemptions aren't reaching CMC.
- `STALE_PRICE`: prices older than an hour.

## Evidence of real API calls

- `data/receipts/`: the body of every call behind the committed snapshot, with metadata (endpoint, params, HTTP, error code, credits, SHA-256, curl) in `data/snapshot.json → receipts`. The SHA-256 is of each response exactly as CoinMarketCap sent it. The committed 9 Dec copies were saved reformatted (indented) for reading, so `sha256sum` on those files won't match; the data is identical. `collect` now saves bodies byte for byte, so on any new run the file hash equals the receipt.
- `test/fixtures/cmc-responses/`: real responses captured on 9 Dec 2026 while we checked which endpoints the hackathon key allows. The test suite replays them through the real collector (`npm run replay`).
- The request itself: [`src/cmc.js`](src/cmc.js).

## Project layout

```
bin/unwrapped.js      CLI: collect, serve, verdict, headline, json
src/cmc.js            CMC client: receipts, retries, key never stored
src/collect.js        builds a snapshot from CMC (discovery → info → history → DEX)
src/parse.js          defensive parsers for CMC response shapes
src/analyze.js        metrics, verdicts, data checks, concentration, headline (pure)
src/custodians.js     curated custody map with sources
src/server.js         zero-dependency web server
src/mcp.js            MCP server for agents (stdio JSON-RPC)
public/               dashboard (vanilla JS, no build step)
scripts/build-static.js   static build in dist/ for any static host
src/watch.js          alerts with exit codes and webhooks
scripts/enrich-snapshot.js  derives new fields from saved receipts, no API calls
test/                 24 tests, run offline against real CMC responses
```

## Limitations

- Custody data is curated, not live. Tokens we haven't verified say so.
- Yield-bearing wrappers (LBTC, SolvBTC, uniBTC, eBTC) can legitimately trade below BTC, because redemption takes time. They get CAUTION, not AVOID, for the gap alone.
- DEX depth only covers the chains and pools CMC's DEX API returns, up to 6 chains per token.

## API feedback

See [`docs/API-FEEDBACK.md`](docs/API-FEEDBACK.md).

---

MIT licensed. Data provided by CoinMarketCap.com. Not financial advice.
