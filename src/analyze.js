// Turns a snapshot (raw facts from CoinMarketCap) into the board, verdicts,
// data checks and the headline. Pure functions: no network, fully testable.

import { custodyFor, MODEL_LABEL } from './custodians.js';
import { pegStats, supplyStats, num } from './parse.js';

export const DEFAULTS = { size: 1_000_000, chain: null };
// Sell no more than this share of a token's 24h volume per day (a common desk rule).
export const PARTICIPATION = 0.10;
const SEV = { ACCEPT: 0, CAUTION: 1, AVOID: 2 };

const usd = n => {
  if (n === null || n === undefined) return 'n/a';
  const a = Math.abs(n);
  const sg = n < 0 ? '-' : '';
  if (a >= 1e9) return `${sg}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sg}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sg}$${Math.round(a / 1e3)}k`;
  return `${sg}$${Math.round(a)}`;
};
export { usd };

// Per-token facts, independent of the user's position size.
export function tokenMetrics(t, snapshotTime, btcPrice) {
  const custody = custodyFor(t.slug);
  const chains = (t.dex?.chains || []).map(c => {
    const pools = c.pools || [];
    return {
      chain: c.chain,
      pools: pools.length,
      liquidity_usd: pools.reduce((a, p) => a + p.liquidity_usd, 0),
      exit_1pct_usd: pools.reduce((a, p) => a + p.exit_1pct_usd, 0),
      exit_1pct_out_of_btc_usd: pools.filter(p => !p.counter_is_btc_wrapper).reduce((a, p) => a + p.exit_1pct_usd, 0),
      counter_side_usd: pools.reduce((a, p) => a + p.counter_side_usd, 0),
      counter_side_out_of_btc_usd: pools.filter(p => !p.counter_is_btc_wrapper).reduce((a, p) => a + p.counter_side_usd, 0),
      imbalance: (() => { const mine = pools.reduce((a, p) => a + (p.liquidity_usd - p.counter_side_usd), 0), other = pools.reduce((a, p) => a + p.counter_side_usd, 0); return mine + other ? Math.round((mine / (mine + other)) * 100) : null; })(),
      top: pools.slice(0, 3),
      receipt: c.receipt,
      error: c.error || null,
    };
  }).sort((a, b) => b.exit_1pct_usd - a.exit_1pct_usd);
  const exitTotal = chains.reduce((a, c) => a + c.exit_1pct_usd, 0);
  const counterTotal = chains.reduce((a, c) => a + c.counter_side_usd, 0);
  const counterOut = chains.reduce((a, c) => a + c.counter_side_out_of_btc_usd, 0);
  const history = t.history?.series?.length ? pegStats(t.history.series) : null;
  const dexPrice = num(t.dex?.price?.p);
  const dexPeg = dexPrice && btcPrice ? Math.round((dexPrice / btcPrice - 1) * 10000 * 10) / 10 : null;
  const ageMin = t.last_updated && snapshotTime ? Math.round((new Date(snapshotTime) - new Date(t.last_updated)) / 60000) : null;
  return {
    id: t.id, sym: t.sym, name: t.name, slug: t.slug,
    home_chain: t.platform || null,
    deployed_on: (t.contracts || []).map(c => c.chain),
    price_usd: t.price, peg_bps: t.peg_bps, market_cap_usd: t.mcap, volume_24h_usd: t.vol24,
    turnover_pct: t.mcap ? Math.round((t.vol24 / t.mcap) * 10000) / 100 : null,
    market_pairs: t.pairs, last_updated: t.last_updated, age_min: ageMin,
    custodian: custody.custodian, model: custody.model, model_label: MODEL_LABEL[custody.model],
    custody_note: custody.note, custody_source: custody.source, custody_verified: !custody.unverified,
    yield_bearing: custody.model === 'yield',
    dex_chains: chains,
    exit_1pct_usd: exitTotal,
    dex_counter_side_usd: counterTotal,
    dex_counter_out_of_btc_usd: counterOut,
    daily_exit_usd: (t.vol24 || 0) * PARTICIPATION,
    dex_price_usd: dexPrice,
    dex_peg_bps: dexPeg,
    dex_price_chain: t.dex?.price?.chain || null,
    dex_vs_cmc_bps: dexPrice && t.price ? Math.round((dexPrice / t.price - 1) * 10000 * 10) / 10 : null,
    dex_holders: t.dex?.token?.hld ?? null,
    history,
    history_series: t.history?.series || [],
    supply: supplyStats(t.supply?.series),
    found_by: t.found_by || 'price-band',
    dex_activity: (() => {
      const a = t.dex?.activity; if (!a) return null;
      const sw = a.swaps, lq = a.liquidity;
      const tot = sw ? sw.buy_usd + sw.sell_usd : 0;
      const hours = sw?.window_from && sw?.window_to ? Math.max(1, Math.round((new Date(sw.window_to) - new Date(sw.window_from)) / 36e5)) : null;
      return {
        swaps: sw ? { ...sw, total_usd: tot, sell_share_pct: tot ? Math.round((sw.sell_usd / tot) * 100) : null, hours } : null,
        liquidity: lq || null,
      };
    })(),
    supply_series: t.supply?.series || [],
    receipts: Object.fromEntries(Object.entries({ ...(t.receipts || {}), supply: t.supply?.receipt || t.receipts?.history, swaps: t.dex?.activity?.swaps?.receipt, liquidity: t.dex?.activity?.liquidity?.receipt }).filter(([, v]) => v)),
  };
}

