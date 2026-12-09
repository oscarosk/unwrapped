// Who holds the real bitcoin behind each wrapper.
// CoinMarketCap does not publish this, so it is curated by hand from issuers' own
// documentation and is shown in the app as "curated", never as CMC data.
// Keyed by CMC slug. Anything not listed is shown as "not verified".
//
// model:
//   custodial     one company holds the BTC (counterparty = that company)
//   federated     a named group of signers / a federation holds it
//   threshold     a decentralised signer set (no single custodian)
//   yield         BTC is staked or deployed for yield; redemption may queue
//   bridged       a bridge representation of another wrapper or of BTC
//   synthetic     not backed 1:1 by BTC (collateralised debt / derivative)

export const CUSTODY = {
  'wrapped-bitcoin':                 { custodian: 'BitGo', model: 'custodial', note: 'BitGo with BiT Global, multi-jurisdiction custody', source: 'https://wbtc.network' },
  'coinbase-wrapped-btc':            { custodian: 'Coinbase', model: 'custodial', note: 'Backed 1:1 by BTC held by Coinbase', source: 'https://www.coinbase.com/cbbtc' },
  'bitcoin-bep2':                    { custodian: 'Binance', model: 'custodial', note: 'BTCB, backed by BTC held by Binance', source: 'https://www.binance.com/en/collateral-btokens' },
  'bitcoin-trc20':                   { custodian: 'Not verified (TRON-issued)', model: 'custodial', note: 'Issuer reserves not independently verified here', source: null, unverified: true },
  'lombard-staked-btc':              { custodian: 'Lombard', model: 'yield', note: 'BTC staked via Babylon; redemption follows unbonding', source: 'https://www.lombard.finance' },
  'bitcoin-avalanche-bridged':       { custodian: 'Lombard', model: 'bridged', note: 'BTC.b, now issued by Lombard', source: 'https://www.lombard.finance' },
  'ignition-fbtc':                   { custodian: 'Function (FBTC)', model: 'custodial', note: 'Multi-party custody by the Function/Ignition consortium', source: 'https://fbtc.com' },
  'tbtc-token':                      { custodian: 'Threshold Network', model: 'threshold', note: 'Decentralised threshold signer set', source: 'https://threshold.network' },
  'solv-btc':                        { custodian: 'Solv Protocol', model: 'yield', note: 'Reserve-backed; BTC deployed to yield strategies', source: 'https://solv.finance' },
  'xsolvbtc':                        { custodian: 'Solv Protocol', model: 'yield', note: 'Yield-bearing SolvBTC; redemption via Solv', source: 'https://solv.finance' },
  'circle-wrapped-bitcoin':          { custodian: 'Circle', model: 'custodial', note: 'Backed by BTC held by Circle', source: 'https://www.circle.com' },
  'universal-btc':                   { custodian: 'Bedrock', model: 'yield', note: 'uniBTC, liquid restaked BTC', source: 'https://www.bedrock.technology' },
  'gtbtc':                           { custodian: 'Gate', model: 'custodial', note: 'Exchange-issued wrapper', source: null },
  'rsk-smart-bitcoin':               { custodian: 'Rootstock PowPeg', model: 'federated', note: 'Federated two-way peg to Bitcoin', source: 'https://rootstock.io' },
  'vaultbridge-bridged-wbtc-katana': { custodian: 'BitGo (via VaultBridge)', model: 'bridged', note: 'Bridged WBTC on Katana: WBTC risk plus bridge risk', source: null },
  'okx-wrapped-btc':                 { custodian: 'OKX', model: 'custodial', note: 'Exchange-issued wrapper', source: null },
  'chain-key-bitcoin':               { custodian: 'Internet Computer (chain-key)', model: 'threshold', note: 'Threshold ECDSA by ICP subnet nodes', source: 'https://internetcomputer.org/bitcoin-integration' },
  'etherfi-ebtc':                    { custodian: 'ether.fi', model: 'yield', note: 'Staked/restaked BTC', source: 'https://www.ether.fi' },
  'wrapped-bitcoin-canton':          { custodian: 'Not verified', model: 'custodial', note: 'Canton network wrapper', source: null, unverified: true },
  'telebtc-new':                     { custodian: 'TeleportDAO', model: 'threshold', note: 'Light-client bridge with lockers', source: null },
  'kraken-wrapped-bitcoin':          { custodian: 'Kraken', model: 'custodial', note: 'Exchange-issued wrapper', source: null },
  'merlin-chain-m-btc':              { custodian: 'Merlin Chain', model: 'bridged', note: 'Bridge representation from Merlin', source: null },
  'crypto-com-wrapped-btc':          { custodian: 'Crypto.com', model: 'custodial', note: 'Exchange-issued wrapper', source: null },
  'sbtc-stacks':                     { custodian: 'Stacks signers', model: 'threshold', note: 'Decentralised signer set on Stacks', source: 'https://www.stacks.co/sbtc' },
  'bridged-btc-near-intents':        { custodian: 'NEAR Intents', model: 'bridged', note: 'Chain-signatures bridge representation', source: null },
  'bitget-wrapped-btc':              { custodian: 'Bitget', model: 'custodial', note: 'Exchange-issued wrapper', source: null },
  'renbtc':                          { custodian: 'Ren (network shut down)', model: 'bridged', note: 'Ren 1.0 was sunset in Dec 2022; renBTC is no longer a working claim on BTC', source: 'https://renproject.io' },
  'indigo-protocol-ibtc':            { custodian: 'None (synthetic)', model: 'synthetic', note: 'Collateralised synthetic, not backed 1:1 by BTC', source: 'https://indigoprotocol.io' },
};

export const MODEL_LABEL = {
  custodial: 'Custodial',
  federated: 'Federated',
  threshold: 'Threshold signers',
  yield: 'Yield-bearing',
  bridged: 'Bridged',
  synthetic: 'Synthetic',
  unknown: 'Not verified',
};

export function custodyFor(slug) {
  return CUSTODY[slug] || { custodian: 'Not verified', model: 'unknown', note: 'Not in our curated list', source: null, unverified: true };
}
