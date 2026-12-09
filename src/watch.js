// Alerts for risk teams. Compares the snapshot against your thresholds and prints
// (and optionally posts) what breached. Exit code 2 when anything breached, so it can
// gate a cron job or CI step.
//
//   unwrapped watch --tokens WBTC,cbBTC,tBTC --max-depeg 50 --max-exit-days 1 --size 1000000
//   unwrapped watch --collect --webhook https://hooks.slack.com/...   (fresh data first)

import { analyze, usd } from './analyze.js';

export function alerts(a, { tokens = null, maxDepeg = 50, maxExitDays = 1, minDexUsd = 0, maxRedeemPct = 5 } = {}) {
  const want = tokens ? new Set(tokens.map(t => t.toLowerCase())) : null;
  const out = [];
  for (const m of a.board) {
    if (want && !want.has(m.sym.toLowerCase()) && !want.has(m.slug)) continue;
    const peg = m.dex_peg_bps !== null && Math.abs(m.dex_peg_bps) < 1000 && m.price_usd && m.dex_price_usd && m.dex_price_usd / m.price_usd < 1.5 && m.dex_price_usd / m.price_usd > 0.67 ? Math.min(Math.abs(m.peg_bps ?? 0), Math.abs(m.dex_peg_bps)) : Math.abs(m.peg_bps ?? 0);
    if (peg > maxDepeg) out.push({ sym: m.sym, kind: 'depeg', text: `${m.sym} is ${m.peg_bps} bps from BTC (CMC aggregate)${m.dex_peg_bps !== null ? `, ${m.dex_peg_bps} bps on DEX` : ''}; limit ${maxDepeg}` });
    const d = m.verdict.exit_days;
    if (d === null || d > maxExitDays) out.push({ sym: m.sym, kind: 'exit', text: `${m.sym}: selling ${usd(a.size)} takes ${d === null ? 'forever' : d > 365 ? 'over a year' : d < 1 ? `${Math.max(1, Math.round(d * 24))}h` : `${d.toFixed(1)} days`} at 10% of daily volume; limit ${maxExitDays}` });
    if (minDexUsd && m.verdict.dex_depth_usd < minDexUsd) out.push({ sym: m.sym, kind: 'dex', text: `${m.sym}: ${usd(m.verdict.dex_depth_usd)} of DEX buyers${a.chain ? ` on ${a.chain}` : ''}; limit ${usd(minDexUsd)}` });
    if (m.supply && !m.supply.frozen && m.supply.change_pct <= -maxRedeemPct) out.push({ sym: m.sym, kind: 'redemptions', text: `${m.sym}: supply down ${Math.abs(m.supply.change_pct)}% in ${m.supply.days} days; limit ${maxRedeemPct}%` });
  }
  return out;
}

export async function postWebhook(url, a, list) {
  const lines = list.map(x => `• ${x.text}`).join('\n');
  const text = `Unwrapped: ${list.length} alert${list.length === 1 ? '' : 's'} (snapshot ${a.generated_at})\n${lines}`;
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, content: text.slice(0, 1900) }) });
  return res.status;
}

export { analyze };
