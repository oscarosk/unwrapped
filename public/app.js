// Unwrapped dashboard. Works two ways:
//  1. served by `unwrapped serve` → reads /api/analysis and /api/receipt/:id
//  2. as a static site (dist/, e.g. GitHub Pages) → loads snapshot.json and runs the
//     same analysis code in the browser, receipts from receipts/<id>.json

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => {
  if (n === null || n === undefined || Number.isNaN(n)) return 'n/a';
  const a = Math.abs(n);
  const sg = n < 0 ? '-' : '';
  if (a >= 1e9) return `${sg}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sg}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sg}$${Math.round(a / 1e3)}k`;
  return `${sg}$${Math.round(a)}`;
};
const bpsTxt = b => (b === null || b === undefined ? 'n/a' : `${b > 0 ? '+' : ''}${b} bps`);
const ICON = { ACCEPT: '✓', CAUTION: '!', AVOID: '✕' };
const chip = l => `<span class="chip ${l}">${ICON[l]} ${l}</span>`;
const daysTxt = d => (d === null || d === undefined ? 'never' : d > 365 ? '> 1 year' : d > 30 ? `${Math.round(d)} days` : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${d.toFixed(1)} days`);

let STATIC = null; // { snapshot, analyze }
// The GitHub Pages build marks itself static, so it skips the local-server API and loads the snapshot straight away.
const IS_STATIC = !!document.querySelector('meta[name="unwrapped-static"]');
let A = null;      // current analysis
let selected = null;
let lastShown = null;
let sortKey = 'verdict', sortDir = 1;
const LEVEL = { ACCEPT: 0, CAUTION: 1, AVOID: 2 };
const SORT = {
  verdict: m => LEVEL[m.verdict.level] * 1e15 - (m.market_cap_usd || 0),
  sym: m => m.sym.toLowerCase(), custodian: m => m.custodian.toLowerCase(),
  peg: m => Math.abs(m.peg_bps ?? 0), worst: m => (m.history ? Math.abs(m.history.worst_bps) : -1),
  mcap: m => -(m.market_cap_usd || 0), turnover: m => -(m.turnover_pct ?? -1),
  exit: m => m.verdict.exit_days ?? Infinity, dex: m => -(m.verdict.dex_depth_usd || 0),
};
const CHECK_LABEL = {
  DEAD_PEG: ['Dead pegs', 'Still listed with a market cap, trading far below BTC.'],
  UNPRICED_WITH_MCAP: ['Market cap but no price', 'In a CMC category with a market cap, but no price.'],
  DEX_PRICE_BROKEN: ['Broken DEX quotes', 'CMC\'s DEX price for a wrapped BTC is a multiple of BTC.'],
  DEX_VS_CMC: ['Aggregate vs DEX price', 'CMC\'s aggregate and its own DEX price disagree by 50+ bps.'],
  OFF_PEG_NO_VOLUME: ['Off-peg prices on no volume', 'A price far from BTC with almost no trading is not a market.'],
  MCAP_WITHOUT_TRADING: ['Market cap without trading', 'Large market cap, under 0.1% of it traded in 24h.'],
  MCAP_MISSING: ['Missing market cap', 'CMC shows $0 market cap for a token that trades.'],
  SUPPLY_FROZEN: ['Frozen supply', 'Circulating supply on CMC did not move for 90 days.'],
  SYMBOL_CLASH: ['Two assets, one symbol', 'Tools keyed on symbols will mix these up.'],
  NOT_BTC_IN_BAND: ['Priced like BTC, not BTC', 'Excluded from the board, with the reason.'],
  ZERO_HOLDERS: ['Zero holders', 'The DEX token endpoint returns 0 holders.'],
  STALE_PRICE: ['Stale prices', 'Last updated over an hour before the snapshot.'],
};
const params = new URLSearchParams(location.search);


async function load(size, chain) {
  if (!STATIC && !IS_STATIC) {
    try {
      const r = await fetch(`/api/analysis?size=${size}&chain=${encodeURIComponent(chain || '')}`);
      if (r.ok) return r.json();
    } catch {}
  }
  if (!STATIC) {
    const [snapshot, mod] = await Promise.all([fetch('./snapshot.json').then(r => r.json()), import('./lib/analyze.js')]);
    STATIC = { snapshot, analyze: mod.analyze };
  }
  return { source: 'snapshot.json', ...STATIC.analyze(STATIC.snapshot, { size, chain: chain || null }) };
}

async function receipt(id) {
  if (!STATIC && !IS_STATIC) {
    try { const r = await fetch(`/api/receipt/${id}`); if (r.ok) return r.json(); } catch {}
  }
  const meta = (STATIC?.snapshot.receipts || []).find(r => r.id === id);
  let body = null;
  try { body = await fetch(`./receipts/${id}.json`).then(r => r.json()); } catch {}
  return { receipt: meta, body };
}

const rc = (id, label = 'receipt') => (id ? `<a class="rc" data-rc="${esc(id)}" tabindex="0">${label}</a>` : '');

function render() {
  const a = A;
  const live = a.live?.enabled;
  $('#refresh').hidden = !live;
  $('#refresh').textContent = a.live?.running ? 'Refreshing…' : 'Refresh from CMC';
  $('#meta').innerHTML = `${live ? `<span class="live-dot"></span>Live${a.live.every_min ? ` · every ${a.live.every_min} min` : ''} · ` : ''}Snapshot ${esc(new Date(a.generated_at).toUTCString())}${a.live?.error ? ` · <span class="neg">refresh failed: ${esc(a.live.error)}</span>` : ''}<br>BTC ${usd(a.btc.price)} ${rc(a.btc.receipt)} · ${a.calls ?? '?'} CMC calls · ${a.credits_used ?? '?'} credits`;
  const banner = $('#mode-banner');
  if (a.mode !== 'live') { banner.hidden = false; banner.textContent = a.mode === 'replay' ? 'Replay: real CoinMarketCap responses captured 9 Dec 2026, run through the collector. Only part of the DEX and history data was captured, so many tokens show no pools. Run "unwrapped collect" for a full live snapshot.' : `Mode: ${a.mode}`; }
  else banner.hidden = true;

  const h = a.headline;
  $('#h-total').textContent = usd(h.total_usd);
  $('#h-text').textContent = h.text;
  $('#h-flows').textContent = h.flows_text || '';
  $('#t-tokens').textContent = h.tokens;
  $('#t-top3').textContent = `${h.top3_share_pct}%`;
  $('#t-eff').textContent = a.concentration.effective_custodians ?? 'n/a';
  $('#t-dormant').textContent = usd(h.dormant_usd);
  $('#t-absorb').textContent = `${h.absorb_count} of ${h.tokens}`;

  const sel = $('#chain');
  if (sel.options.length <= 1) for (const c of a.chains) sel.insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`);

  if (a.chain && sel.value !== a.chain) sel.value = a.chain;
  renderAnswer(a);
  const q = $('#q').value.trim().toLowerCase();
  const key = SORT[sortKey] || SORT.verdict;
  const rows = a.board.filter(m => !q || `${m.sym} ${m.name} ${m.custodian} ${m.model_label}`.toLowerCase().includes(q))
    .slice().sort((x, y) => { const p = key(x), r = key(y); return (p < r ? -1 : p > r ? 1 : 0) * sortDir; });
  document.querySelectorAll('#board th[data-k]').forEach(th => th.setAttribute('aria-sort', th.dataset.k === sortKey ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'));
  $('#board tbody').innerHTML = rows.map(m => {
    const main = m.verdict.reasons.find(r => r.level === m.verdict.level)?.text || '';
    return `<tr data-id="${m.id}" tabindex="0" class="${selected === m.id ? 'sel' : ''}">
      <td>${chip(m.verdict.level)}</td>
      <td class="tok">${esc(m.sym)}<small>${esc(m.name)}</small>${m.found_by && m.found_by !== 'price-band' ? `<small class="pill" title="Not priced near BTC: found through CMC's category">via category</small>` : ''}</td>
      <td>${esc(m.custodian)}<small class="pill">${esc(m.model_label)}</small></td>
      <td class="n ${Math.abs(m.peg_bps) >= 100 ? 'neg' : ''}">${bpsTxt(m.peg_bps)}</td>
      <td class="n ${m.history && Math.abs(m.history.worst_bps) >= 100 ? 'neg' : ''}">${m.history ? bpsTxt(m.history.worst_bps) : '<span class="muted">no data</span>'}</td>
      <td class="n">${usd(m.market_cap_usd)}</td>
      <td class="n">${m.turnover_pct === null ? 'n/a' : `${m.turnover_pct}%`}</td>
      <td class="n">${daysTxt(m.verdict.exit_days)}</td>
      <td class="n">${usd(m.verdict.dex_depth_usd)}${m.verdict.dex_depth_usd > 0 ? `<span class="sub">${Math.round((m.verdict.dex_out_of_btc_usd / m.verdict.dex_depth_usd) * 100)}% not a wrapper</span>` : ''}</td>
      <td class="why">${esc(main)}</td></tr>`;
  }).join('') || `<tr><td colspan="10" class="empty">No token matches "${esc(q)}"</td></tr>`;

  $('#dust-sum').textContent = `Also priced like BTC, too small to rank (${a.dust.length})`;
  $('#dust-list').textContent = a.dust.map(d => `${d.sym} (${d.name}, ${usd(d.mcap)} cap, ${usd(d.vol24)} vol)`).join(' · ') || 'None';

  const conc = a.concentration;
  const max = Math.max(...conc.custodians.map(c => c.share_pct), 1);
  $('#conc').innerHTML = `<div class="bars" role="table" aria-label="Custodian share">${conc.custodians.slice(0, 10).map(c => `
    <div class="bar-row" role="row" data-tip="${esc(c.custodian)}: ${usd(c.market_cap_usd)} (${c.share_pct}%)"><span class="lab" role="cell">${esc(c.custodian)}</span><div class="bar-track"><div class="bar-fill" style="width:${(c.share_pct / max) * 100}%"></div></div><span class="val" role="cell">${c.share_pct}%</span></div>`).join('')}</div>`;
  $('#models').innerHTML = `By model: ${conc.by_model.filter(m => m.share_pct > 0).map(m => `${esc(m.model)} ${m.share_pct}%`).join(' · ')}. HHI ${conc.hhi} (≈ ${conc.effective_custodians} equal-sized custodians).`;

  const f = a.flows;
  if (f && f.rows.length) {
    const mx = Math.max(...f.rows.map(r => Math.abs(r.change_btc)));
    const fmt = n => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
    $('#flows-sub').textContent = `Change in circulating supply, ${f.from} to ${f.to}, in BTC. Derived from the same CMC history calls, no extra credits.`;
    $('#flows').innerHTML = `<div class="flow-axis"><span></span><span>redeemed</span><span>minted</span><span></span></div>` + f.rows.map(r => {
      const w = `${(Math.abs(r.change_btc) / mx) * 100}%`;
      return `<div class="flow-row" data-tip="${esc(r.sym)} (${esc(r.custodian)}): ${Math.round(r.start_btc).toLocaleString('en-US')} → ${Math.round(r.end_btc).toLocaleString('en-US')} BTC (${r.change_pct > 0 ? '+' : ''}${r.change_pct}%)"><span class="lab">${esc(r.sym)}</span><div class="l">${r.change_btc < 0 ? `<div class="neg" style="width:${w}"></div>` : ''}</div><div class="r">${r.change_btc > 0 ? `<div class="pos" style="width:${w}"></div>` : ''}</div><span class="val">${fmt(r.change_btc)} BTC ${rc(r.receipt, '↗')}</span></div>`;
    }).join('');
    $('#flows-note').innerHTML = `Minted ${f.minted_btc.toLocaleString('en-US')} BTC, redeemed ${f.redeemed_btc.toLocaleString('en-US')} BTC. By model: ${f.by_model.map(r => `${esc(r.model_label)} ${fmt(r.change_btc)}`).join(' · ')}.${f.frozen.length ? ` Not shown: ${esc(f.frozen.join(', '))}, whose supply on CMC never moved (see data checks).` : ''}`;
  } else { $('#flows').innerHTML = '<div class="empty">No supply history in this snapshot.</div>'; $('#flows-note').textContent = ''; }

  const pr = a.dex_pressure?.rows || [];
  $('#pressure-card').hidden = !pr.length;
  if (pr.length) {
    $('#pressure tbody').innerHTML = pr.map(r => {
      const b = r.total_usd ? (r.buy_usd / r.total_usd) * 100 : 0;
      return `<tr><td class="tok">${esc(r.sym)}</td><td>${esc(r.chain)}</td><td class="n">${r.n}<span class="sub">last ${r.hours ?? '?'}h ${rc(r.receipt, '↗')}</span></td><td class="n">${usd(r.buy_usd)}</td><td class="n">${usd(r.sell_usd)}</td>
        <td><div class="share" data-tip="${esc(r.sym)}: ${Math.round(b)}% bought, ${r.sell_share_pct}% sold"><div class="b" style="width:${b}%"></div><div class="s" style="flex:1"></div></div><div class="share-lab"><span>buy ${Math.round(b)}%</span><span>sell ${r.sell_share_pct ?? 0}%</span></div></td>
        <td class="n ${r.liq_net_usd < 0 ? 'neg' : ''}">${r.liq_net_usd === null ? 'n/a' : `${r.liq_net_usd > 0 ? '+' : ''}${usd(r.liq_net_usd)}`}<span class="sub">+${usd(r.liq_added_usd)} / −${usd(r.liq_removed_usd)} ${rc(r.liq_receipt, '↗')}</span></td></tr>`;
    }).join('');
  }

  const groups = new Map();
  for (const c of a.checks) groups.set(c.code, [...(groups.get(c.code) || []), c]);
  const order = Object.keys(CHECK_LABEL);
  $('#checks-sub').textContent = `${a.checks.length} findings in ${groups.size} kinds. Each links to the API response that shows it.`;
  $('#checks').innerHTML = [...groups.entries()].sort(([x], [y]) => order.indexOf(x) - order.indexOf(y)).map(([code, list], i) => {
    const [label, what] = CHECK_LABEL[code] || [code, ''];
    return `<details ${i < 2 ? 'open' : ''}><summary><span>${esc(label)}</span><span class="count">${list.length}</span></summary><div class="what">${esc(what)} <code>${esc(code)}</code></div>
      <ul>${list.map(c => `<li><b>${esc(c.sym)}</b>: ${esc(c.text)} ${rc(c.receipt, 'see the response')}</li>`).join('')}</ul></details>`;
  }).join('') || '<p>No disagreements found.</p>';
  syncUrl();

  if (selected) renderDetail(a.board.find(m => m.id === selected));
}

function renderDetail(m) {
  const d = $('#detail');
  if (!m) { d.hidden = true; return; }
  d.hidden = false;
  $('#d-title').innerHTML = `${esc(m.sym)} · ${esc(m.name)} ${chip(m.verdict.level)}`;
  $('#d-sub').textContent = `For a ${usd(A.size)} position${A.chain ? ` on ${A.chain}` : ', any chain'}. Deployed on ${m.deployed_on.length} chain(s): ${m.deployed_on.slice(0, 10).join(', ')}${m.deployed_on.length > 10 ? '…' : ''}`;
  $('#d-reasons').innerHTML = m.verdict.reasons.map(r => `<li>${chip(r.level)}<span>${esc(r.text)}</span></li>`).join('');
  $('#d-custody').innerHTML = `<b>${esc(m.custodian)}</b> · ${esc(m.model_label)}. ${esc(m.custody_note)}${m.custody_source ? ` · <a class="rc" href="${esc(m.custody_source)}" target="_blank" rel="noopener">issuer docs</a>` : ''} <span class="muted">(curated, not CMC data)</span>`;
  const f = [
    ['Price', `${usd(m.price_usd)} · ${bpsTxt(m.peg_bps)} vs BTC`, m.receipts.quote],
    ['CMC DEX price', m.dex_price_usd ? `${usd(m.dex_price_usd)} on ${esc(m.dex_price_chain)} · ${bpsTxt(m.dex_peg_bps)} vs BTC` : 'n/a', m.receipts.dex_price],
    ['Market cap / 24h volume', `${usd(m.market_cap_usd)} / ${usd(m.volume_24h_usd)} (${m.turnover_pct}% turnover)`, m.receipts.quote],
    ['Sellable per day at 10% of volume', usd(m.daily_exit_usd), m.receipts.quote],
    ['DEX counter-side liquidity', usd(m.dex_counter_side_usd), m.dex_chains[0]?.receipt],
    ['90-day peg', m.history ? `mean ${bpsTxt(m.history.mean_bps)}, worst ${bpsTxt(m.history.worst_bps)} on ${m.history.worst_date}, ${m.history.days_off_50} day${m.history.days_off_50 === 1 ? '' : 's'} 0.5%+ off` : 'no history', m.receipts.history],
    ['Supply, 90 days', m.supply ? (m.supply.frozen ? `${Math.round(m.supply.end_btc).toLocaleString('en-US')} BTC, unchanged on CMC for ${m.supply.days} days (frozen)` : `${Math.round(m.supply.start_btc).toLocaleString('en-US')} → ${Math.round(m.supply.end_btc).toLocaleString('en-US')} BTC (${m.supply.change_pct > 0 ? '+' : ''}${m.supply.change_pct}%)`) : 'no data', m.receipts.supply],
    ['DEX swaps (recent)', m.dex_activity?.swaps ? `${m.dex_activity.swaps.n} swaps in ${m.dex_activity.swaps.hours}h on ${esc(m.dex_activity.swaps.chain)}: bought ${usd(m.dex_activity.swaps.buy_usd)}, sold ${usd(m.dex_activity.swaps.sell_usd)} (${m.dex_activity.swaps.sell_share_pct}% selling)` : 'not collected', m.receipts.swaps],
    ['DEX liquidity, 7 days', m.dex_activity?.liquidity ? `+${usd(m.dex_activity.liquidity.added_usd)} added, −${usd(m.dex_activity.liquidity.removed_usd)} removed (net ${usd(m.dex_activity.liquidity.net_usd)})${m.dex_activity.liquidity.page_full ? `, last 100 events since ${String(m.dex_activity.liquidity.window_from).slice(0, 10)}` : ''}` : 'not collected', m.receipts.liquidity],
    ['Found by', esc(m.found_by), m.found_by === 'price-band' ? m.receipts.quote : m.receipts.quote],
    ['Contracts per chain', `${m.deployed_on.length}`, m.receipts.info],
    ['Price last updated', `${esc(m.last_updated)}${m.age_min !== null ? ` (${m.age_min} min before snapshot)` : ''}`, m.receipts.quote],
  ];
  $('#d-facts').innerHTML = f.map(([k, v, r]) => `<tr><td>${k}</td><td>${v} ${rc(r)}</td></tr>`).join('');
  chart(m.history_series);
  $('#d-pools').innerHTML = m.dex_chains.length ? m.dex_chains.map(c => `
    <table class="pools"><tr><th colspan="2">${esc(c.chain)} · ${c.pools} pools · ${usd(c.liquidity_usd)} total${c.imbalance !== null ? ` · ${c.imbalance}% ${esc(m.sym)}` : ''} ${rc(c.receipt)}</th><th class="n">Buyers' side</th></tr>
    ${c.top.map(p => `<tr><td>${esc(p.dex)}</td><td>${esc(p.pair)}${p.counter_is_btc_wrapper ? '<span class="pill">into another wrapper</span>' : ''}</td><td class="n">${usd(p.counter_side_usd)}</td></tr>`).join('') || `<tr><td colspan="3" class="muted">${esc(c.error || 'No pools returned')}</td></tr>`}
    </table>`).join('') : '<div class="empty">No DEX pools returned for this token\'s contracts.</div>';
  if (lastShown !== m.id) { lastShown = m.id; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}

function chart(series) {
  const box = $('#d-chart');
  if (!series || series.length < 2) { box.innerHTML = '<div class="empty">No history returned for this token.</div>'; return; }
  const W = 640, H = 220, L = 48, R = 12, T = 12, B = 26;
  const vals = series.map(s => s.bps);
  const ext = Math.max(60, ...vals.map(Math.abs)) * 1.1;
  const x = i => L + (i / (series.length - 1)) * (W - L - R);
  const y = v => T + ((ext - v) / (2 * ext)) * (H - T - B);
  const ticks = [-ext, -ext / 2, 0, ext / 2, ext].map(v => Math.round(v));
  const path = series.map((s, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(s.bps).toFixed(1)}`).join('');
  const xt = [0, Math.floor(series.length / 2), series.length - 1];
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily peg to BTC in basis points">
    <rect class="band" x="${L}" y="${y(50)}" width="${W - L - R}" height="${y(-50) - y(50)}"><title>±50 bps band</title></rect>
    ${ticks.map(t => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
    <line class="zero" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
    ${xt.map(i => `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}">${series[i].date}</text>`).join('')}
    <path class="ln" d="${path}"/>
    <line class="hair" id="hair" y1="${T}" y2="${H - B}" visibility="hidden"/>
    <circle class="dot" id="hdot" r="4" visibility="hidden"/>
    <rect id="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
  </svg>
  <details><summary class="muted small">Table view</summary><table class="facts">${series.map(s => `<tr><td>${s.date}</td><td>${bpsTxt(s.bps)}</td></tr>`).join('')}</table></details>`;
  const svg = box.querySelector('svg'), hair = box.querySelector('#hair'), dot = box.querySelector('#hdot'), tip = $('#tip');
  const move = e => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(series.length - 1, Math.round(((px - L) / (W - L - R)) * (series.length - 1))));
    hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(series[i].bps)); dot.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.innerHTML = `<b>${series[i].date}</b><br>${bpsTxt(series[i].bps)} vs BTC`;
    tip.style.left = `${e.clientX + 14}px`; tip.style.top = `${e.clientY - 10}px`;
  };
  const out = () => { hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.querySelector('#hit').addEventListener('pointermove', move);
  svg.querySelector('#hit').addEventListener('pointerleave', out);
}

async function openReceipt(id) {
  const { receipt: r, body } = await receipt(id);
  if (!r) return;
  $('#m-title').textContent = `Receipt ${r.id}`;
  $('#m-sub').textContent = `${r.method} ${r.endpoint}`;
  $('#m-meta').innerHTML = [
    ['Endpoint', `<code>${esc(r.endpoint)}</code>`], ['Parameters', `<code>${esc(JSON.stringify(r.params))}</code>`],
    ['HTTP / CMC error code', `${r.http} / ${esc(r.error_code)}${r.error_message ? ` (${esc(r.error_message)})` : ''}`],
    ['Credits charged', esc(r.credits)], ['CMC timestamp', esc(r.cmc_timestamp)], ['Fetched at', esc(r.fetched_at)],
    ['Latency', `${r.elapsed_ms} ms`], ['SHA-256 of response', `<code>${esc(r.sha256)}</code><br><small>Hash of the body exactly as CoinMarketCap sent it. Committed copies from the 9 Dec snapshot are reformatted for reading, so their file hash differs; new collects save the bytes as received, so the file hash matches.</small>`],
  ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('#m-curl').textContent = r.curl;
  const txt = body ? JSON.stringify(body, null, 2) : '(body not shipped with this build)';
  $('#m-body').textContent = txt.length > 60000 ? `${txt.slice(0, 60000)}\n… truncated for display (${txt.length} chars)` : txt;
  $('#modal').hidden = false;
}

function renderAnswer(a) {
  const ok = a.board.filter(m => m.verdict.level === 'ACCEPT');
  const caution = a.board.filter(m => m.verdict.level === 'CAUTION');
  const avoid = a.board.filter(m => m.verdict.level === 'AVOID');
  const ask = `For a ${usd(a.size)} position${a.chain ? ` on ${esc(a.chain)}` : ', on any chain'}:`;
  const link = m => `<span class="t" data-pick="${m.id}" tabindex="0">${esc(m.sym)}</span>`;
  let ans;
  if (ok.length) ans = `${ok.length === 1 ? 'one wrapper passes:' : `${ok.length} wrappers pass:`} ${ok.map(link).join(', ')}`;
  else if (caution.length) ans = `none pass cleanly. Closest: ${caution.slice(0, 3).map(link).join(', ')}`;
  else ans = 'no wrapper passes';
  $('#answer').innerHTML = `<span class="q">${ask}</span><span class="a">${ans}</span><span class="rest">${caution.length} with cautions, ${avoid.length} to avoid. ${ok[0] ? `${esc(ok[0].sym)}: ${esc(ok[0].verdict.reasons[0].text)}.` : ''}</span>`;
}

function syncUrl() {
  const u = new URLSearchParams();
  if (A.size !== 1000000) u.set('size', A.size);
  if (A.chain) u.set('chain', A.chain);
  if (selected) { const m = A.board.find(x => x.id === selected); if (m) u.set('token', m.sym); }
  history.replaceState(null, '', `${location.pathname}${u.toString() ? `?${u}` : ''}`);
}

function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 1800); }

function csv() {
  const cols = ['verdict', 'symbol', 'name', 'custodian', 'model', 'peg_bps', 'dex_peg_bps', 'worst_90d_bps', 'worst_90d_date', 'days_1pct_off_90d', 'market_cap_usd', 'volume_24h_usd', 'turnover_pct', 'exit_days_at_10pct_volume', 'dex_buyers_usd', 'dex_buyers_not_wrapper_usd', 'reasons'];
  const q = v => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = A.board.map(m => [m.verdict.level, m.sym, m.name, m.custodian, m.model_label, m.peg_bps, m.dex_peg_bps, m.history?.worst_bps, m.history?.worst_date, m.history?.days_off_100, Math.round(m.market_cap_usd || 0), Math.round(m.volume_24h_usd || 0), m.turnover_pct, m.verdict.exit_days, Math.round(m.verdict.dex_depth_usd || 0), Math.round(m.verdict.dex_out_of_btc_usd || 0), m.verdict.reasons.map(r => `${r.level}: ${r.text}`).join(' | ')].map(q).join(','));
  const blob = new Blob([`# Unwrapped snapshot ${A.generated_at}, position ${A.size} USD${A.chain ? ` on ${A.chain}` : ''}. Data: CoinMarketCap API\n${cols.join(',')}\n${rows.join('\n')}\n`], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `unwrapped-${A.size}${A.chain ? `-${A.chain.replace(/\W+/g, '-')}` : ''}.csv`; a.click();
}

async function refresh() {
  A = await load($('#size').value, $('#chain').value);
  render();
}

document.addEventListener('click', e => {
  const r = e.target.closest('[data-rc]');
  if (r) { e.preventDefault(); e.stopPropagation(); openReceipt(r.dataset.rc); return; }
  const th = e.target.closest('#board th[data-k]');
  if (th) { if (sortKey === th.dataset.k) sortDir = -sortDir; else { sortKey = th.dataset.k; sortDir = 1; } render(); return; }
  const pick = e.target.closest('[data-pick]');
  if (pick) { selected = Number(pick.dataset.pick); render(); return; }
  const row = e.target.closest('#board tbody tr[data-id]');
  if (row) { selected = Number(row.dataset.id); render(); }
});
$('#share').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied'); } catch { toast(location.href); } };
$('#csv').onclick = csv;
$('#refresh').onclick = async () => {
  $('#refresh').textContent = 'Refreshing…';
  await fetch('/api/refresh', { method: 'POST' });
  const t = setInterval(async () => { const r = await load($('#size').value, $('#chain').value); if (!r.live?.running) { clearInterval(t); A = r; render(); toast('Fresh data from CoinMarketCap'); } }, 3000);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { $('#modal').hidden = true; }
  if (e.key === 'Enter') {
    const r = e.target.closest?.('[data-rc]'); if (r) return openReceipt(r.dataset.rc);
    const row = e.target.closest?.('#board tbody tr[data-id]'); if (row) { selected = Number(row.dataset.id); render(); }
  }
});
document.addEventListener('pointermove', e => {
  const b = e.target.closest?.('[data-tip]'); const tip = $('#tip');
  if (b) { tip.hidden = false; tip.textContent = b.dataset.tip; tip.style.left = `${e.clientX + 14}px`; tip.style.top = `${e.clientY - 10}px`; }
  else if (!e.target.closest?.('#hit')) tip.hidden = true;
});
$('#m-close').onclick = () => ($('#modal').hidden = true);
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };
$('#d-close').onclick = () => { selected = null; lastShown = null; $('#detail').hidden = true; render(); };
$('#size').onchange = refresh;
$('#chain').onchange = refresh;
$('#q').oninput = render;

if (params.get('size')) { const v = params.get('size'); if (![...$('#size').options].some(o => o.value === v)) $('#size').insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${usd(Number(v))}</option>`); $('#size').value = v; }
refresh().then(() => {
  const c = params.get('chain'); if (c && [...$('#chain').options].some(o => o.value === c)) { $('#chain').value = c; return refresh(); }
}).then(() => {
  const t = params.get('token'); const m = t && A.board.find(x => x.sym.toLowerCase() === t.toLowerCase() || x.slug === t);
  if (m) { selected = m.id; render(); }
}).catch(e => { $('#meta').textContent = `Could not load data: ${e.message}`; });
