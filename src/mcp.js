#!/usr/bin/env node
// MCP server (stdio, JSON-RPC 2.0, no dependencies) so an AI agent can ask
// "which BTC should I accept?" and get a computed answer, not a guess.
//
//   claude mcp add unwrapped -- node /absolute/path/to/unwrapped/src/mcp.js
//
// Tools:
//   which_btc        rank every wrapper for a position size and chain
//   wrapper_detail   peg history, pools, custody, flags and receipts for one token
//   btc_headline     the market-wide finding with its numbers
// The model chooses what to ask; the numbers come only from the snapshot.

import { createInterface } from 'node:readline';
import { analyze } from './analyze.js';
import { loadSnapshot } from './store.js';

const TOOLS = [
  {
    name: 'which_btc',
    description: 'Rank every wrapped-BTC token on CoinMarketCap (WBTC, cbBTC, BTCB, tBTC, LBTC, ...) for a position size and optional chain. Returns ACCEPT / CAUTION / AVOID with reasons: DEX exit capacity within ~1%, peg to BTC, 90-day worst depeg, volume and custody model.',
    inputSchema: { type: 'object', properties: { size_usd: { type: 'number', description: 'Position size in USD, default 1000000' }, chain: { type: 'string', description: 'Chain name as CMC writes it, e.g. Ethereum, Base, Arbitrum, BNB Smart Chain (BEP20)' } } },
  },
  {
    name: 'wrapper_detail',
    description: 'Everything Unwrapped knows about one wrapped-BTC token: custodian, peg now and over 90 days, DEX pools per chain, data checks and the CoinMarketCap receipts behind each number.',
    inputSchema: { type: 'object', properties: { token: { type: 'string', description: 'Symbol or CMC slug, e.g. cbBTC or coinbase-wrapped-btc' }, size_usd: { type: 'number' } }, required: ['token'] },
  },
  {
    name: 'btc_headline',
    description: 'The market-wide finding: total on-chain BTC, custodian concentration, dormant supply, how many wrappers can absorb a given sale, and 90-day minting/redemption by wrapper (where the bitcoin is moving).',
    inputSchema: { type: 'object', properties: { size_usd: { type: 'number' } } },
  },
];

function run(name, args = {}) {
  const { snapshot } = loadSnapshot();
  const a = analyze(snapshot, { size: args.size_usd, chain: args.chain });
  const meta = { snapshot_at: a.generated_at, mode: a.mode, btc_usd: a.btc.price, source: 'CoinMarketCap API via Unwrapped' };
  if (name === 'which_btc') {
    return { ...meta, size_usd: a.size, chain: a.chain, ranking: a.board.map(m => ({ token: m.sym, verdict: m.verdict.level, exit_days_at_10pct_volume: m.verdict.exit_days, dex_buyers_usd: m.verdict.dex_depth_usd, peg_bps: m.peg_bps, custodian: m.custodian, model: m.model_label, reasons: m.verdict.reasons.map(r => `${r.level}: ${r.text}`) })) };
  }
  if (name === 'wrapper_detail') {
    const q = String(args.token || '').toLowerCase();
    const m = a.board.find(x => x.sym.toLowerCase() === q || x.slug === q || x.name.toLowerCase() === q);
    if (!m) return { ...meta, error: `No wrapped-BTC token matches "${args.token}"`, known: a.board.map(x => x.sym) };
    const { history_series, ...rest } = m;
    return { ...meta, ...rest, checks: a.checks.filter(c => c.sym === m.sym) };
  }
  if (name === 'btc_headline') return { ...meta, ...a.headline, concentration: a.concentration, flows_90d: a.flows };
  throw new Error(`Unknown tool ${name}`);
}

const rl = createInterface({ input: process.stdin });
const reply = (id, result, error) => process.stdout.write(JSON.stringify(error ? { jsonrpc: '2.0', id, error } : { jsonrpc: '2.0', id, result }) + '\n');
rl.on('line', line => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined) return; // notification
  try {
    if (method === 'initialize') return reply(id, { protocolVersion: params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'unwrapped', version: '1.0.0' } });
    if (method === 'tools/list') return reply(id, { tools: TOOLS });
    if (method === 'tools/call') return reply(id, { content: [{ type: 'text', text: JSON.stringify(run(params.name, params.arguments), null, 2) }] });
    if (method === 'ping') return reply(id, {});
    reply(id, null, { code: -32601, message: `Method not found: ${method}` });
  } catch (e) {
    reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
  }
});
