import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dailyCloses, pegSeries, pegStats, parsePools, bps } from '../src/parse.js';
import { verdict, analyze, tokenMetrics, concentration } from '../src/analyze.js';
import { classify } from '../src/collect.js';
import { buildReplay } from '../scripts/make-replay.js';

const raw = name => JSON.parse(readFileSync(new URL(`./fixtures/cmc-responses/${name}.json`, import.meta.url))).data;

test('bps: price vs reference in basis points', () => {
  assert.equal(bps(99, 100), -100);
  assert.equal(bps(100.5, 100), 50);
  assert.equal(bps(null, 100), null);
});

test('dailyCloses reads real /v2/cryptocurrency/ohlcv/historical (90 daily candles)', () => {
  const c = dailyCloses(raw('ohlcv_v2'));
  assert.equal(c.length, 90);
  assert.equal(c[0].date, '2026-09-10');
  assert.ok(c.every(r => r.close > 0));
});

test('dailyCloses reads real /v3 quotes/historical keyed by id and shifts 00:00 points to the previous day', () => {
  const c = dailyCloses(raw('qh_v3'));
  assert.equal(c.length, 90);
  assert.equal(c[0].date, '2026-09-09'); // 2026-09-10T00:00Z is the close of 09-09
});

test('OHLCV close and quotes point for the same instant line up to the same day', () => {
  const o = dailyCloses(raw('ohlcv_v2'));          // WBTC closes, 23:59:59
  const q = dailyCloses(raw('qh_v2'));             // WBTC points, 00:00 next day
  const s = pegSeries(o, q);
  assert.ok(s.length >= 88);
  assert.ok(s.every(r => Math.abs(r.bps) < 10), 'same asset, same instant: near-zero gap');
});

test('pegStats finds the worst day and counts days off peg', () => {
  const st = pegStats([{ date: 'a', bps: 10 }, { date: 'b', bps: -250 }, { date: 'c', bps: 60 }]);
  assert.equal(st.worst_bps, -250);
  assert.equal(st.worst_date, 'b');
  assert.equal(st.days_off_50, 2);
  assert.equal(st.days_off_100, 1);
});

test('parsePools uses the opposite side of the pool as available buyers (real tBTC pools)', () => {
  const pools = parsePools(raw('pools_tbtc_eth'), '0x18084fbA666a33d37592fA2633fD49a74DD93a88');
  const top = pools.find(p => p.pair === 'tBTC/WBTC' && /Uniswap v3/.test(p.dex) && p.liquidity_usd > 4e6);
  assert.ok(top, 'finds the $4.5M tBTC/WBTC pool');
  assert.equal(top.counter, 'WBTC');
  assert.ok(top.counter_side_usd < 100_000, 'only ~$64k of WBTC sits opposite $4.4M of tBTC');
  assert.equal(top.counter_is_btc_wrapper, true);
});

test('classify keeps wrappers and drops a Dow Jones derivative priced like BTC', () => {
  assert.equal(classify({ id: 1, symbol: 'BTC' }), 'btc');
  assert.equal(classify({ id: 3717, symbol: 'WBTC', name: 'Wrapped Bitcoin', slug: 'wrapped-bitcoin', tags: ['defi'] }), 'wrapper');
  assert.equal(classify({ id: 42767, symbol: 'DJIA', name: 'Dow Jones Industrial Average (Derivatives)', slug: 'dow', tags: ['tradfi-assets-derivatives'] }), 'not-btc');
});

const base = {
  sym: 'X', slug: 'wrapped-bitcoin', peg_bps: -5, volume_24h_usd: 200e6, daily_exit_usd: 20e6, dex_counter_side_usd: 50e6,
  dex_peg_bps: null, deployed_on: ['Ethereum', 'Base'], dex_chains: [{ chain: 'Ethereum', counter_side_usd: 50e6, liquidity_usd: 100e6, imbalance: 50 }],
  history: { days: 90, worst_bps: -40, worst_date: 'd', days_off_100: 0 }, custody_verified: true, model: 'custodial', yield_bearing: false,
};

test('verdict: deep, on-peg, verified custodian → ACCEPT', () => {
  assert.equal(verdict(base, { size: 1e6 }).level, 'ACCEPT');
});

test('verdict: no volume and no DEX buyers → AVOID', () => {
  const v = verdict({ ...base, volume_24h_usd: 0, daily_exit_usd: 0, dex_counter_side_usd: 0 }, { size: 1e6 });
  assert.equal(v.level, 'AVOID');
  assert.match(v.reasons[0].text, /forever/);
});

test('verdict: 1.3 days to exit → CAUTION', () => {
  assert.equal(verdict({ ...base, daily_exit_usd: 780_000 }, { size: 1e6 }).level, 'CAUTION');
});

