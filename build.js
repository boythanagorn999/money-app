// node build.js -> writes dist/money-app.html (one file, opens by double click) and sw.js (offline cache of the hosted copy).
const fs = require('fs'), path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const html = read('index.html')
  .replace(/<!-- pwa -->[\s\S]*?<!-- \/pwa -->\n?/g, '')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${read(f)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${read(f).replace(/<\/script/gi, '<\\/script')}</script>`);
const out = path.join(__dirname, 'dist', 'money-app.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + ' KB');

// The cache version is a hash of every hosted file, so any change reaches installed apps.
const files = ['index.html', 'manifest.webmanifest', ...['css', 'js', 'vendor', 'icons'].flatMap((d) => fs.readdirSync(path.join(__dirname, d)).sort().map((f) => `${d}/${f}`))]
  .filter((f) => !f.endsWith('.txt'));
const hash = require('crypto').createHash('sha256').update(read('sw.src.js'));
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(__dirname, f)));
const sw = read('sw.src.js')
  .replace("'__VERSION__'", () => `'${hash.digest('hex').slice(0, 12)}'`)
  .replace('__FILES__', () => JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f))));
fs.writeFileSync(path.join(__dirname, 'sw.js'), sw);
