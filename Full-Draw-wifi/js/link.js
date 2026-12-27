// The wire between phones and the laptop. Two carriers, one interface:
//   online  - the page's own live room (both devices open the same page)
//   local   - a WebSocket to server.js on your own Wi-Fi
// Everything sent is absolute state, so a lost message never sticks.
//
// phone -> laptop: { n: [press counters], r: [[id, clock, down]...] last few touches of the button, k: phone id, l: lag, t: clock }
// laptop -> phone: { phase, pads: { id: { ... } } }

export const PRESS = ['go', 'back', 'l', 'r', 'u', 'd', 'pause', 'bow', 'who', 'rel', 'aim'];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Link {
  constructor(role) {
    this.role = role;
    this.ok = false;
    this.why = 'Connecting…';
    this.pads = new Map();      // laptop side
    this.dead = new Map();
    this.info = null;           // phone side: last word from the laptop
    this.hosts = [];
    this.host = null;
    this.code = String(1000 + Math.floor(Math.random() * 9000));
    this.lag = 0;
    if (window.LOCAL) this.openSocket(); else this.openRoom();
  }

  // ---- laptop side, as the game sees it: phones that have a seat
  get list() { return [...this.pads.values()].filter(p => p.seat >= 0).sort((a, b) => a.seat - b.seat); }
  get count() { return this.list.length; }
  get way() { return this.ws ? 'wifi' : this.room ? 'room' : ''; }
  buzz(p, w) { if (p) p.bz = [(p.bz?.[0] || 0) + 1, w]; this.soon = true; }

  async openRoom() {
    if (!window.claude || !window.claude.use) { this.why = 'offline'; return; }
    const room = await window.claude.use('room').catch(() => null);
    if (!room) { this.why = 'offline'; return; }
    this.room = room;
    const fail = () => { this.ok = false; this.why = 'offline'; };
    room.onConnection?.(c => { this.ok = c; }, fail);
    room.onPeers(({ peers }) => this.role === 'host' ? this.readPads(peers) : this.readHosts(peers), fail);
    if (this.role === 'host') room.presence({ role: 'host', code: this.code }).catch(() => { });
  }

  readPads(peers) {
    const me = peers.find(p => p.sameTab), here = new Set();
    if (!me) return;
    for (const p of peers) {
      const q = p.presence;
      if (q.role !== 'pad' || q.to !== me.peer) continue;
      here.add(p.peer);
      this.take(p.peer, q);
    }
    for (const id of this.pads.keys()) if (!here.has(id)) this.pads.delete(id);
  }

  // Gone quiet. Its last message may still be lying about, so remember not to take that for a new phone.
  lose(id) { this.dead.set(id, this.pads.get(id)?.t); this.pads.delete(id); }

  take(id, q) {
    let pad = this.pads.get(id);
    const t = Number(q.t) || 0, now = performance.now();
    if (!pad && this.dead.get(id) === t) return;
    if (!pad) this.pads.set(id, pad = { id, n: null, t: -1, seen: 0, seat: -1, press: [], shots: [], rid: null });
    if (t === pad.t) return;
    pad.t = t;
    pad.seen = now;
    pad.lag = clamp(Number(q.l) || 0, 0, 400);
    pad.sid = String(q.k || '').slice(0, 12);
    const n = Array.isArray(q.n) ? q.n.map(v => Number(v) | 0) : [];
    // Counters: anything higher than last time is a fresh press.
    if (pad.n) PRESS.forEach((name, i) => { if ((n[i] | 0) > (pad.n[i] | 0) && pad.press.length < 6) pad.press.push(name); });
    pad.n = n;
    const r = Array.isArray(q.r) ? q.r.slice(-6).filter(Array.isArray) : [], top = r.reduce((m, e) => Math.max(m, Number(e[0]) || 0), 0);
    if (pad.rid === null) pad.rid = top;
    // When the button really went down: its age on the phone's clock, plus the trip here.
    for (const e of r) if ((Number(e[0]) || 0) > pad.rid) pad.shots.push({ when: now - clamp(t - (Number(e[1]) || 0), 0, 400) - pad.lag, down: !!e[2] });
    pad.rid = Math.max(pad.rid, top);
    this.onShot?.();
  }

  readHosts(peers) {
    const hosts = peers.filter(p => p.presence.role === 'host');
    this.hosts = hosts.map(p => ({ id: p.peer, code: String(p.presence.code || '').slice(0, 4), mine: p.isMe }));
    // Your own laptop wins; otherwise the only one there; otherwise ask.
    if (!hosts.some(p => p.peer === this.host)) {
      const mine = hosts.filter(p => p.isMe);
      this.host = mine.length ? mine[mine.length - 1].peer : hosts.length === 1 ? hosts[0].peer : null;
    }
    const h = hosts.find(p => p.peer === this.host), me = peers.find(p => p.sameTab);
    this.hear(h && h.presence.v, me && me.peer);
  }

  hear(v, me) {
    this.info = v && v.pads ? { phase: v.phase, me: v.pads[me] || null } : null;
    const e = this.info && this.info.me && this.info.me.e;
    if (Array.isArray(e) && e[0] !== this.lastEcho) {
      this.lastEcho = e[0];
      const rtt = performance.now() - e[0] - e[1];
      if (rtt > 0 && rtt < 5000) this.lag = this.lag ? this.lag * 0.8 + rtt / 2 * 0.2 : rtt / 2;
    }
    this.onHear?.();
  }

  openSocket() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=${this.role}`);
    ws.onopen = () => { this.ok = true; };
    ws.onclose = () => { this.ok = false; this.info = null; this.host = null; this.pads.clear(); if (!this.over) setTimeout(() => this.openSocket(), 800); };
    ws.onmessage = m => {
      const d = JSON.parse(m.data);
      if (d.bye) { this.over = true; this.why = 'other'; return; }           // the game was opened in another tab
      if (this.role === 'host') { if (d.gone) this.pads.delete(d.gone); else this.take(d.id, d.q); }
      else { this.host = d.v ? 'local' : null; this.hear(d.v, d.you); }
    };
  }

  // laptop -> phones
  tell(phase, per) {
    const now = performance.now(), pads = {};
    for (const [id, pad] of this.pads) pads[id] = { ...(per[id] || {}), bz: pad.bz, e: [pad.t, Math.round(now - pad.seen)] };
    const v = { phase, pads };
    if (this.ws) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ v })); }
    else if (this.room) this.room.presence({ v }).catch(() => { });
  }

  // phone -> laptop
  send(q) {
    if (this.ws) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(q)); }
    else if (this.room) this.room.presence({ role: 'pad', to: this.host, ...q }).catch(() => { });
  }
}
