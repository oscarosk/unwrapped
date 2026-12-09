#!/usr/bin/env node
// unwrapped: which bitcoin is actually bitcoin?
//
//   unwrapped collect                     capture a fresh snapshot from CoinMarketCap (needs CMC_API_KEY)
//   unwrapped serve [--port 8787] [--live 10]   dashboard; --live re-collects every N min (needs CMC_API_KEY)
//   unwrapped verdict [--size 1000000] [--chain Base]   ranked verdicts in the terminal
//   unwrapped headline [--size 1000000]  the one-paragraph finding
//   unwrapped json [--size ...] [--chain ...]           full analysis as JSON
//   unwrapped watch [--tokens WBTC,cbBTC] [--max-depeg 50] [--max-exit-days 1] [--min-dex 0]
//                   [--max-redeem-pct 5] [--webhook URL] [--collect]   alerts; exit code 2 on breach

import { collect } from '../src/collect.js';
import { analyze, usd } from '../src/analyze.js';
import { loadSnapshot, collectAndSave } from '../src/store.js';

const [cmd = 'help', ...rest] = process.argv.slice(2);
const arg = (name, def) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : def; };

async function main() {
  if (cmd === 'collect') {
    const key = process.env.CMC_API_KEY;
    if (!key) { console.error('Set CMC_API_KEY first.\n  macOS/Linux: CMC_API_KEY=xxx node bin/unwrapped.js collect\n  PowerShell:  $env:CMC_API_KEY="xxx"; node bin/unwrapped.js collect'); process.exit(1); }
    const t0 = Date.now();
    const snap = await collectAndSave(collect, key, m => process.stderr.write(`  ${m}\n`));
    const a = analyze(snap);
    console.log(`\nSnapshot saved: data/snapshot.json (${snap.receipts.length} calls, ${snap.credits_used} credits, ${Math.round((Date.now() - t0) / 1000)}s)`);
    console.log(`Raw responses: data/receipts/ (${snap.receipts.length} files, no key inside)`);
    console.log(`DEX platforms resolved: ${JSON.stringify(snap.dex_platforms_resolved)}`);
    console.log(`\n${a.headline.text_full || a.headline.text}\n`);
    return;
  }
  if (cmd === 'serve') {
    const { start } = await import('../src/server.js');
    start(Number(arg('port', process.env.PORT || 8787)), Number(arg('live', 0)));
    return;
  }
  if (cmd === 'watch') {
    const { alerts, postWebhook } = await import('../src/watch.js');
    if (rest.includes('--collect')) {
      const key = process.env.CMC_API_KEY; if (!key) { console.error('--collect needs CMC_API_KEY'); process.exit(1); }
      await collectAndSave(collect, key);
    }
    const { snapshot } = loadSnapshot();
    const a = analyze(snapshot, { size: arg('size'), chain: arg('chain') });
    const list = alerts(a, { tokens: arg('tokens') ? arg('tokens').split(',') : null, maxDepeg: Number(arg('max-depeg', 50)), maxExitDays: Number(arg('max-exit-days', 1)), minDexUsd: Number(arg('min-dex', 0)), maxRedeemPct: Number(arg('max-redeem-pct', 5)) });
    console.log(list.length ? `${list.length} alert(s), snapshot ${a.generated_at}:\n${list.map(x => `  [${x.kind}] ${x.text}`).join('\n')}` : `No alerts. Snapshot ${a.generated_at}.`);
    const hook = arg('webhook') || process.env.UNWRAPPED_WEBHOOK;
    if (hook && list.length) console.log(`webhook: HTTP ${await postWebhook(hook, a, list)}`);
    process.exit(list.length ? 2 : 0);
  }
  const { snapshot, source } = loadSnapshot();
  const a = analyze(snapshot, { size: arg('size'), chain: arg('chain') });
  if (cmd === 'headline') { console.log(a.headline.text_full || a.headline.text); return; }
  if (cmd === 'json') { console.log(JSON.stringify(a, null, 2)); return; }
  if (cmd === 'verdict') {
    console.log(`Unwrapped · snapshot ${a.generated_at} (${source})${a.mode !== 'live' ? `  [${a.mode.toUpperCase()}]` : ''}`);
    console.log(`Position ${usd(a.size)}${a.chain ? ` on ${a.chain}` : ', any chain'} · BTC ${usd(a.btc.price)}\n`);
    const pad = (s, n) => String(s ?? '').padEnd(n).slice(0, n);
    console.log(pad('VERDICT', 9) + pad('TOKEN', 10) + pad('CUSTODY', 26) + pad('PEG bps', 9) + pad('MCAP', 9) + pad('EXIT', 9) + pad('DEX BUY', 9) + 'WHY');
    for (const m of a.board) {
      const why = m.verdict.reasons.filter(r => r.level === m.verdict.level)[0]?.text || '';
      const d = m.verdict.exit_days;
      console.log(pad(m.verdict.level, 9) + pad(m.sym, 10) + pad(m.custodian, 25) + ' ' + pad(m.peg_bps, 9) + pad(usd(m.market_cap_usd), 9) + pad(d === null ? 'never' : d > 30 ? '>30d' : d < 1 ? `${Math.max(1, Math.round(d * 24))}h` : `${d}d`, 9) + pad(usd(m.verdict.dex_depth_usd), 9) + why);
    }
    console.log(`\n${a.headline.text_full || a.headline.text}`);
    if (a.checks.length) console.log(`\n${a.checks.length} data checks flagged. Run "unwrapped json" or open the dashboard for details.`);
    return;
  }
  console.log(`unwrapped: which bitcoin is actually bitcoin?

  collect                            capture a snapshot from CoinMarketCap (needs CMC_API_KEY)
  serve [--port 8787] [--live 10]    dashboard at http://localhost:8787 (--live needs CMC_API_KEY)
  verdict [--size 1000000] [--chain Base]
  headline [--size 1000000]
  json [--size ...] [--chain ...]
  watch [--tokens WBTC,cbBTC] [--max-depeg 50] [--max-exit-days 1] [--min-dex 0] [--max-redeem-pct 5] [--webhook URL] [--collect]`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
