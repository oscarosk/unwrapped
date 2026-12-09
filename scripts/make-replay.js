// Builds test/fixtures/replay-snapshot.json by running the real collector against
// real CoinMarketCap responses captured on 9 Dec 2026 (test/fixtures/cmc-responses/).
// Calls we did not capture answer "no data", so the replay is partial on purpose:
// it proves the pipeline, it is not a substitute for `unwrapped collect`.

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collect } from '../src/collect.js';
import { ROOT, FIXTURE, FIXTURE_RECEIPTS } from '../src/store.js';

const R = name => readFileSync(join(ROOT, 'test', 'fixtures', 'cmc-responses', `${name}.json`), 'utf8');
const EMPTY = JSON.stringify({ status: { error_code: '0', error_message: '', credit_count: 0 }, data: [] });
const REFUSED = JSON.stringify({ status: { error_code: 1006, error_message: 'Not captured in replay', credit_count: 0 }, data: null });

export function replayFetch(url) {
  const u = new URL(url);
  const p = u.pathname, q = u.searchParams;
  const addr = (q.get('address') || '').toLowerCase();
  let body = REFUSED;
  if (p === '/v2/cryptocurrency/quotes/latest' && q.get('id') === '1') body = R('btc_quote');
  else if (p === '/v1/cryptocurrency/listings/latest') body = R('listings_btc_band');
  else if (p === '/v2/cryptocurrency/info') body = R('info_discovered');
  else if (p === '/v2/cryptocurrency/ohlcv/historical' && q.get('id') === '3717') body = R('ohlcv_v2');
  else if (p === '/v2/cryptocurrency/quotes/historical' && q.get('id') === '1') body = R('rwa_style_check_btc_hist');
  else if (p === '/v1/dex/platform/list') body = R('dex_platforms');
  else if (p === '/v1/dex/token/pools') {
    if (addr === '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf') body = q.get('platform') === 'base' ? R('pools_cbbtc_base') : R('pools_cbbtc_eth');
    else if (addr === '0x18084fba666a33d37592fa2633fd49a74dd93a88') body = R('pools_tbtc_eth');
    else body = EMPTY;
  } else if (p === '/v1/dex/token/price' && addr === '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599') body = R('price_wbtc_eth');
  else if (p === '/v1/dex/token' && addr === '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599') body = R('token_wbtc_eth');
  return Promise.resolve(new Response(body, { status: body === REFUSED ? 403 : 200, headers: { 'Content-Type': 'application/json' } }));
}

export async function buildReplay({ save = true } = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = replayFetch;
  const gap = process.env.CMC_GAP_MS; process.env.CMC_GAP_MS = '0';
  try {
    if (save) rmSync(FIXTURE_RECEIPTS, { recursive: true, force: true });
    const snap = await collect({ key: 'replay-no-key', receiptsDir: save ? FIXTURE_RECEIPTS : null });
    snap.mode = 'replay';
    snap.generated_at = '2026-12-09T15:06:44.801Z';
    snap.replay_note = 'Real CoinMarketCap responses captured 9 Dec 2026 15:06 UTC, replayed through the collector. Only WBTC history and WBTC/cbBTC/tBTC DEX data were captured; run `unwrapped collect` for a full live snapshot.';
    if (save) writeFileSync(FIXTURE, JSON.stringify(snap, null, 2));
    return snap;
  } finally {
    globalThis.fetch = real;
    if (gap === undefined) delete process.env.CMC_GAP_MS; else process.env.CMC_GAP_MS = gap;
  }
}

if (process.argv[1]?.endsWith('make-replay.js')) {
  buildReplay().then(s => console.log(`replay: ${s.tokens.length} tokens, ${s.receipts.length} calls → ${FIXTURE}`));
}
