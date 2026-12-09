// Loads the snapshot the app runs on: data/snapshot.json (a live capture you made with
// `unwrapped collect`), falling back to the replay fixture shipped with the repo.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SNAPSHOT = join(ROOT, 'data', 'snapshot.json');
export const RECEIPTS = join(ROOT, 'data', 'receipts');
export const FIXTURE = join(ROOT, 'test', 'fixtures', 'replay-snapshot.json');
export const FIXTURE_RECEIPTS = join(ROOT, 'test', 'fixtures', 'raw');

export function loadSnapshot() {
  if (existsSync(SNAPSHOT)) return { snapshot: JSON.parse(readFileSync(SNAPSHOT, 'utf8')), source: 'data/snapshot.json', receiptsDir: RECEIPTS };
  if (existsSync(FIXTURE)) return { snapshot: JSON.parse(readFileSync(FIXTURE, 'utf8')), source: 'test/fixtures/replay-snapshot.json', receiptsDir: FIXTURE_RECEIPTS };
  throw new Error('No snapshot found. Run: CMC_API_KEY=... node bin/unwrapped.js collect');
}

export function saveSnapshot(snapshot, path = SNAPSHOT) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(snapshot, null, 2));
}

// Collect into a temporary folder and swap it in only when the whole run succeeded,
// so a failed run never leaves a snapshot pointing at missing receipts.
import { renameSync, rmSync } from 'node:fs';
export async function collectAndSave(collect, key, log) {
  const tmp = `${RECEIPTS}.new`;
  rmSync(tmp, { recursive: true, force: true });
  const snap = await collect({ key, receiptsDir: tmp, log });
  rmSync(RECEIPTS, { recursive: true, force: true });
  renameSync(tmp, RECEIPTS);
  saveSnapshot(snap);
  return snap;
}
