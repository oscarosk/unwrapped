// Builds dist/: a static copy of the dashboard that needs no server and no API key.
// The browser loads snapshot.json and runs the same analysis code as the CLI.
// Deploy dist/ to GitHub Pages, Netlify or Vercel as the judges' link.

import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadSnapshot } from '../src/store.js';

const out = join(ROOT, 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lib'), { recursive: true });
for (const f of ['app.js', 'style.css']) cpSync(join(ROOT, 'public', f), join(out, f));
// Mark the page static and start every download at once, instead of one request waiting on the next.
const head = '<meta name="unwrapped-static" content="1">\n'
  + '<link rel="preload" href="snapshot.json" as="fetch" crossorigin>\n'
  + ['app.js', 'lib/analyze.js', 'lib/parse.js', 'lib/custodians.js'].map(f => `<link rel="modulepreload" href="${f}">`).join('\n') + '\n';
writeFileSync(join(out, 'index.html'), readFileSync(join(ROOT, 'public', 'index.html'), 'utf8').replace('<link rel="stylesheet"', head + '<link rel="stylesheet"'));
for (const f of ['analyze.js', 'parse.js', 'custodians.js']) cpSync(join(ROOT, 'src', f), join(out, 'lib', f));
const { snapshot, source, receiptsDir } = loadSnapshot();
writeFileSync(join(out, 'snapshot.json'), JSON.stringify(snapshot));
if (existsSync(receiptsDir)) cpSync(receiptsDir, join(out, 'receipts'), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');
if (existsSync(join(ROOT, 'docs', 'screenshot.png'))) cpSync(join(ROOT, 'docs', 'screenshot.png'), join(out, 'screenshot.png'));
console.log(`dist/ built from ${source}: ${snapshot.tokens.length} tokens, ${snapshot.receipts?.length ?? 0} receipts`);