// The decision for one token, for a position of `size` USD, optionally on one chain.
export function verdict(m, { size = DEFAULTS.size, chain = null } = {}) {
  const reasons = [];
  const add = (level, text) => reasons.push({ level, text });
  const onChain = chain ? m.dex_chains.find(c => c.chain.toLowerCase() === chain.toLowerCase()) : null;
  if (chain && !m.deployed_on.some(c => c.toLowerCase() === chain.toLowerCase())) {
    add('AVOID', `CMC lists no ${chain} contract for ${m.sym}`);
  }
  // Exit: how many days to sell `size` at 10% of 24h volume (all venues), and how much
  // counter-side liquidity sits in DEX pools (on the chosen chain, or all tracked chains).
  const daily = m.daily_exit_usd || 0;
  const days = daily > 0 ? size / daily : Infinity;
  const dexDepth = chain ? onChain?.counter_side_usd ?? 0 : m.dex_counter_side_usd;
  const where = chain ? `on ${chain}` : 'on DEX';
  const dTxt = !Number.isFinite(days) ? 'forever (no volume)' : days > 365 ? 'over a year' : days < 1 ? `${Math.max(1, Math.round(days * 24))}h` : `${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
  if (days > 5 && dexDepth < size) add('AVOID', `Exit takes ${dTxt} at 10% of daily volume, and only ${usd(dexDepth)} of buyers sit in pools ${where}`);
  else if (days > 1) add('CAUTION', `Exit takes ${dTxt} at 10% of daily volume (${usd(m.volume_24h_usd)} traded in 24h)`);
  else add('ACCEPT', `Exit in ${dTxt} at 10% of daily volume (${usd(m.volume_24h_usd)} traded in 24h)`);
  if (chain && dexDepth < size && days <= 5) add('CAUTION', `Only ${usd(dexDepth)} of buyers in pools on ${chain}: a sale there means bridging or a CEX`);
  if (chain && dexDepth >= size) add('ACCEPT', `${usd(dexDepth)} of buyers in pools on ${chain}`);

  // Peg: trust CMC's DEX price over the aggregate when the two disagree.
  const peg = m.peg_bps;
  const artefact = m.dex_peg_bps !== null && peg !== null && Math.abs(peg) >= 50 && Math.abs(m.dex_peg_bps) < 25;
  if (artefact) add('ACCEPT', `CMC aggregate shows ${peg} bps but its DEX price is ${m.dex_peg_bps} bps from BTC: the gap is not in the market`);
  else if (peg !== null && peg !== undefined) {
    if (peg <= -5000) add('AVOID', `Trades at ${Math.round(10000 + peg) / 100}% of BTC: the peg is gone`);
    else if (Math.abs(peg) >= 200 && !m.yield_bearing) add('AVOID', `Trades ${peg} bps from BTC right now`);
    else if (Math.abs(peg) >= 200) add('CAUTION', `Trades ${peg} bps from BTC (yield-bearing: redemption, not the market, sets its value)`);
    else if (Math.abs(peg) >= 50) add('CAUTION', `Trades ${peg} bps from BTC right now`);
  }
  if (!artefact && m.dex_peg_bps !== null && Math.abs(m.dex_peg_bps) >= 200 && Math.abs(m.dex_peg_bps) < 1000 && Math.abs(peg ?? 0) < 200 && !(m.dex_price_usd / m.price_usd >= 1.5 || m.dex_price_usd / m.price_usd <= 0.67)) add('CAUTION', `CMC's DEX price on ${m.dex_price_chain} is ${m.dex_peg_bps} bps from BTC, though the aggregate says ${peg}`);
  if (m.history && Math.abs(m.history.worst_bps) >= 200) add('CAUTION', `Worst day in ${m.history.days}d: ${m.history.worst_bps} bps on ${m.history.worst_date}`);
  if (m.history && m.history.days_off_100 >= 10) add('CAUTION', `${m.history.days_off_100} of the last ${m.history.days} days closed 1%+ away from BTC`);
  const outDepth = chain ? onChain?.counter_side_out_of_btc_usd ?? 0 : m.dex_counter_out_of_btc_usd;
  if (dexDepth >= 100_000 && outDepth / dexDepth < 0.25) add('CAUTION', `${Math.round((1 - outDepth / dexDepth) * 100)}% of DEX buyers${chain ? ` on ${chain}` : ''} are other BTC wrappers: selling there swaps one IOU for another`);
  if (m.supply && !m.supply.frozen && m.supply.change_pct !== null && m.supply.change_pct <= -5) add('CAUTION', `Supply down ${Math.abs(m.supply.change_pct)}% in ${m.supply.days} days (${Math.round(m.supply.change_btc)} BTC): holders are redeeming`);
  const sw = m.dex_activity?.swaps, lq = m.dex_activity?.liquidity;
  // Selling pressure only counts when it is material: net DEX selling of 5%+ of a day's volume.
  const netSell = sw ? sw.sell_usd - sw.buy_usd : 0;
  if (sw && sw.n >= 10 && sw.sell_share_pct >= 70 && netSell >= 0.05 * Math.max(1, m.volume_24h_usd || 0) && netSell >= 100_000) add('CAUTION', `${sw.sell_share_pct}% of ${usd(sw.total_usd)} DEX volume on ${sw.chain} in the last ${sw.hours}h was selling (net ${usd(netSell)}, ${Math.round((netSell / Math.max(1, m.volume_24h_usd)) * 100)}% of a day's volume)`);
  if (lq && lq.removed_usd >= 500_000 && lq.net_usd < 0 && Math.abs(lq.net_usd) >= 0.2 * Math.max(1, m.dex_chains.find(c => c.chain === lq.chain)?.liquidity_usd || 0)) add('CAUTION', `Net ${usd(-lq.net_usd)} of liquidity pulled from ${lq.chain} pools since ${String(lq.window_from).slice(0, 10)}`);
  const lopsided = (chain ? [onChain].filter(Boolean) : m.dex_chains).find(c => c.liquidity_usd >= 1e6 && c.imbalance >= 85);
  if (lopsided) add('CAUTION', `Pools on ${lopsided.chain} are ${lopsided.imbalance}% ${m.sym} and ${100 - lopsided.imbalance}% the other side: sellers have been draining buyers`);
  const exit = dexDepth;
  if (!m.custody_verified) add('CAUTION', 'Who holds the BTC is not verified');
  if (m.model === 'synthetic') add('AVOID', 'Synthetic: not backed 1:1 by BTC');
  if (m.yield_bearing) add('CAUTION', 'Yield-bearing: exit to BTC may wait on an unbonding or redemption queue');

  const di = reasons.findIndex(r => /peg is gone/.test(r.text));
  if (di > 0) reasons.unshift(...reasons.splice(di, 1));
  const level = reasons.reduce((w, r) => (SEV[r.level] > SEV[w] ? r.level : w), 'ACCEPT');
  return { level, reasons, exit_usd: exit, exit_days: Number.isFinite(days) ? Math.round(days * 100) / 100 : null, dex_depth_usd: dexDepth, dex_out_of_btc_usd: outDepth };
}

