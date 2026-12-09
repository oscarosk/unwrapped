// Zero-dependency web server for the dashboard.
// GET /                    dashboard
// GET /api/analysis        ?size=&chain=   full analysis of the current snapshot
// GET /api/receipt/:id     the raw CoinMarketCap response behind a receipt
// GET /api/receipts        every receipt (endpoint, params, status, credits, sha256)

import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { analyze } from './analyze.js';
import { loadSnapshot, collectAndSave, ROOT } from './store.js';
import { collect } from './collect.js';

// Live mode: with CMC_API_KEY set, `serve --live 10` re-collects every 10 minutes and the
// dashboard shows a Refresh button. Without a key it serves the committed snapshot.
const LIVE = { key: process.env.CMC_API_KEY || null, running: false, last: null, error: null, every: 0 };
export async function refreshNow() {
  if (!LIVE.key || LIVE.running) return;
  LIVE.running = true; LIVE.error = null;
  try { await collectAndSave(collect, LIVE.key); LIVE.last = new Date().toISOString(); }
  catch (e) { LIVE.error = e.message; }
  finally { LIVE.running = false; }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

export function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  try {
    if (url.pathname === '/api/analysis') {
      const { snapshot, source } = loadSnapshot();
      return send(200, { source, live: { enabled: !!LIVE.key, running: LIVE.running, last: LIVE.last, error: LIVE.error, every_min: LIVE.every }, ...analyze(snapshot, { size: url.searchParams.get('size'), chain: url.searchParams.get('chain') }) });
    }
    if (url.pathname === '/api/refresh' && req.method === 'POST') {
      if (!LIVE.key) return send(403, { error: 'Start the server with CMC_API_KEY set to enable refresh' });
      refreshNow().then(() => {}); return send(202, { started: true });
    }
    if (url.pathname === '/api/receipts') {
      const { snapshot } = loadSnapshot();
      return send(200, snapshot.receipts || []);
    }
    const m = url.pathname.match(/^\/api\/receipt\/([a-zA-Z0-9-]+)$/);
    if (m) {
      const { snapshot, receiptsDir } = loadSnapshot();
      const meta = (snapshot.receipts || []).find(r => r.id === m[1]);
      const file = join(receiptsDir, `${m[1]}.json`);
      if (!meta) return send(404, { error: 'unknown receipt' });
      return send(200, { receipt: meta, body: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null });
    }
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = join(ROOT, 'public', path.replace(/\.\./g, ''));
    if (existsSync(file)) return send(200, readFileSync(file), TYPES[extname(file)] || 'application/octet-stream');
    return send(404, { error: 'not found' });
  } catch (e) {
    return send(500, { error: e.message });
  }
}

export function start(port = 8787, liveEveryMin = 0) {
  createServer(handler).listen(port, () => console.log(`Unwrapped running at http://localhost:${port}${LIVE.key ? ' (live: CMC key found, Refresh enabled)' : ' (committed snapshot; set CMC_API_KEY to enable live refresh)'}`));
  if (LIVE.key && liveEveryMin > 0) { LIVE.every = liveEveryMin; setInterval(refreshNow, liveEveryMin * 60000); console.log(`Re-collecting from CoinMarketCap every ${liveEveryMin} min`); }
}

if (process.argv[1] && process.argv[1].endsWith('server.js')) start(Number(process.env.PORT || 8787));
