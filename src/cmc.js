// CoinMarketCap Pro API client with a receipt for every call.
// A receipt records endpoint, params, HTTP status, CMC error code, credits charged,
// timing and a SHA-256 of the raw body. The raw body is saved next to it.
// The API key is only ever sent as a header: it is never written to disk or logs.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'https://pro-api.coinmarketcap.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class CMC {
  constructor({ key, receiptsDir, gapMs = Number(process.env.CMC_GAP_MS ?? 120), log = () => {} } = {}) {
    if (!key) throw new Error('CMC_API_KEY is not set');
    this.key = key;
    this.receiptsDir = receiptsDir;
    this.gapMs = gapMs;
    this.log = log;
    this.receipts = [];
    this.n = 0;
    if (receiptsDir) mkdirSync(receiptsDir, { recursive: true });
  }

  async get(path, params = {}) {
    return this.#request('GET', path, params);
  }

  async #request(method, path, params, body) {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const qs = new URLSearchParams(clean).toString();
    const url = `${BASE}${path}${qs ? `?${qs}` : ''}`;
    const id = `r${String(++this.n).padStart(3, '0')}-${path.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-')}`;
    let attempt = 0, res, text = '', json = null, http = 0, started;
    while (attempt < 4) {
      started = Date.now();
      try {
        res = await fetch(url, {
          method,
          headers: { 'X-CMC_PRO_API_KEY': this.key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(20000),
        });
        http = res.status;
        text = await res.text();
      } catch (e) {
        http = 0; text = JSON.stringify({ transport_error: String(e) });
      }
      if (http !== 429 && http !== 0) break;
      attempt++;
      await sleep(1000 * 2 ** attempt);
    }
    try { json = JSON.parse(text); } catch { json = null; }
    const status = json?.status || {};
    const receipt = {
      id,
      endpoint: path,
      method,
      params: clean,
      http,
      error_code: status.error_code ?? null,
      error_message: status.error_message || null,
      credits: status.credit_count ?? null,
      cmc_timestamp: status.timestamp ?? null,
      fetched_at: new Date().toISOString(),
      elapsed_ms: Date.now() - started,
      sha256: createHash('sha256').update(text).digest('hex'),
      curl: `curl -H "X-CMC_PRO_API_KEY: $CMC_API_KEY" "${url}"`,
    };
    // Saved byte for byte as received, so `sha256sum` of the file equals the receipt's sha256.
    if (this.receiptsDir) writeFileSync(join(this.receiptsDir, `${id}.json`), text);
    this.receipts.push(receipt);
    this.log(`${http} ${path} ${qs.slice(0, 80)} credits=${receipt.credits ?? '-'}`);
    await sleep(this.gapMs);
    const ok = json && json.data != null && String(status.error_code ?? '0') === '0' && http === 200;
    return { ok, data: ok ? json.data : null, receipt };
  }
}