// Checks where CoinMarketCap's own data disagrees with itself or with the market.
export function dataChecks(metrics, snapshot) {
  const out = [];
  const flag = (code, sym, text, receipt) => out.push({ code, sym, text, receipt: receipt || null });
  const bySym = new Map();
  for (const t of snapshot.all_in_band || []) {
    const k = String(t.sym).toUpperCase();
    bySym.set(k, [...(bySym.get(k) || []), t]);
  }
  for (const [sym, list] of bySym) {
    if (list.length > 1) flag('SYMBOL_CLASH', sym, `${list.length} different assets use the symbol ${sym}: ${list.map(l => l.name).join(', ')}`, snapshot.discovery?.receipt);
  }
  for (const x of snapshot.discovery?.excluded || []) {
    if (x.reason === 'not-btc') flag('NOT_BTC_IN_BAND', x.sym, `${x.name} is priced like BTC but is not bitcoin`, snapshot.discovery?.receipt);
  }
  for (const m of metrics) {
    if (m.peg_bps !== null && m.peg_bps <= -5000) flag('DEAD_PEG', m.sym, `${m.name} trades at ${Math.round(10000 + m.peg_bps) / 100}% of BTC and still carries a ${usd(m.market_cap_usd)} market cap. Found via ${m.found_by}, because it is far outside any price band`, m.receipts.quote);
  }
  for (const u of snapshot.discovery?.unpriced || []) {
    if ((u.market_cap || 0) >= 1e6) flag('UNPRICED_WITH_MCAP', u.sym, `${u.name} is in CMC's ${String(u.found_by).replace('category: ', '')} category with a ${usd(u.market_cap)} market cap but no price`, snapshot.discovery?.categories?.find(c => u.found_by?.includes(c.name))?.receipt);
  }
  const zeroHolders = [];
  for (const m of metrics) {
    if (m.market_cap_usd >= 50e6 && m.turnover_pct !== null && m.turnover_pct < 0.1) flag('MCAP_WITHOUT_TRADING', m.sym, `${usd(m.market_cap_usd)} market cap but ${usd(m.volume_24h_usd)} traded in 24h (${m.turnover_pct}%)`, m.receipts.quote);
    if (!m.market_cap_usd && ((m.volume_24h_usd || 0) >= 100_000 || (m.dex_counter_side_usd || 0) >= 100_000)) flag('MCAP_MISSING', m.sym, `CMC shows $0 market cap, yet ${usd(m.volume_24h_usd)} traded in 24h and ${usd(m.dex_counter_side_usd)} of buyers sit in its pools`, m.receipts.quote);
    if (Math.abs(m.peg_bps ?? 0) >= 100 && (m.volume_24h_usd ?? 0) < 100_000) flag('OFF_PEG_NO_VOLUME', m.sym, `Priced ${m.peg_bps} bps from BTC on ${usd(m.volume_24h_usd)} of volume: the price is not evidence of a market`, m.receipts.quote);
    // Broken: CMC's DEX price and CMC's own aggregate differ by 1.5x or more. (A dead peg
    // such as renBTC, where both prices agree far below BTC, is a DEAD_PEG, not a broken quote.)
    if (m.dex_price_usd && m.price_usd && (m.dex_price_usd / m.price_usd >= 1.5 || m.dex_price_usd / m.price_usd <= 0.67)) {
      const x = m.dex_price_usd / (snapshot.btc?.price || 1), r = m.dex_price_usd / m.price_usd;
      flag('DEX_PRICE_BROKEN', m.sym, `CMC's DEX price for ${m.sym} on ${m.dex_price_chain} is ${usd(m.dex_price_usd)} (${x.toFixed(1)}× BTC), ${r >= 1 ? `${r.toFixed(1)}×` : `${Math.round(r * 100)}% of`} CMC's own aggregate price. One of the two quotes is broken`, m.receipts.dex_price);
    } else if (m.dex_vs_cmc_bps !== null && Math.abs(m.dex_vs_cmc_bps) >= 50) {
      flag('DEX_VS_CMC', m.sym, `CMC's aggregate puts ${m.sym} ${m.peg_bps} bps from BTC; its own DEX price says ${m.dex_peg_bps} bps`, m.receipts.dex_price);
    }
    if (m.age_min !== null && m.age_min > 60) flag('STALE_PRICE', m.sym, `Price last updated ${m.age_min} min before the snapshot`, m.receipts.quote);
    if (m.dex_holders !== null && Number(m.dex_holders) === 0 && m.market_cap_usd > 1e6) zeroHolders.push(m);
  }
  const frozen = metrics.filter(m => m.supply?.frozen && m.market_cap_usd > 1e6);
  if (frozen.length) {
    const big = frozen.reduce((a, b) => (b.market_cap_usd > a.market_cap_usd ? b : a));
    flag('SUPPLY_FROZEN', frozen.map(m => m.sym).join(', '), `Circulating supply did not change on any of the last ${big.supply.days} days for ${frozen.length} tokens worth ${usd(frozen.reduce((a, m) => a + m.market_cap_usd, 0))}, including ${big.sym}. Mints and redemptions are not reaching CMC's supply data`, big.receipts.supply);
  }
  if (zeroHolders.length) {
    const big = zeroHolders.reduce((a, b) => (b.market_cap_usd > a.market_cap_usd ? b : a));
    flag('ZERO_HOLDERS', zeroHolders.map(m => m.sym).join(', '), `The DEX token endpoint reports 0 holders for ${zeroHolders.length} tokens, including ${big.sym} (${usd(big.market_cap_usd)})`, big.receipts.dex_token);
  }
  return out;
}

