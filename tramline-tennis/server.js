// Tramline Tennis on your own Wi-Fi. No packages to install:  node server.js
// Laptop:  http://localhost:8080     Phones: scan the code shown there.
//
// Phones only share their motion sensors with https pages, so this makes a
// self-signed certificate on first run (with openssl) and serves both.

const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = __dirname, PORT = Number(process.env.PORT) || 8080, SPORT = PORT + 363;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.bin': 'application/octet-stream' };

function lanAddress() {
  const all = Object.values(os.networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal);
  const home = all.find(a => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address));
  return (home || all[0] || { address: 'localhost' }).address;
}

function certificate(ip) {
  const dir = path.join(ROOT, '.cert'), key = path.join(dir, `${ip}-key.pem`), crt = path.join(dir, `${ip}.pem`);
  if (!fs.existsSync(crt)) {
    fs.mkdirSync(dir, { recursive: true });
    const conf = path.join(dir, 'openssl.cnf');
    fs.writeFileSync(conf, `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Tramline Tennis\n[ext]\nsubjectAltName=${ip === 'localhost' ? '' : `IP:${ip},`}DNS:localhost\nextendedKeyUsage=serverAuth\n`);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '365', '-config', conf], { stdio: 'ignore' });
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(crt) };
}

const ip = lanAddress();
let secure = null;
try { secure = certificate(ip); } catch (e) { console.log('Could not make a certificate (is openssl installed?). Phones will have shot buttons only, not swings.'); }
const padUrl = secure ? `https://${ip}:${SPORT}/#controller` : `http://${ip}:${PORT}/#controller`;

function serve(req, res) {
  let name;
  try { name = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); res.end(); return; }
  const file = path.normalize(path.join(ROOT, name === '/' ? 'index.html' : name)), type = TYPES[path.extname(file)];
  const allowed = file === path.join(ROOT, 'index.html') || file === path.join(ROOT, 'style.css') || file.startsWith(path.join(ROOT, 'js') + path.sep) || file.startsWith(path.join(ROOT, 'vendor') + path.sep);
  if (!type || !allowed || !fs.existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
  let body = fs.readFileSync(file);
  if (file.endsWith('index.html')) {
    // Same page as online, but with its libraries from this folder and the Wi-Fi link switched on.
    body = String(body)
      .replace(/https:\/\/cdnjs[^"]*three\.min\.js/, 'vendor/three.min.js')
      .replace(/https:\/\/cdn\.jsdelivr[^"]*qrcode\.js/, 'vendor/qrcode.js')
      .replace('<script src="js/data.js">', `<script>window.LOCAL = ${JSON.stringify({ pad: padUrl })};</script>\n<script src="js/data.js">`);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

// ---- a small WebSocket relay between the laptop page and the phones ----------

let host = null, nextId = 1;
const pads = new Map();

function frame(text) {
  const d = Buffer.from(text), n = d.length;
  return Buffer.concat([n < 126 ? Buffer.from([0x81, n]) : Buffer.from([0x81, 126, n >> 8, n & 255]), d]);
}
const send = (s, o) => { if (s && !s.destroyed) s.write(frame(JSON.stringify(o))); };

function upgrade(req, s) {
  const key = req.headers['sec-websocket-key'], from = req.headers.origin;
  let ok = !!key && req.url.startsWith('/ws');
  try { if (from && new URL(from).host !== req.headers.host) ok = false; } catch (e) { ok = false; }
  if (!ok) { s.destroy(); return; }
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '
    + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  s.setNoDelay(true);
  const isHost = req.url.includes('role=host'), id = 'p' + nextId++;
  if (isHost) { if (host) host.destroy(); host = s; } else { pads.set(id, s); console.log(`Phone connected (${pads.size})`); }
  let buf = Buffer.alloc(0);
  s.on('data', d => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 2) {
      const op = buf[0] & 15;
      let n = buf[1] & 127, at = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { s.destroy(); return; }
      if (!(buf[1] & 128)) { s.destroy(); return; }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
      buf = buf.subarray(at + 4 + n);
      for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      if (op === 8) { s.end(); return; }
      if (op !== 1) continue;
      let m;
      try { m = JSON.parse(body); } catch (e) { continue; }
      if (isHost) { if (s === host) for (const [pid, p] of pads) send(p, { v: m.v, you: pid }); } else send(host, { id, q: m });
    }
  });
  const gone = () => {
    if (isHost) { if (s === host) { host = null; for (const p of pads.values()) send(p, { v: null }); } }
    else if (pads.delete(id)) { send(host, { gone: id }); console.log(`Phone left (${pads.size})`); }
  };
  s.on('close', gone);
  s.on('error', () => s.destroy());
}

const main = http.createServer(serve).on('upgrade', upgrade);
main.on('error', e => { console.log(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy (is another game still running?). Stop that one, or run:  PORT=8090 node server.js` : e.message); process.exit(1); });
main.listen(PORT, () => {
  console.log(`\nTramline Tennis is running.\n  On this laptop:  http://localhost:${PORT}\n  On phones:       ${padUrl}\n`);
  if (secure) console.log('The first time, each phone warns that the certificate is not trusted.\nThat is your own laptop: choose Advanced (or Show Details), then continue.\n');
});
if (secure) https.createServer(secure, serve).on('upgrade', upgrade).on('error', () => {}).listen(SPORT);
