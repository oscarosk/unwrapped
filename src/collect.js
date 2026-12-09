// Collects a snapshot of every wrapped-BTC token from CoinMarketCap.
// Every fact in the snapshot points at the receipt of the call it came from.
//
// Endpoints (all verified on the hackathon Startup key, 9 Dec 2026):
//   /v2/cryptocurrency/quotes/latest      BTC reference price
//   /v1/key/info                          plan and credits left
//   /v1/cryptocurrency/listings/latest    discovery: every asset priced within ±25% of BTC
//   /v2/cryptocurrency/info               contract addresses per chain
//   /v2/cryptocurrency/ohlcv/historical   90 daily closes per token and for BTC (peg history)
//   /v2/cryptocurrency/quotes/historical  fallback history if OHLCV is refused
//   /v1/dex/platform/list                 DEX platform names
//   /v1/dex/token/pools                   DEX pools per contract (exit capacity)
//   /v1/dex/token/price                   CMC's DEX price for the main contract
//   /v1/dex/token                         DEX token detail (holders, liquidity)
//   /v1/cryptocurrency/categories|category  second discovery path: CMC's Wrapped Tokens
//                                         categories, which catch wrappers that lost their peg
//   /v1/dex/tokens/transactions           last 24h of DEX swaps: buy vs sell volume
//   /v1/dex/liquidity-change/list         last 7 days of liquidity added and removed

import { CMC } from './cmc.js';
import { dailyCloses, dailySupply, pegSeries, parsePools, bps, num } from './parse.js';

const BAND = 0.25;                 // ±25% of BTC: wide enough to catch a badly depegged wrapper
const MIN_MCAP = 1_000_000;        // below this (and no volume) → listed as dust, not on the board
const MIN_VOL = 100_000;
const MAX_CHAINS_PER_TOKEN = 6;
const HISTORY_DAYS = 90;
const CHAIN_PRIORITY = ['Ethereum', 'Base', 'Arbitrum', 'BNB Smart Chain (BEP20)', 'Solana', 'Optimism', 'Polygon', 'Avalanche C-Chain', 'Mantle', 'Sui Network', 'Starknet', 'zkSync Era', 'Merlin', 'Monad'];

const WRAPPED_CATEGORY_FALLBACK = '6053df7b6be1bf5c15e865ed'; // CMC "Wrapped Tokens"
const DEX_ACTIVITY_MIN_MCAP = 5_000_000;
const NOT_BTC_TAGS = new Set(['tradfi-assets-derivatives', 'tokenized-assets', 'tokenized-stock']);

export function classify(c) {
  if (c.id === 1) return 'btc';
  const tags = new Set(c.tags || []);
  for (const t of tags) if (NOT_BTC_TAGS.has(t)) return 'not-btc';
  const looksBtc = /btc|bitcoin/i.test(`${c.symbol} ${c.name} ${c.slug}`);
  const wrapperTag = tags.has('wrapped-tokens') || tags.has('rehypothecated-crypto') || tags.has('bitcoin-ecosystem');
  if (!looksBtc && !wrapperTag) return 'not-btc';
  return 'wrapper';
}

// Last 24h of swaps and last 7 days of liquidity changes for one contract.
// One page of up to 100 events each; `window_from` says how far back that page reaches.
export async function dexActivity(cmc, main, now = Date.now()) {
  const me = String(main.address).toLowerCase();
  const out = {};
  const s = await cmc.get('/v1/dex/tokens/transactions', { platform: main.platform, address: main.address, startTime: now - 864e5, endTime: now, limit: 100 });
  if (s.ok) out.swaps = summariseSwaps(s.data.swaps || [], me, s.receipt.id, main.chain);
  const l = await cmc.get('/v1/dex/liquidity-change/list', { platform: main.platform, address: main.address, startTime: now - 7 * 864e5, endTime: now, limit: 100 });
  if (l.ok) out.liquidity = summariseLiquidity(l.data.lcs || [], l.receipt.id, main.chain);
  return out;
}

export function summariseSwaps(swaps, me, receipt, chain) {
  let buy = 0, sell = 0, nb = 0, ns = 0, from = Infinity, to = 0;
  for (const x of swaps) {
    const v = num(x.v) || 0, ts = Number(x.ts) || 0;
    let side = x.tp;
    if (String(x.t1a || '').toLowerCase() === me && String(x.t0a || '').toLowerCase() !== me) side = side === 'buy' ? 'sell' : side === 'sell' ? 'buy' : side;
    if (side === 'buy') { buy += v; nb++; } else if (side === 'sell') { sell += v; ns++; } else continue;
    from = Math.min(from, ts); to = Math.max(to, ts);
  }
  return { chain, n: nb + ns, buy_usd: Math.round(buy), sell_usd: Math.round(sell), buy_n: nb, sell_n: ns, window_from: Number.isFinite(from) ? new Date(from).toISOString() : null, window_to: to ? new Date(to).toISOString() : null, page_full: swaps.length >= 100, receipt };
}