export function concentration(metrics) {
  const total = metrics.reduce((a, m) => a + (m.market_cap_usd || 0), 0);
  const by = new Map();
  for (const m of metrics) by.set(m.custodian, (by.get(m.custodian) || 0) + (m.market_cap_usd || 0));
  const rows = [...by.entries()].map(([custodian, v]) => ({ custodian, market_cap_usd: v, share_pct: total ? Math.round((v / total) * 1000) / 10 : 0 })).sort((a, b) => b.market_cap_usd - a.market_cap_usd);
  const hhi = Math.round(rows.reduce((a, r) => a + r.share_pct ** 2, 0));
  const byModel = new Map();
  for (const m of metrics) byModel.set(m.model_label, (byModel.get(m.model_label) || 0) + (m.market_cap_usd || 0));
  return {
    total_usd: total, custodians: rows, hhi,
    effective_custodians: hhi ? Math.round((10000 / hhi) * 10) / 10 : null,
    top3_share_pct: Math.round(rows.slice(0, 3).reduce((a, r) => a + r.share_pct, 0) * 10) / 10,
    by_model: [...byModel.entries()].map(([model, v]) => ({ model, market_cap_usd: v, share_pct: total ? Math.round((v / total) * 1000) / 10 : 0 })).sort((a, b) => b.market_cap_usd - a.market_cap_usd),
  };
}

