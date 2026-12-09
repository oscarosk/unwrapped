# CoinMarketCap API feedback

Written while building Unwrapped on the hackathon Startup key (450,000 credits/month, 600 req/min), 9 Dec 2026.

## What the API made possible

- **Discovery in one call.** `/v1/cryptocurrency/listings/latest` with `price_min` / `price_max` returned every asset priced near BTC (30 within ±10%, more within ±25%) for **1 credit**. That is how Unwrapped finds wrappers we had never heard of (cirBTC, VaultBridge WBTC on Katana, Bitget, Crypto.com and Kraken wrappers) without a hand-kept list.
- **Contracts on every chain.** `/v2/cryptocurrency/info` gives each wrapper's contract on every chain (WBTC: 36 chains), which is exactly what the DEX endpoints need.
- **Both sides of every pool.** `/v1/dex/token/pools` reports liquidity per side. That turned "a $4.5M tBTC/WBTC pool" into the real story: $4.42M of tBTC sitting opposite $88k of WBTC.
- **A DEX price next to the aggregate.** `/v1/dex/token/price` lets us test whether an aggregate peg gap exists in the market.
- **`credit_count` on every response**, which made per-call cost receipts possible.
- **`market_cap` inside each OHLCV candle.** Dividing it by `close` gives daily circulating supply, so one history call yields both the peg and the mint/redeem flow. That is how we found +7,420 BTC into cbBTC and −584 BTC out of SolvBTC in 90 days.

## Where it got in the way

1. **`/v5/cryptocurrency/ohlcv/historical` refuses the hackathon Startup key** (HTTP 403, error 1006 "Your API Key subscription plan doesn't support this endpoint"). The docs list Startup as supported with daily data from 2010. The deprecated `/v2/cryptocurrency/ohlcv/historical` works, so we use that.
2. **The airdrops endpoint is frozen in 2022.** `/v1/cryptocurrency/airdrops?status=ONGOING` returns campaigns that ended in November 2022, and `UPCOMING` returns one dated December 2022. 419 `ENDED` airdrops all end between May 2021 and Nov 2022. (We dropped an airdrop idea because of this.)
3. **`symbol=` rejects real symbols.** `BTC.b` is a real CMC symbol, but `/v2/cryptocurrency/quotes/latest?symbol=...,BTC.b` returns 400 "'symbol' should only include comma-separated alphanumeric cryptocurrency symbols". You have to use ids.
4. **Symbol collisions.** Two different assets are both `XBTC` (XenBitcoin and OKX Wrapped BTC), and "Bridged BTC (NEAR Intents)" uses the symbol `BTC`. Any tool keyed on symbols will mix them up.
5. **`/v1/dex/token` reports `hld: "0"` holders for every token we queried** (11 of them), including WBTC on Ethereum ($5.97B market cap).
5b. **Some DEX prices are broken.** `/v1/dex/token/price` returns $1.1M for xSolvBTC (21.9× BTC), $672k for rBTC (13.2×) and $205k for GTBTC (4.0×). The aggregate prices for the same tokens are close to BTC. A sanity bound on wrapped assets would catch these.
5c. **$0 market caps for live tokens.** kBTC shows a $0 market cap while $1.3M traded in 24h and $7.6M of buyers sit in its pools. WrBTC (Wrapped Rootstock Bitcoin) is in the Wrapped Tokens category with a $23.2M market cap but `price: null`.
6. **Two naming systems for chains.** `/v2/cryptocurrency/info` says `BNB Smart Chain (BEP20)`, while the DEX API wants its own platform names. We join them through `/v1/dex/platform/list` (fields `n`, `dn`, `pltA`, `id`), but the DEX docs don't say which field the `platform` parameter expects.
7. **Different conventions between API families.** DEX responses use `error_code: "0"` (a string) and numbers as long strings (`"liqUsd": "112374723.253431674850263484"`). Core responses use `error_code: 0` and numbers as numbers.
8. **Daily `quotes/historical` points are stamped `00:00:00` but are the previous day's close.** Joining them by date with OHLCV `time_close` shifts every point by a day. In a week when BTC fell 20%, that fakes a 14.6% depeg. We shift them explicitly (`src/parse.js`); one line in the docs would save the next person.
9. **`/v1/dex/token-liquidity/query` returned "Parameter error"** for `platform`, `address`, `interval=1d`, `limit=90`, which are the documented parameters. A liquidity history would have let us show buyers draining out of a pool over time.
10. **CEX venue depth is Growth-only.** `/v2/cryptocurrency/market-pairs/latest` is not on Startup, so we can't say *which exchanges* would absorb a sale, only how much trades in total.
11. **Frozen circulating supply.** LBTC, uniBTC, rBTC and ckBTC ($941M together) show exactly the same circulating supply on all 90 days of `/v2/cryptocurrency/ohlcv/historical`. Meanwhile cbBTC's moves daily (91,669 → 105,382 BTC). For wrapped assets, supply is the reserve; a frozen value hides mints and redemptions.
12. **A dead wrapper only shows up through a category.** renBTC trades at 14.5% of BTC with a $2.4M market cap. Price-based discovery can't find a wrapper that lost its peg; the *Wrapped Tokens* category can, but it also mixes in governance tokens from other BTC categories (BTCfi's PUMP), so we filter to BTC in the symbol.
13. **`/v1/dex/holders/count` rejects platform + address** with error 4002 "Missing required parameter", and the docs don't say which parameter is missing.
14. **One page of swaps can be under 2 hours.** For cbBTC, 100 swaps covered 2 hours, so a 24h buy/sell split needs pagination (`lastId`); we report the window each page actually covers.
15. **No custody or reserve data for wrapped assets.** For wrappers, "who holds the BTC" is the most important fact, and it isn't in the API. Tags like `wrapped-tokens` and `rehypothecated-crypto` help, but they are applied inconsistently (cbBTC has `wrapped-tokens`, WBTC doesn't).