export function summariseLiquidity(lcs, receipt, chain) {
  let add = 0, rem = 0, from = Infinity, to = 0;
  for (const x of lcs) {
    const tu = num(x.tu) || 0, ts = Number(x.ts) || 0;
    if (x.tp === 'add' || tu > 0) add += Math.abs(tu); else rem += Math.abs(tu);
    from = Math.min(from, ts); to = Math.max(to, ts);
  }
  return { chain, n: lcs.length, added_usd: Math.round(add), removed_usd: Math.round(rem), net_usd: Math.round(add - rem), window_from: Number.isFinite(from) ? new Date(from).toISOString() : null, window_to: to ? new Date(to).toISOString() : null, page_full: lcs.length >= 100, receipt };
}

export async function collect({ key, receiptsDir, log = () => {} }) {
  const cmc = new CMC({ key, receiptsDir, log });
  const snapshot = { version: 1, mode: 'live', generated_at: new Date().toISOString(), band_pct: BAND * 100, tokens: [], dust: [] };

  // 0. Plan and credits, recorded with the snapshot
  const k = await cmc.get('/v1/key/info', {});
  if (k.ok) snapshot.plan = { credit_limit_monthly: k.data.plan?.credit_limit_monthly, rate_limit_minute: k.data.plan?.rate_limit_minute, credits_left_month: k.data.usage?.current_month?.credits_left, receipt: k.receipt.id };

  // 1. BTC
  const b = await cmc.get('/v2/cryptocurrency/quotes/latest', { id: 1 });
  if (!b.ok) throw new Error(`BTC quote failed: ${b.receipt.http} ${b.receipt.error_message}`);
  const btcQ = b.data['1'].quote.USD;
  snapshot.btc = { price: btcQ.price, last_updated: btcQ.last_updated, market_cap: btcQ.market_cap, receipt: b.receipt.id };

  // 2. Discovery
  const l = await cmc.get('/v1/cryptocurrency/listings/latest', { price_min: Math.floor(btcQ.price * (1 - BAND)), price_max: Math.ceil(btcQ.price * (1 + BAND)), limit: 5000, sort: 'market_cap' });
  if (!l.ok) throw new Error(`Discovery failed: ${l.receipt.http} ${l.receipt.error_message}`);
  snapshot.discovery = { receipt: l.receipt.id, count: l.data.length, excluded: [] };
  snapshot.all_in_band = l.data.map(c => ({ id: c.id, sym: c.symbol, name: c.name, slug: c.slug }));
  const wrappers = [];
  const seen = new Set();
  const consider = (c, foundBy, receiptId) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    const kind = classify(c);
    if (kind === 'btc') return;
    if (kind === 'not-btc') { if (foundBy === 'price-band') snapshot.discovery.excluded.push({ id: c.id, sym: c.symbol, name: c.name, reason: 'not-btc' }); return; }
    const u = c.quote?.USD || {};
    if (!u.price) { snapshot.discovery.unpriced = [...(snapshot.discovery.unpriced || []), { id: c.id, sym: c.symbol, name: c.name, found_by: foundBy, market_cap: u.market_cap ?? null }]; return; }
    const row = {
      id: c.id, sym: c.symbol, name: c.name, slug: c.slug, platform: c.platform?.name || null, tags: c.tags || [],
      price: u.price, peg_bps: bps(u.price, btcQ.price), mcap: u.market_cap || 0, vol24: u.volume_24h || 0,
      pairs: c.num_market_pairs, last_updated: u.last_updated,
      circulating_supply: c.circulating_supply, total_supply: c.total_supply,
      found_by: foundBy,
      receipts: { quote: receiptId },
    };
    if (row.mcap < MIN_MCAP && row.vol24 < MIN_VOL) snapshot.dust.push({ id: row.id, sym: row.sym, name: row.name, peg_bps: row.peg_bps, mcap: row.mcap, vol24: row.vol24, found_by: foundBy });
    else wrappers.push(row);
  };
  for (const c of l.data) consider(c, 'price-band', l.receipt.id);

  // 2b. Second discovery path: CMC categories. A wrapper that lost its peg is no longer
  // priced near BTC, so the price band alone would never find it.
  const cats = await cmc.get('/v1/cryptocurrency/categories', { limit: 5000 });
  const catList = cats.ok ? cats.data : [];
  // Only "Wrapped Tokens": other BTC categories (BTCfi, Bitcoin Ecosystem) also hold
  // governance tokens whose names mention BTC but which are not claims on BTC.
  const wanted = [catList.find(c => /^wrapped tokens$/i.test(c.name))?.id || WRAPPED_CATEGORY_FALLBACK];
  snapshot.discovery.categories = [];
  for (const id of wanted) {
    const r = await cmc.get('/v1/cryptocurrency/category', { id, limit: 1000 });
    if (!r.ok) continue;
    // BTC in the symbol itself (renBTC, WBTC), not just in the name
    const coins = (r.data.coins || []).filter(c => /btc/i.test(String(c.symbol)));
    const before = wrappers.length + snapshot.dust.length;
    for (const c of coins) {
      if (!snapshot.all_in_band.some(x => x.id === c.id)) snapshot.all_in_band.push({ id: c.id, sym: c.symbol, name: c.name, slug: c.slug });
      consider(c, `category: ${r.data.name}`, r.receipt.id);
    }
    snapshot.discovery.categories.push({ id, name: r.data.name, btc_named: coins.length, added: wrappers.length + snapshot.dust.length - before, receipt: r.receipt.id });
  }

  // 3. Contracts per chain
  const info = await cmc.get('/v2/cryptocurrency/info', { id: wrappers.map(w => w.id).join(','), aux: 'platform' });
  for (const w of wrappers) {
    const i = info.ok ? info.data[String(w.id)] : null;
    const list = (i?.contract_address || []).map(ca => ({ chain: ca.platform?.name, address: ca.contract_address })).filter(c => c.chain && c.address);
    if (!list.length && i?.platform?.token_address) list.push({ chain: i.platform.name, address: i.platform.token_address });
    w.contracts = list;
    w.receipts.info = info.receipt.id;
  }

  // 4. History: BTC first, then each wrapper
  const history = async id => {
    let r = await cmc.get('/v2/cryptocurrency/ohlcv/historical', { id, time_period: 'daily', count: HISTORY_DAYS });
    let closes = r.ok ? dailyCloses(r.data) : [];
    if (!closes.length) {
      r = await cmc.get('/v2/cryptocurrency/quotes/historical', { id, interval: 'daily', count: HISTORY_DAYS });
      closes = r.ok ? dailyCloses(r.data) : [];
    }
    return { closes, supply: r.ok ? dailySupply(r.data) : [], receipt: r.receipt.id };
  };
  const btcHist = await history(1);
  snapshot.btc.history_receipt = btcHist.receipt;
  for (const w of wrappers) {
    const h = await history(w.id);
    w.history = { series: pegSeries(h.closes, btcHist.closes), receipt: h.receipt };
    w.supply = { series: h.supply, receipt: h.receipt };
    w.receipts.history = h.receipt;
  }

  // 5. DEX platforms → which string the DEX API accepts for each chain
  const plat = await cmc.get('/v1/dex/platform/list', {});
  const platByName = new Map((plat.ok ? plat.data : []).map(p => [p.n, p]));
  const resolved = new Map(); // chain name → working platform string
  const candidates = chain => {
    const p = platByName.get(chain);
    const out = [];
    if (p?.dn) out.push(p.dn.toLowerCase());
    if (p?.n) out.push(p.n.toLowerCase());
    if (p?.pltA) out.push(p.pltA.toLowerCase());
    if (p?.id != null) out.push(String(p.id));
    return [...new Set(out)];
  };
  const btcSyms = new Set(wrappers.map(w => String(w.sym).toUpperCase()).concat(['BTC']));

  // 6. Pools, DEX price and token detail
  for (const w of wrappers) {
    const chains = [...w.contracts].sort((a, b) => (CHAIN_PRIORITY.indexOf(a.chain) + 1 || 99) - (CHAIN_PRIORITY.indexOf(b.chain) + 1 || 99))
      .filter(c => CHAIN_PRIORITY.includes(c.chain)).slice(0, MAX_CHAINS_PER_TOKEN);
    w.dex = { chains: [] };
    for (const c of chains) {
      const tries = resolved.has(c.chain) ? [resolved.get(c.chain)] : candidates(c.chain);
      let done = null;
      for (const platform of tries) {
        const r = await cmc.get('/v1/dex/token/pools', { platform, address: c.address, size: 20 });
        if (r.ok && Array.isArray(r.data)) {
          if (r.data.length) resolved.set(c.chain, platform);
          done = { chain: c.chain, platform, address: c.address, pools: parsePools(r.data, c.address, btcSyms), receipt: r.receipt.id };
          if (r.data.length || resolved.has(c.chain)) break;
        } else {
          done = done || { chain: c.chain, platform, address: c.address, pools: [], receipt: r.receipt.id, error: r.receipt.error_message || `HTTP ${r.receipt.http}` };
        }
      }
      if (done) w.dex.chains.push(done);
    }
    const main = w.dex.chains.find(c => c.pools.length) || w.dex.chains[0];
    if (main) {
      const p = await cmc.get('/v1/dex/token/price', { platform: main.platform, address: main.address });
      if (p.ok) w.dex.price = { p: num(p.data.p), liquidity: num(p.data.l), volume_24h: num(p.data.v24h), chain: main.chain, receipt: p.receipt.id };
      w.receipts.dex_price = p.receipt.id;
      const t = await cmc.get('/v1/dex/token', { platform: main.platform, address: main.address });
      if (t.ok) w.dex.token = { hld: t.data.hld ?? null, liqUsd: num(t.data.liqUsd), chain: main.chain, receipt: t.receipt.id };
      w.receipts.dex_token = t.receipt.id;
      if ((w.mcap || 0) >= DEX_ACTIVITY_MIN_MCAP) w.dex.activity = await dexActivity(cmc, main);
    }
  }

  snapshot.tokens = wrappers;
  snapshot.dex_platforms_resolved = Object.fromEntries(resolved);
  snapshot.receipts = cmc.receipts;
  snapshot.credits_used = cmc.receipts.reduce((a, r) => a + (Number(r.credits) || 0), 0);
  return snapshot;
}