// Where the bitcoin moved: 90-day change in circulating supply, in BTC, for tokens whose
// supply data actually moves. Tokens with frozen supply are listed, not counted.
export function flows(metrics) {
  const live = metrics.filter(m => m.supply && !m.supply.frozen && m.supply.change_btc !== null);
  const rows = live.map(m => ({ sym: m.sym, custodian: m.custodian, model_label: m.model_label, change_btc: m.supply.change_btc, change_pct: m.supply.change_pct, start_btc: m.supply.start_btc, end_btc: m.supply.end_btc, from: m.supply.from, to: m.supply.to, receipt: m.receipts.supply }))
    .filter(r => Math.abs(r.change_btc) >= 1).sort((a, b) => b.change_btc - a.change_btc);
  const by = key => { const mp = new Map(); for (const r of rows) mp.set(r[key], (mp.get(r[key]) || 0) + r.change_btc); return [...mp.entries()].map(([k, v]) => ({ [key]: k, change_btc: Math.round(v) })).sort((a, b) => b.change_btc - a.change_btc); };
  const inflow = rows.filter(r => r.change_btc > 0), outflow = rows.filter(r => r.change_btc < 0);
  return {
    rows, by_model: by('model_label'), by_custodian: by('custodian'),
    minted_btc: Math.round(inflow.reduce((a, r) => a + r.change_btc, 0)),
    redeemed_btc: Math.round(-outflow.reduce((a, r) => a + r.change_btc, 0)),
    frozen: metrics.filter(m => m.supply?.frozen).map(m => m.sym),
    from: rows[0]?.from || null, to: rows[0]?.to || null,
    days: Math.max(0, ...live.map(m => m.supply.days)),
  };
}

