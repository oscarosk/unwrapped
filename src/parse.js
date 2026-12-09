// Defensive parsers for CoinMarketCap response shapes.
// Several endpoints return slightly different shapes between versions, so each
// parser accepts the variants we have seen and returns plain numbers.

export const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export const bps = (price, ref) => (num(price) && num(ref) ? Math.round((price / ref - 1) * 10000 * 10) / 10 : null);

const day = t => (t ? new Date(typeof t === 'number' && t < 1e12 ? t * 1000 : t).toISOString().slice(0, 10) : null);

// Accepts /v1|v2 ohlcv/historical, /v1|v2|v3 quotes/historical data payloads,
// keyed by id or not. Returns [{date, close}] sorted by date, one row per day.
export function dailyCloses(data) {
  if (!data) return [];
  let node = data;
  if (!Array.isArray(node) && !node.quotes) {
    const first = Object.values(node)[0];
    node = Array.isArray(first) ? first[0] : first;
  }
  const quotes = Array.isArray(node) ? node : node?.quotes || [];
  const byDay = new Map();
  for (const q of quotes) {
    const usd = q?.quote?.USD || (Array.isArray(q?.quote) ? q.quote[0] : q?.quote) || q;
    const close = num(usd?.close ?? usd?.price);
    let t = q.time_close || q.timestamp || usd?.timestamp || q.time_open;
    // quotes/historical stamps a daily point at 00:00:00 of day D: that price is the
    // close of day D-1. Shift it, so OHLCV closes and quote points line up by day.
    if (!q.time_close && usd?.close === undefined && typeof t === 'string' && /T00:00:00(\.000)?Z$/.test(t)) {
      t = new Date(new Date(t).getTime() - 1000).toISOString();
    }
    const d = day(t);
    if (d && close) byDay.set(d, close);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, close]) => ({ date, close }));
}

// Peg of a token against BTC, per day, in basis points.
export function pegSeries(tokenCloses, btcCloses) {
  const btc = new Map(btcCloses.map(r => [r.date, r.close]));
  return tokenCloses.filter(r => btc.has(r.date)).map(r => ({ date: r.date, bps: bps(r.close, btc.get(r.date)) }));
}

export function pegStats(series) {
  if (!series.length) return null;
  const vals = series.map(s => s.bps);
  const worst = series.reduce((w, s) => (Math.abs(s.bps) > Math.abs(w.bps) ? s : w), series[0]);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return {
    days: series.length,
    from: series[0].date,
    to: series[series.length - 1].date,
    mean_bps: Math.round(mean * 10) / 10,
    worst_bps: worst.bps,
    worst_date: worst.date,
    days_off_50: vals.filter(v => Math.abs(v) >= 50).length,
    days_off_100: vals.filter(v => Math.abs(v) >= 100).length,
  };
}

// /v1/dex/token/pools → normalised pools from the point of view of `address`.
// Exit within ~1%: for a constant-product pool, selling an amount worth about 1% of the
// opposite reserve moves the price about 1%. This is an approximation (concentrated
// liquidity can be deeper or shallower near the price) and is labelled as such in the UI.
export function parsePools(data, address, btcLikeSymbols = new Set()) {
  const rows = Array.isArray(data) ? data : [];
  const me = String(address || '').toLowerCase();
  return rows.map(p => {
    const t0 = p.t0 || {}, t1 = p.t1 || {};
    const mine0 = String(t0.addr || '').toLowerCase() === me;
    const mine1 = String(t1.addr || '').toLowerCase() === me;
    const other = mine0 ? t1 : mine1 ? t0 : (String(t0.sym || '').toUpperCase().includes('BTC') ? t1 : t0);
    const total = num(p.liqUsd) || 0;
    const otherUsd = num(other.liqUsd) ?? total / 2;
    const otherSym = other.sym || '?';
    return {
      pool: p.addr,
      dex: p.exn || (p.exid != null ? `DEX #${p.exid}` : 'Unknown DEX'),
      pair: `${t0.sym || '?'}/${t1.sym || '?'}`,
      counter: otherSym,
      counter_is_btc_wrapper: btcLikeSymbols.has(String(otherSym).toUpperCase()) || /btc/i.test(otherSym),
      liquidity_usd: Math.round(total),
      counter_side_usd: Math.round(otherUsd),
      exit_1pct_usd: Math.round(otherUsd * 0.01),
      volume_24h_usd: num(p.v24) != null ? Math.round(num(p.v24)) : null,
      created: p.pubAt ? day(num(p.pubAt) ?? p.pubAt) : null,
    };
  }).filter(p => p.liquidity_usd > 0).sort((a, b) => b.liquidity_usd - a.liquidity_usd);
}

// Circulating supply per day, in BTC units, from the same OHLCV / quotes history
// (market_cap / close). Lets us see minting and redemption without extra calls.
export function dailySupply(data) {
  if (!data) return [];
  let node = data;
  if (!Array.isArray(node) && !node.quotes) { const first = Object.values(node)[0]; node = Array.isArray(first) ? first[0] : first; }
  const quotes = Array.isArray(node) ? node : node?.quotes || [];
  const byDay = new Map();
  for (const q of quotes) {
    const usd = q?.quote?.USD || q?.quote || {};
    const px = num(usd.close ?? usd.price), mc = num(usd.market_cap);
    if (!px || !mc) continue;
    let t = q.time_close || q.timestamp || usd.timestamp;
    if (!q.time_close && usd.close === undefined && typeof t === 'string' && /T00:00:00(\.000)?Z$/.test(t)) t = new Date(new Date(t).getTime() - 1000).toISOString();
    byDay.set(String(t).slice(0, 10), Math.round((mc / px) * 100) / 100);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, btc]) => ({ date, btc }));
}

export function supplyStats(series) {
  if (!series || series.length < 2) return null;
  // More than 21M "BTC" means the token isn't priced like BTC: not a usable supply series
  if (series.some(s => s.btc > 21_000_000)) return null;
  const a = series[0], b = series[series.length - 1];
  const vals = series.map(s => s.btc), hi = Math.max(...vals), lo = Math.min(...vals);
  return {
    from: a.date, to: b.date, days: series.length,
    start_btc: a.btc, end_btc: b.btc,
    change_btc: Math.round((b.btc - a.btc) * 100) / 100,
    change_pct: a.btc ? Math.round(((b.btc / a.btc) - 1) * 1000) / 10 : null,
    // "frozen": the supply never moved by more than 0.01% across the whole window
    frozen: series.length >= 30 && lo > 0 && (hi - lo) / lo < 0.0001,
  };
}
