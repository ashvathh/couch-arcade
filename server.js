// One server for every game: hands out the files in dist/, and passes messages
// between each laptop and its own phones.
//
// A laptop picks a four-letter room code. Its phones open /<game>/<code>.
// Codes live in the browsers, so a restart here only costs a one-second reconnect.

const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer, WebSocket } = require('ws');
const GAMES = new Map(require('./games.js').map(g => [g.slug, g]));

const PORT = Number(process.env.PORT) || 3000, DIST = path.join(__dirname, 'dist');
const MAX_PADS = 12, MAX_ROOMS = 300, MAX_BEHIND = 64 * 1024;
const CODE = /^[A-Z]{4}$/;

let files;
try { files = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'))); } catch (e) { console.error('dist/ is missing. Run: npm run build'); process.exit(1); }

// ---- files ----------------------------------------------------------------

function serve(req, res) {
  const plain = (code, text, head) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...head }); res.end(text); };
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { return plain(400, 'Bad address'); }
  if (url === '/healthz') return plain(200, 'ok');
  if (url === '/favicon.ico') { res.writeHead(204, { 'Cache-Control': 'max-age=86400' }); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'Not allowed');

  const [, slug, rest, more] = url.split('/'), game = GAMES.get(slug);
  if (game && rest === undefined) return plain(302, '', { Location: `/${slug}/` });
  // /floodlit/ABCD is what a phone scans; /floodlit/join is a phone with no code yet.
  if (game && more === undefined && (rest === 'join' || CODE.test(rest.toUpperCase()))) {
    const q = rest === 'join' ? '' : `?room=${rest.toUpperCase()}`;
    return plain(302, '', { Location: game.wire === 'arena' ? `/${slug}/pad.html${q}` : `/${slug}/${q}#controller`, 'Cache-Control': 'no-store' });
  }

  const name = url.endsWith('/') ? url + 'index.html' : url;
  const item = Object.hasOwn(files, name) ? files[name] : null;
  if (!item) return plain(404, 'Not found');
  const head = {
    ETag: `"${item.tag}"`, Vary: 'Accept-Encoding',
    // Big files that never change are kept for a week; the rest are checked each time (a tiny reply if unchanged).
    'Cache-Control': /\/(vendor|assets)\//.test(name) ? 'public, max-age=604800' : 'no-cache',
  };
  if ((req.headers['if-none-match'] || '').includes(item.tag)) { res.writeHead(304, head); return res.end(); }
  const gz = item.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) head['Content-Encoding'] = 'gzip';
  res.writeHead(200, { ...head, 'Content-Type': item.type, 'Content-Length': gz ? item.gz : item.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(path.join(DIST, name) + (gz ? '.gz' : '')).on('error', () => res.destroy()).pipe(res);
}

// ---- rooms ----------------------------------------------------------------

const rooms = new Map();      // "game/CODE" -> { key, host, pads }
let nextId = 1;

// Every message is current state, so when a connection falls behind it is better to skip one than to queue it.
const send = (s, o) => { if (s && s.readyState === WebSocket.OPEN && s.bufferedAmount < MAX_BEHIND) s.send(JSON.stringify(o)); };

const WIRES = {
  link: {
    fromPad: (r, id, m) => send(r.host, { id, q: m }),
    fromHost: (r, m) => {
      const v = m.v, all = v && typeof v === 'object' && v.pads || {};
      for (const [id, p] of r.pads) send(p, { v: v && { ...v, pads: Object.hasOwn(all, id) ? { [id]: all[id] } : {} }, you: id });
    },
    padIn: () => {},
    padOut: (r, id) => send(r.host, { gone: id }),
    hostIn: () => {},
    hostOut: r => { for (const p of r.pads.values()) send(p, { v: null }); },
  },
  arena: {
    // "in" and "out" are the server's own words, so a phone may not say them.
    fromPad: (r, id, m) => { if (m.k !== 'in' && m.k !== 'out') send(r.host, { id, m }); },
    fromHost: (r, m) => send(r.pads.get(m.id), m.m),
    padIn: (r, id) => { send(r.host, { id, m: { k: 'in' } }); send(r.pads.get(id), { k: r.host ? 'host' : 'nohost' }); },
    padOut: (r, id) => send(r.host, { id, m: { k: 'out' } }),
    hostIn: r => { for (const [id, p] of r.pads) { send(r.host, { id, m: { k: 'in' } }); send(p, { k: 'host' }); } },
    hostOut: r => { for (const p of r.pads.values()) send(p, { k: 'nohost' }); },
  },
};

function join(ws, game, code, role, key) {
  const name = `${game.slug}/${code}`, wire = WIRES[game.wire];
  let r = rooms.get(name);
  if (!r) {
    if (rooms.size >= MAX_ROOMS) return ws.close(1013, 'full');
    rooms.set(name, r = { key: null, host: null, pads: new Map() });
  }
  const id = 'p' + nextId++;
  if (role === 'host') {
    if (r.host && r.key !== key) { ws.send('{"taken":1}'); return ws.close(); }      // someone else has this code
    const old = r.host;
    r.host = ws;
    r.key = key;
    if (old) { old.send('{"bye":1}'); old.close(); }                                 // same laptop, newer tab
    wire.hostIn(r);
  } else {
    if (r.pads.size >= MAX_PADS) return ws.close(1013, 'full');
    r.pads.set(id, ws);
    wire.padIn(r, id);
  }
  ws.on('message', (data, binary) => {
    ws.alive = true;
    if (binary) return;
    let m;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (role === 'pad') wire.fromPad(r, id, m); else if (r.host === ws) wire.fromHost(r, m);
  });
  ws.on('close', () => {
    if (role === 'pad') { if (r.pads.delete(id)) wire.padOut(r, id); }
    else if (r.host === ws) { r.host = null; wire.hostOut(r); }
    if (!r.host && !r.pads.size && rooms.get(name) === r) rooms.delete(name);
  });
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: false });
const server = http.createServer(serve);
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  let u, same = false;
  try { u = new URL(req.url, 'http://x'); same = new URL(req.headers.origin).host === req.headers.host; } catch (e) { /* refused below */ }
  const m = u && /^\/([a-z-]+)\/ws$/.exec(u.pathname), game = m && GAMES.get(m[1]);
  const q = k => u.searchParams.get(k) || '', role = u && q('role');
  if (!same || !game || !CODE.test(q('room')) || !['host', 'pad'].includes(role) || (role === 'host' && !q('key'))) { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); return; }
  wss.handleUpgrade(req, socket, head, ws => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    join(ws, game, q('room'), role, q('key').slice(0, 40));
  });
});

// A phone that was locked or lost signal doesn't say goodbye. Notice, and free its seat.
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000).unref();

server.listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
process.on('SIGTERM', () => { for (const ws of wss.clients) ws.close(1012); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
