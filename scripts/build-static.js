// Builds dist/: a static copy of the dashboard that needs no server and no API key.
// The browser loads snapshot.json and runs the same analysis code as the CLI.
// Deploy dist/ to GitHub Pages, Netlify or Vercel as the judges' link.

import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadSnapshot } from '../src/store.js';

const out = join(ROOT, 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lib'), { recursive: true });
for (const f of ['index.html', 'app.js', 'style.css']) cpSync(join(ROOT, 'public', f), join(out, f));
for (const f of ['analyze.js', 'parse.js', 'custodians.js']) cpSync(join(ROOT, 'src', f), join(out, 'lib', f));
const { snapshot, source, receiptsDir } = loadSnapshot();
writeFileSync(join(out, 'snapshot.json'), JSON.stringify(snapshot));
if (existsSync(receiptsDir)) cpSync(receiptsDir, join(out, 'receipts'), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');
if (existsSync(join(ROOT, 'docs', 'screenshot.png'))) cpSync(join(ROOT, 'docs', 'screenshot.png'), join(out, 'screenshot.png'));
console.log(`dist/ built from ${source}: ${snapshot.tokens.length} tokens, ${snapshot.receipts?.length ?? 0} receipts`);