test('verdict: chosen chain where the token is not deployed → AVOID', () => {
  assert.equal(verdict(base, { size: 1e6, chain: 'Solana' }).level, 'AVOID');
  assert.match(verdict(base, { size: 1e6, chain: 'Solana' }).reasons[0].text, /no Solana contract/);
});

test('verdict: CMC aggregate off peg but DEX price on peg → not penalised as a depeg', () => {
  const v = verdict({ ...base, peg_bps: -74, dex_peg_bps: -3 }, { size: 1e6 });
  assert.equal(v.level, 'ACCEPT');
  assert.ok(v.reasons.some(r => /not in the market/.test(r.text)));
});

test('verdict: lopsided pools are flagged', () => {
  const v = verdict({ ...base, dex_chains: [{ chain: 'Ethereum', counter_side_usd: 50e6, liquidity_usd: 5e6, imbalance: 98 }] }, { size: 1e6 });
  assert.equal(v.level, 'CAUTION');
});

test('verdict: synthetic → AVOID; yield-bearing → at least CAUTION', () => {
  assert.equal(verdict({ ...base, model: 'synthetic' }, { size: 1e6 }).level, 'AVOID');
  assert.equal(verdict({ ...base, model: 'yield', yield_bearing: true }, { size: 1e6 }).level, 'CAUTION');
});

test('concentration: shares, top-3 and HHI', () => {
  const c = concentration([{ custodian: 'A', market_cap_usd: 50, model_label: 'Custodial' }, { custodian: 'B', market_cap_usd: 30, model_label: 'Custodial' }, { custodian: 'C', market_cap_usd: 20, model_label: 'Threshold signers' }]);
  assert.equal(c.top3_share_pct, 100);
  assert.equal(c.hhi, 50 ** 2 + 30 ** 2 + 20 ** 2);
});

test('end to end: real CMC responses replayed through collect → analyze', async () => {
  const snap = await buildReplay({ save: false });
  assert.ok(snap.tokens.length >= 20, 'discovers 20+ wrappers from one listings call');
  assert.ok(!snap.tokens.some(t => t.sym === 'DJIA'), 'Dow Jones derivative excluded');
  const a = analyze(snap, { size: 1e6 });
  assert.ok(a.headline.total_usd > 15e9);
  assert.ok(a.concentration.top3_share_pct > 70);
  assert.ok(a.checks.some(c => c.code === 'SYMBOL_CLASH' && c.sym === 'XBTC'));
  assert.ok(a.checks.some(c => c.code === 'MCAP_WITHOUT_TRADING' && c.sym === 'BTCT'));
  const wbtc = a.board.find(m => m.sym === 'WBTC');
  assert.equal(wbtc.history.days, 90);
  assert.ok(Math.abs(wbtc.history.worst_bps) < 200, 'aligned history: no fake depeg');
  for (const m of a.board) for (const k of Object.values(m.receipts)) assert.ok(snap.receipts.some(r => r.id === k), `receipt ${k} exists`);
});

test('no receipt or snapshot contains an API key', async () => {
  const snap = await buildReplay({ save: false });
  assert.ok(!JSON.stringify(snap).includes('replay-no-key'));
});

test('verdict: DEX buyers that are mostly other wrappers are flagged', () => {
  const m = { ...base, dex_counter_side_usd: 1e6, dex_counter_out_of_btc_usd: 50_000 };
  const v = verdict(m, { size: 1e5 });
  assert.ok(v.reasons.some(r => /swaps one IOU for another/.test(r.text)));
  assert.equal(v.dex_out_of_btc_usd, 50_000);
});

test('dailySupply derives circulating supply in BTC from real OHLCV history', async () => {
  const { dailySupply, supplyStats } = await import('../src/parse.js');
  const s = dailySupply(raw('ohlcv_v2'));
  assert.equal(s.length, 90);
  assert.ok(s[0].btc > 100_000 && s[0].btc < 130_000, 'WBTC supply is ~116k BTC');
  const st = supplyStats(s);
  assert.equal(st.frozen, false);
  assert.equal(supplyStats(Array.from({ length: 40 }, (_, i) => ({ date: `d${i}`, btc: 100 }))).frozen, true);
});

test('flows: minted vs redeemed, frozen tokens excluded, shrinking supply cautioned', async () => {
  const { flows } = await import('../src/analyze.js');
  const mk = (sym, a, b, frozen = false, model_label = 'Custodial') => ({ sym, custodian: sym, model_label, receipts: {}, supply: { change_btc: b - a, change_pct: ((b / a) - 1) * 100, start_btc: a, end_btc: b, frozen, days: 90 } });
  const f = flows([mk('A', 100, 160), mk('B', 100, 90, false, 'Yield-bearing'), mk('C', 50, 50, true)]);
  assert.equal(f.minted_btc, 60);
  assert.equal(f.redeemed_btc, 10);
  assert.deepEqual(f.frozen, ['C']);
  const v = verdict({ ...base, supply: { frozen: false, change_pct: -9.1, change_btc: -584, days: 90 } }, { size: 1e5 });
  assert.ok(v.reasons.some(r => /holders are redeeming/.test(r.text)));
});

