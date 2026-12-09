// Adds fields introduced after a snapshot was collected (supply history) by re-reading
// that snapshot's own saved CMC responses in data/receipts/. Makes no API calls.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { dailySupply } from '../src/parse.js';
import { SNAPSHOT, RECEIPTS, saveSnapshot } from '../src/store.js';

const snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
let n = 0;
for (const t of snap.tokens) {
  const id = t.history?.receipt;
  const f = id && join(RECEIPTS, `${id}.json`);
  if (!f || !existsSync(f)) continue;
  const body = JSON.parse(readFileSync(f, 'utf8'));
  t.supply = { series: dailySupply(body.data), receipt: id };
  if (t.supply.series.length) n++;
}
snap.enriched_at = new Date().toISOString();
saveSnapshot(snap);
console.log(`supply history derived for ${n}/${snap.tokens.length} tokens from saved receipts (0 API calls)`);
