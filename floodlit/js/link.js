// The wire between phones and the laptop. Two carriers, one interface:
//   online  - the page's own live room (both devices open the same page)
//   local   - a WebSocket to server.js on your own Wi-Fi
// Everything sent is the full current state, so a lost message never sticks.
//
// phone -> laptop: { s: [x, y] stick, b: held buttons, r: last few presses, w: last swipe,
//                    n: [menu counters], k: phone id, t: clock }
// laptop -> phone: { v: view, pads: { id: { ... } } }

const KEYS = ['pass', 'shoot', 'thru', 'lob', 'run', 'fin', 'call', 'guard'];
const PRESS = ['go', 'back', 'l', 'r', 'u', 'd', 'pause'];

class Link {
  constructor(role) {
    this.role = role;
    this.ok = false;
    this.why = '';
    this.pads = new Map();
    this.info = null;
    this.hosts = [];
    this.host = null;
    this.code = String(1000 + Math.floor(Math.random() * 9000));
    this.lag = 0;
    if (window.LOCAL) this.openSocket(); else this.openRoom();
  }

  async openRoom() {
    if (!window.claude || !window.claude.use) { this.why = 'offline'; return; }
    const room = await window.claude.use('room').catch(() => null);
    if (!room) { this.why = 'offline'; return; }
    this.room = room;
    const fail = () => { this.ok = false; this.why = 'offline'; };
    room.onConnection(c => { this.ok = c; }, fail);
    room.onPeers(({ peers }) => this.role === 'host' ? this.readPads(peers) : this.readHosts(peers), fail);
    if (this.role === 'host') room.presence({ role: 'host', code: this.code }).catch(() => {});
  }

  readPads(peers) {
    const me = peers.find(p => p.sameTab), here = new Set();
    if (!me) return;
    for (const p of peers) {
      const q = p.presence;
      if (p.kind !== 'viewer' || q.role !== 'pad' || q.to !== me.peer) continue;
      here.add(p.peer);
      this.take(p.peer, q);
    }
    for (const id of this.pads.keys()) if (!here.has(id)) this.pads.delete(id);
  }

  // Everything from a phone is checked before use.
  take(id, q) {
    const num = v => Number.isFinite(Number(v)) ? Number(v) : 0, t = num(q.t);
    let pad = this.pads.get(id);
    if (!pad) this.pads.set(id, pad = { id, n: null, t: -1, seen: 0, press: [], ev: [], evAt: null, swipe: null, swAt: null });
    if (t === pad.t) return;
    pad.t = t;
    pad.seen = performance.now();
    const s = Array.isArray(q.s) ? q.s : [0, 0];
    pad.x = clamp(num(s[0]), -1, 1);
    pad.y = clamp(num(s[1]), -1, 1);
    pad.held = num(q.b) | 0;
    pad.sid = String(q.k || '').slice(0, 12);
    const n = Array.isArray(q.n) ? q.n.map(v => num(v) | 0) : [];
    if (pad.n) PRESS.forEach((name, i) => { if ((n[i] | 0) > (pad.n[i] | 0) && pad.press.length < 6) pad.press.push(name); });
    pad.n = n;
    // [id, key, down, power, finesse, call] or [id, 'skill', x, y]
    const r = Array.isArray(q.r) ? q.r.slice(0, 8) : [], top = r.reduce((m, e) => Math.max(m, num(e && e[0])), 0);
    if (pad.evAt === null) pad.evAt = top;
    for (const e of r) {
      if (!Array.isArray(e) || num(e[0]) <= pad.evAt) continue;
      if (e[1] === 'skill') pad.ev.push({ k: 'skill', x: clamp(num(e[2]), -1, 1), z: clamp(num(e[3]), -1, 1) });
      else if (KEYS.includes(e[1])) pad.ev.push({ k: e[1], down: !!e[2], pow: clamp(num(e[3]), 0, 1), fin: !!e[4], call: !!e[5] });
    }
    pad.evAt = Math.max(pad.evAt, top);
    if (pad.ev.length > 12) pad.ev.splice(0, pad.ev.length - 12);
    if (Array.isArray(q.w)) {
      if (pad.swAt !== null && num(q.w[0]) > pad.swAt) pad.swipe = { x: clamp(num(q.w[1]), -1, 1), y: clamp(num(q.w[2]), 0, 1.3), pow: clamp(num(q.w[3]), 0, 1) };
      pad.swAt = num(q.w[0]);
    }
  }

  readHosts(peers) {
    const hosts = peers.filter(p => p.presence.role === 'host');
    this.hosts = hosts.map(p => ({ id: p.peer, code: String(p.presence.code || '').slice(0, 4), mine: p.isMe }));
    if (!hosts.some(p => p.peer === this.host)) {
      const mine = hosts.filter(p => p.isMe);
      this.host = mine.length ? mine[mine.length - 1].peer : hosts.length === 1 ? hosts[0].peer : null;
    }
    const h = hosts.find(p => p.peer === this.host), me = peers.find(p => p.sameTab);
    this.hear(h && h.presence.v, me && me.peer);
  }

  hear(v, me) {
    this.info = v && v.pads ? { me: v.pads[me] || null } : null;
    const e = this.info && this.info.me && this.info.me.e;
    if (Array.isArray(e) && e[0] !== this.lastEcho) {
      this.lastEcho = e[0];
      const rtt = performance.now() - e[0] - e[1];
      if (rtt > 0 && rtt < 5000) this.lag = this.lag ? this.lag * 0.8 + rtt / 2 * 0.2 : rtt / 2;
    }
  }

  openSocket() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=${this.role}`);
    ws.onopen = () => { this.ok = true; };
    ws.onclose = () => { this.ok = false; this.info = null; this.pads.clear(); setTimeout(() => this.openSocket(), 800); };
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (this.role === 'host') { if (d.gone) this.pads.delete(d.gone); else this.take(d.id, d.q); }
      else { this.host = d.v ? 'local' : null; this.hear(d.v, d.you); }
    };
  }

  tell(per) {
    const now = performance.now(), pads = {};
    for (const [id, pad] of this.pads) pads[id] = { ...(per[id] || { full: 1 }), e: [pad.t, Math.round(now - pad.seen)] };
    const v = { pads };
    if (this.ws) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ v })); }
    else if (this.room) this.room.presence({ v }).catch(() => {});
  }

  send(q) {
    if (this.ws) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(q)); }
    else if (this.room) this.room.presence({ role: 'pad', to: this.host, ...q }).catch(() => {});
  }
}