test('watch: alerts on depeg, slow exit and redemptions, and uses the DEX price when the aggregate is the outlier', async () => {
  const { alerts } = await import('../src/watch.js');
  const a = { size: 1e6, chain: null, board: [
    { sym: 'OK', slug: 'ok', peg_bps: -5, dex_peg_bps: -3, price_usd: 49975, dex_price_usd: 49985, verdict: { exit_days: 0.1, dex_depth_usd: 5e7 }, supply: { frozen: false, change_pct: 2 } },
    { sym: 'AGG', slug: 'agg', peg_bps: -186, dex_peg_bps: -17, price_usd: 49000, dex_price_usd: 49830, verdict: { exit_days: 0.5, dex_depth_usd: 5e7 }, supply: null },
    { sym: 'BAD', slug: 'bad', peg_bps: -430, dex_peg_bps: -222, price_usd: 47850, dex_price_usd: 48870, verdict: { exit_days: null, dex_depth_usd: 0 }, supply: { frozen: false, change_pct: -9.1, days: 90 } },
  ] };
  const list = alerts(a, { maxDepeg: 50, maxExitDays: 1 });
  assert.deepEqual(list.map(x => `${x.sym}:${x.kind}`), ['BAD:depeg', 'BAD:exit', 'BAD:redemptions']);
});

test('summariseSwaps: real CMC swap rows, side taken from our token even when it is t1', async () => {
  const { summariseSwaps, summariseLiquidity } = await import('../src/collect.js');
  const me = '0x18084fba666a33d37592fa2633fd49a74dd93a88';
  const rows = [
    { ts: '1796832179000', tp: 'sell', t0a: me, t1a: '0xc02a', v: 1.51 },
    { ts: '1796831879000', tp: 'buy', t0a: me, t1a: '0x2260', v: 9859.68 },
    { ts: '1796831000000', tp: 'buy', t0a: '0x2260', t1a: me, v: 500 }, // our token is t1: a buy of t0 is a sell of ours
  ];
  const s = summariseSwaps(rows, me, 'r1', 'Ethereum');
  assert.equal(s.buy_n, 1); assert.equal(s.sell_n, 2);
  assert.equal(s.sell_usd, 502); assert.equal(s.buy_usd, 9860);
  const l = summariseLiquidity([{ ts: '1796827475000', tp: 'add', tu: 16215.22 }, { ts: '1796827475000', tp: 'remove', tu: -454.2 }], 'r2', 'Ethereum');
  assert.equal(l.added_usd, 16215); assert.equal(l.removed_usd, 454); assert.equal(l.net_usd, 15761);
});

test('verdict and checks: dead peg, selling pressure, liquidity pulled', () => {
  const dead = verdict({ ...base, peg_bps: -8556 }, { size: 1e5 });
  assert.equal(dead.level, 'AVOID');
  assert.match(dead.reasons.find(r => r.level === 'AVOID').text, /peg is gone/);
  const sold = verdict({ ...base, volume_24h_usd: 5e6, dex_chains: [{ chain: 'Ethereum', counter_side_usd: 3e6, liquidity_usd: 6e6, imbalance: 50 }], dex_activity: { swaps: { n: 40, buy_usd: 0.18e6, sell_usd: 0.82e6, total_usd: 1e6, sell_share_pct: 82, chain: 'Ethereum', hours: 24 }, liquidity: { removed_usd: 3e6, net_usd: -2.5e6, chain: 'Ethereum', window_from: '2026-12-02T00:00:00Z' } } }, { size: 1e5 });
  assert.ok(sold.reasons.some(r => /82% of \$1.0M DEX volume/.test(r.text)));
  const noise = verdict({ ...base, volume_24h_usd: 456e6, dex_activity: { swaps: { n: 100, buy_usd: 0.93e6, sell_usd: 6.16e6, total_usd: 7.09e6, sell_share_pct: 87, chain: 'Ethereum', hours: 2 } } }, { size: 1e5 });
  assert.ok(!noise.reasons.some(r => /was selling/.test(r.text)), 'a 2h sell burst worth 1% of daily volume is noise');
  assert.ok(sold.reasons.some(r => /liquidity pulled/.test(r.text)));
});

test('supplyStats rejects a series that cannot be BTC (governance token priced in cents)', async () => {
  const { supplyStats } = await import('../src/parse.js');
  assert.equal(supplyStats([{ date: 'a', btc: 1e6 }, { date: 'b', btc: 4.8e7 }]), null);
});
