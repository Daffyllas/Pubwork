// Puts the licence texts of the parts Pubwork ships into public/licenses/ (the spelling dictionaries, the spell
// checker, the fonts) with a small page listing them, and copies each font family's licence next to its files in
// public/pdffonts/ (docfonts/ already has them). The site's footer links to /licenses/.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(path.join(root, 'package.json'));
const out = path.join(root, 'public/licenses');
fs.mkdirSync(out, { recursive: true });
const pkgDir = (name) => { const d = path.join(root, 'node_modules', name); if (fs.existsSync(d)) return d; return path.dirname(require.resolve(`${name}/package.json`, { paths: [root] })); };
const rows = [];
const copy = (from, to, what) => { if (!fs.existsSync(from)) return; fs.copyFileSync(from, path.join(out, to)); rows.push([to, what]); };

copy(path.join(root, 'NOTICE.md'), 'NOTICE.txt', 'Pubwork: the licence of every part it is built from');
copy(path.join(root, 'LICENSE'), 'Pubwork-LICENSE.txt', 'Pubwork itself (Mozilla Public License 2.0)');
for (const d of ['de', 'en', 'en-gb', 'es', 'fr', 'it', 'pt']) {
  try { const dir = pkgDir(`dictionary-${d}`); copy(path.join(dir, 'license'), `dictionary-${d}-license.txt`, `Spelling dictionary (${d})`); } catch { /* not installed */ }
}
try {
  const dir = pkgDir('hunspell-wasm');
  for (const f of ['COPYING', 'COPYING.LESSER', 'COPYING.MPL']) copy(path.join(dir, f), `hunspell-${f}.txt`, `Hunspell spell checker (${f})`);
} catch { /* not installed */ }

// one licence file per font family, next to the PDF fonts, and in the list
const pdf = path.join(root, 'public/pdffonts');
const families = new Set();
for (const css of [...fs.readFileSync(path.join(root, 'src/fonts.js'), 'utf8').matchAll(/import '(@fontsource\/[^/']+)\//g)].map((m) => m[1])) {
  if (families.has(css)) continue; families.add(css);
  const dir = pkgDir(css), lic = path.join(dir, 'LICENSE');
  if (!fs.existsSync(lic)) continue;
  const name = (JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'), 'utf8')).family || css.split('/')[1]).replace(/\s+/g, '');
  if (fs.existsSync(pdf)) fs.copyFileSync(lic, path.join(pdf, `${name}-LICENSE.txt`));
  copy(lic, `font-${name}-LICENSE.txt`, `Font: ${name}`);
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Licences · Pubwork</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 16px;color:#222;background:#fff}@media (prefers-color-scheme:dark){body{color:#eee;background:#1d1a17}a{color:#f0a070}}li{margin:4px 0}</style></head>
<body><h1>Licences</h1><p>Pubwork is open source (<a href="Pubwork-LICENSE.txt">MPL 2.0</a>). It is built with other people's open-source work; their licences are below. <a href="NOTICE.txt">NOTICE</a> lists every part and its licence. <a href="../">Back to Pubwork</a></p>
<ul>${rows.map(([f, w]) => `<li><a href="${esc(f)}">${esc(w)}</a></li>`).join('')}</ul></body></html>
`);
console.log(`licences: ${rows.length} files in public/licenses/`);
