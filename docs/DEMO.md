# Demo video script (about 2 minutes)

Record the screen at 1440×900 or larger, browser zoom 100%. Use the live snapshot. Speak slowly; captions help.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:12 | Dashboard top: the big number and headline | "More than twenty tokens on CoinMarketCap say they are worth exactly one bitcoin. Unwrapped checks which ones are: the peg, who holds the BTC, and whether you could actually sell." |
| 0:12–0:30 | Hover the tiles, then the "Who you are trusting" bars | "Eighteen billion dollars of on-chain bitcoin. Three custodians, BitGo, Coinbase and Binance, hold eighty-one percent of it. That's about four equal-sized custodians for the whole market." |
| 0:24–0:30 | Point at "Where the bitcoin is moving" | "And it's moving: in ninety days cbBTC minted seven thousand four hundred bitcoin, while SolvBTC's holders redeemed nearly six hundred." |
| 0:30–0:55 | Set position to $5M and chain to Base; the yellow answer box and the board update | "Say I'm a lender on Base and someone wants to post five million dollars of BTC collateral. Unwrapped ranks every wrapper for that size, on that chain. Exactly one passes: cbBTC, with thirty-two million dollars of buyers on Base." |
| 0:55–1:15 | Click tBTC, then show the pools panel | "tBTC: its Uniswap pool holds four and a half million dollars, but only fifty-five thousand of it is WBTC. Sellers already drained the buyers. That's in CMC's DEX data; nobody shows it." |
| 1:15–1:30 | Click uniBTC and hover its 90-day chart | "uniBTC, a hundred-and-ninety-million-dollar token: forty-four of the last ninety days more than one percent away from bitcoin, worst minus eight percent, and one dollar of volume today." |
| 1:30–1:45 | Open "Broken DEX quotes", then click "see the response" on xSolvBTC: the modal with endpoint, credits, SHA-256 and raw body | "Every number links to the exact CoinMarketCap response it came from. Here CMC's DEX price says a wrapped bitcoin is worth one point one million dollars; Unwrapped flags it instead of using it. Curl line included." |
| 1:45–1:55 | Terminal: `node bin/unwrapped.js watch --tokens WBTC,cbBTC,tBTC,SolvBTC`, then the MCP call in Claude | "The same engine is an alert command for risk teams, with exit codes and Slack webhooks, and an MCP server so an AI agent can ask which BTC to accept." |
| 1:55–2:05 | README endpoints table | "Nine CoinMarketCap endpoints, zero dependencies, and it runs without a key for judges. Unwrapped. Built with CMC." |

# X post (must link the DoraHacks BUIDL and the video, with #BuildwithCMC)

> Every wrapped BTC says it's worth 1 BTC. Which ones are?
>
> I built Unwrapped on the @CoinMarketCap API: peg, custodian and exit capacity for every wrapped BTC, ranked ACCEPT / CAUTION / AVOID for your size and chain.
>
> $17.96B of on-chain "bitcoin": 80.7% held by 3 custodians, and only 4 of 23 wrappers can absorb a $1M sale in a day. Need $5M on Base? One passes.
>
> CMC's API found 30 BTC-priced assets in one call, and its DEX data showed what no chart does: pools where sellers already drained the buyers.
>
> 🎥 [video] · 🔗 [DoraHacks BUIDL]
> #BuildwithCMC

(The rules ask the post to portray the CMC API positively. This one credits it for discovery and DEX depth.)

**Tip:** for the tweet, link straight to a finding. For example `https://<you>.github.io/unwrapped/?size=5000000&chain=Base&token=cbBTC` opens the dashboard on that answer.
