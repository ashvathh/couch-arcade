// Collects the games into dist/, switches their phone link on, and compresses
// everything once so the server never has to. The game folders are not changed.

const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const GAMES = require('./games.js');

const OUT = path.join(__dirname, 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp4': 'video/mp4',
};
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.wasm', '.bin']);
const manifest = {};

function put(url, body) {
  const ext = path.extname(url), file = path.join(OUT, url);
  if (!TYPES[ext]) return;
  body = Buffer.from(body);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  const item = manifest['/' + url] = { type: TYPES[ext], tag: crypto.createHash('sha1').update(body).digest('hex').slice(0, 16), size: body.length };
  if (SQUEEZE.has(ext)) {
    const gz = zlib.gzipSync(body, { level: 9 });
    if (gz.length < body.length * 0.95) { fs.writeFileSync(file + '.gz', gz); item.gz = gz.length; }
  }
}

function copy(from, url) {
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const src = path.join(from, e.name), to = `${url}/${e.name}`;
    if (e.isDirectory()) copy(src, to); else put(to, fs.readFileSync(src));
  }
}

// A replacement that must happen: if a game file changes shape, the build says so.
function swap(text, find, to, what) {
  const out = text.replace(find, () => to);
  if (out === text) throw new Error(`Build: could not find ${what}`);
  return out;
}

const glue = g => `<script src="/qrcode.js"></script>\n<script src="/online.js" data-game="${g.slug}" data-wire="${g.wire}"></script>\n`;

function linkGame(g) {
  const root = path.join(__dirname, g.dir);
  for (const d of ['js', 'css', 'assets', 'vendor']) if (fs.existsSync(path.join(root, d))) copy(path.join(root, d), `${g.slug}/${d}`);
  if (fs.existsSync(path.join(root, 'style.css'))) put(`${g.slug}/style.css`, fs.readFileSync(path.join(root, 'style.css')));
  let page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  if (g.slug === 'full-draw') {
    page = swap(page, /<link rel="stylesheet" href="https:\/\/fonts[^>]*>/, '<link rel="stylesheet" href="vendor/fonts.css">', 'the fonts in Full Draw');
    page = swap(page, /https:\/\/cdn\.jsdelivr[^"]*three\.module\.js/, './vendor/three.module.min.js', 'three.js in Full Draw');
  } else {
    page = swap(page, /https:\/\/cdnjs[^"]*three\.min\.js/, 'vendor/three.min.js', `three.js in ${g.slug}`);
    page = swap(page, /<script src="https:\/\/cdn\.jsdelivr[^"]*qrcode\.js"><\/script>/, '', `the QR library in ${g.slug}`);
  }
  put(`${g.slug}/index.html`, swap(page, '</head>', glue(g) + '</head>', `</head> in ${g.slug}`));
}

// Motion Arena is one page with its program packed inside; only the phone instructions change.
function arena(g) {
  let page = fs.readFileSync(path.join(__dirname, g.file), 'utf8');
  const packed = /(<script type="text\/plain" id="app">)([^<]*)</.exec(page);
  if (!packed) throw new Error('Build: could not find the program inside Motion Arena');
  let app = zlib.gunzipSync(Buffer.from(packed[2], 'base64')).toString();
  app = swap(app, '<li>Join the same Wi-Fi as this laptop.</li>', '', 'the Wi-Fi step in Motion Arena');
  app = swap(app, /<li>The phone warns about the certificate[^<]*<\/li>/, '<li>No camera handy? Open <b>${window.ARENA_WIFI.url.replace("https://","")}</b> on the phone.</li>', 'the certificate step in Motion Arena');
  page = swap(page, packed[2], zlib.gzipSync(app, { level: 9 }).toString('base64'), 'the program');
  put(`${g.slug}/index.html`, swap(page, '</head>', glue(g) + '</head>', '</head> in Motion Arena'));
  put(`${g.slug}/pad.html`, fs.readFileSync(path.join(__dirname, 'web/arena-pad.html')));
  put(`${g.slug}/swing.js`, fs.readFileSync(path.join(__dirname, 'tramline-tennis/js/swing.js')));
}

fs.rmSync(OUT, { recursive: true, force: true });
for (const g of GAMES) if (g.dir) linkGame(g); else arena(g);
put('index.html', fs.readFileSync(path.join(__dirname, 'web/index.html')));
put('online.js', fs.readFileSync(path.join(__dirname, 'web/online.js')));
put('qrcode.js', fs.readFileSync(path.join(__dirname, 'floodlit/vendor/qrcode.js')));
copy(path.join(__dirname, 'web/shots'), 'shots');
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));

for (const g of GAMES) {
  const n = Object.entries(manifest).filter(([k]) => k.startsWith(`/${g.slug}/`)).reduce((s, [, m]) => s + (m.gz || m.size), 0);
  console.log(`${g.slug.padEnd(16)} ${(n / 1048576).toFixed(1)} MB to download at most`);
}