export function dexPressure(metrics) {
  const rows = metrics.filter(m => m.dex_activity?.swaps?.n).map(m => ({ sym: m.sym, chain: m.dex_activity.swaps.chain, buy_usd: m.dex_activity.swaps.buy_usd, sell_usd: m.dex_activity.swaps.sell_usd, total_usd: m.dex_activity.swaps.total_usd, sell_share_pct: m.dex_activity.swaps.sell_share_pct, n: m.dex_activity.swaps.n, hours: m.dex_activity.swaps.hours, liq_net_usd: m.dex_activity.liquidity?.net_usd ?? null, liq_added_usd: m.dex_activity.liquidity?.added_usd ?? null, liq_removed_usd: m.dex_activity.liquidity?.removed_usd ?? null, liq_from: m.dex_activity.liquidity?.window_from ?? null, receipt: m.receipts.swaps, liq_receipt: m.receipts.liquidity }))
    .sort((a, b) => b.total_usd - a.total_usd);
  return { rows };
}

export function headline(metrics, conc, size = DEFAULTS.size) {
  const dormant = metrics.filter(m => m.turnover_pct !== null && m.turnover_pct < 0.1);
  const dormantUsd = dormant.reduce((a, m) => a + (m.market_cap_usd || 0), 0);
  const absorb = metrics.filter(m => m.daily_exit_usd >= size);
  const dormantOff = dormant.filter(m => Math.abs(m.peg_bps ?? 0) >= 100);
  const top3 = conc.custodians.slice(0, 3).map(c => c.custodian);
  return {
    total_usd: conc.total_usd,
    tokens: metrics.length,
    top3_custodians: top3,
    top3_share_pct: conc.top3_share_pct,
    dormant_usd: dormantUsd,
    dormant_tokens: dormant.map(m => m.sym),
    absorb_count: absorb.length,
    absorb_tokens: absorb.map(m => m.sym),
    dormant_off_peg_tokens: dormantOff.map(m => m.sym),
    size,
    text: `${usd(conc.total_usd)} of on-chain "bitcoin" across ${metrics.length} tokens. ${top3.join(', ')} hold ${conc.top3_share_pct}% of it. ${usd(dormantUsd)} sits in ${dormant.length} tokens that trade under 0.1% of their value a day${dormantOff.length ? `, ${dormantOff.length} of them priced 1%+ below BTC` : ''}. Only ${absorb.length} of ${metrics.length} can absorb a ${usd(size)} sale in a day.`,
  };
}

function withFlows(h, f) {
  const cust = f.by_model.find(r => r.model_label === 'Custodial');
  const yieldR = f.by_model.find(r => r.model_label === 'Yield-bearing');
  const top = f.rows.filter(r => r.change_btc > 0).slice(0, 2).map(r => `${r.sym} +${Math.round(r.change_btc).toLocaleString('en-US')}`);
  const fmt = n => Math.round(Math.abs(n)).toLocaleString('en-US');
  if (!f.rows.length) return h;
  const flows_text = `Over the last ${f.days} days, custodial wrappers ${cust?.change_btc >= 0 ? 'grew' : 'shrank'} by ${fmt(cust?.change_btc || 0)} BTC (${top.join(', ')})${yieldR && yieldR.change_btc < 0 ? ` while yield-bearing ones lost ${fmt(yieldR.change_btc)} BTC to redemptions` : ''}.`;
  return { ...h, flows_text, text_full: `${h.text} ${flows_text}` };
}

// Everything the UI, CLI and MCP server need, from one snapshot.
export function analyze(snapshot, opts = {}) {
  const size = num(opts.size) || DEFAULTS.size;
  const chain = opts.chain || null;
  const metrics = (snapshot.tokens || []).map(t => tokenMetrics(t, snapshot.generated_at, snapshot.btc?.price));
  const board = metrics.map(m => ({ ...m, verdict: verdict(m, { size, chain }) }))
    .sort((a, b) => SEV[a.verdict.level] - SEV[b.verdict.level] || (b.market_cap_usd || 0) - (a.market_cap_usd || 0));
  const conc = concentration(metrics);
  return {
    generated_at: snapshot.generated_at,
    mode: snapshot.mode,
    btc: snapshot.btc,
    size, chain,
    headline: withFlows(headline(metrics, conc, size), flows(metrics)),
    flows: flows(metrics),
    dex_pressure: dexPressure(metrics),
    plan: snapshot.plan || null,
    concentration: conc,
    checks: dataChecks(metrics, snapshot),
    board,
    dust: snapshot.dust || [],
    chains: [...new Set(metrics.flatMap(m => m.dex_chains.map(c => c.chain)))].sort(),
    credits_used: snapshot.credits_used ?? null,
    calls: snapshot.receipts?.length ?? null,
  };
}
