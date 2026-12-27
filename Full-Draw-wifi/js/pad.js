// The phone: arrows and OK in the menus, one big release button while you shoot.
import { Link, PRESS } from './link.js';
const el = id => document.getElementById(id), put = (id, t) => { const n = el(id); if (n.textContent !== t) n.textContent = t; };

export const Pad = {
  n: PRESS.map(() => 0), r: [], id: 1, sid: '', last: '', lastAt: 0, buzzed: null, view: '',

  start() {
    document.body.className = 'pad';
    // A name for this phone that survives a reload, so it gets its own seat back.
    this.sid = Math.random().toString(36).slice(2, 10);
    try { this.sid = sessionStorage.getItem('fulldraw-sid') || this.sid; sessionStorage.setItem('fulldraw-sid', this.sid); } catch (e) { /* fine */ }
    this.link = new Link('pad');
    this.link.onHear = () => { this.felt(); this.paint(); };
    this.wire();
    el('toScreen').hidden = !!window.LOCAL;      // over Wi-Fi the game runs on the laptop
    setInterval(() => this.tick(), 33);
    setInterval(() => this.paint(), 120);
  },

  buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no motor */ } },

  press(name) { this.n[PRESS.indexOf(name)]++; this.buzz(12); this.tick(true); },

  shot(down, at) { this.r.push([this.id++, Math.round(at * 10) / 10, down]); if (this.r.length > 4) this.r.shift(); this.tick(true); },

  // Keep the phone awake: the proper way where the browser allows it, a silent looping clip where it does not.
  awake() {
    if (navigator.wakeLock) { if (!this.lock) { this.lock = true; navigator.wakeLock.request('screen').then(l => l.addEventListener('release', () => { this.lock = false; }), () => { this.lock = false; }); } return; }
    if (this.clip) return;
    const v = this.clip = document.createElement('video');
    v.setAttribute('playsinline', ''); v.loop = true; v.src = 'assets/awake.mp4'; v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:.01;left:0;top:0;pointer-events:none';
    document.body.append(v); v.play().catch(() => { this.clip = null; v.remove(); });
  },

  twang() {
    try {
      const c = this.ac ||= new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(), T = c.currentTime;
      o.type = 'triangle'; o.frequency.setValueAtTime(190, T); o.frequency.exponentialRampToValueAtTime(95, T + .16); g.gain.setValueAtTime(.25, T); g.gain.exponentialRampToValueAtTime(.001, T + .2);
      o.connect(g).connect(c.destination); o.start(T); o.stop(T + .22);
    } catch (e) { /* silent phone */ }
  },

  // What the laptop wants you to feel: full draw, a hit, a ten.
  felt() {
    const b = this.link.info?.me?.bz;
    if (!Array.isArray(b)) return;
    if (this.buzzed !== null && b[0] > this.buzzed) this.buzz({ full: 25, hit: 45, ten: [40, 50, 90], miss: 15, tick: 30 }[b[1]] || 20);
    this.buzzed = b[0];
  },

  wire() {
    addEventListener('pointerdown', () => this.awake());
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (e.target.closest('#play')) e.preventDefault(); }, { passive: false });
    // Presses count the moment the thumb lands. Arrows repeat while held.
    document.querySelectorAll('#pad [data-press]').forEach(b => {
      const n = b.dataset.press; let rep; const off = () => { clearInterval(rep); b.classList.remove('dn'); };
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('dn'); this.press(n); clearInterval(rep); if (/^[lrud]$/.test(n)) rep = setInterval(() => this.press(n), 330); });
      for (const x of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(x, off);
    });
    const R = el('rel');
    R.addEventListener('pointerdown', e => { e.preventDefault(); const now = performance.now(); this.held = e.pointerId; R.classList.add('dn'); this.shot(1, Math.min(now, e.timeStamp > 0 && now - e.timeStamp < 400 ? e.timeStamp : now)); this.buzz(14); if (this.link.info?.me?.full) this.twang(); });
    for (const x of ['pointerup', 'pointercancel']) addEventListener(x, e => { if (e.pointerId !== this.held) return; this.held = null; R.classList.remove('dn'); this.shot(0, performance.now()); });
    el('hosts').addEventListener('click', e => { const b = e.target.closest('[data-host]'); if (b) this.link.host = b.dataset.host; });
    el('toScreen').addEventListener('click', () => { try { sessionStorage.setItem('fulldraw-role', 'host'); } catch (e) { /* fine */ } location.hash = 'screen'; location.reload(); });
  },

  tick(now) {
    if (!this.link.host) return;
    const key = this.n + '|' + this.id, t = performance.now();
    if (!now && key === this.last && t - this.lastAt < 200) return;
    this.last = key; this.lastAt = t;
    this.link.send({ n: this.n, r: this.r, k: this.sid, l: Math.round(this.link.lag), t: Math.round(t * 10) / 10 });
  },

  paint() {
    const L = this.link, i = L.info, me = i && i.me, view = !L.host || !me || me.full8 ? 'join' : i.phase === 'play' ? 'play' : 'menu';
    if (view !== this.view) { this.view = view; document.body.dataset.view = view; if (view !== 'join') this.tick(true); }
    if (view === 'join') {
      const many = L.hosts.length > 1 && !L.host;
      put('joinMsg', L.why === 'offline' ? 'This view can’t reach the laptop. Sign in to Claude in this browser and reload.' : me && me.full8 ? 'Every place is taken. You’ll join as soon as one is free.' : many ? 'Pick the number shown on your laptop:' : L.host ? 'Joining…' : window.LOCAL ? 'Looking for your laptop. Is the game still open there?' : 'Looking for your laptop. Open this same page there.');
      const sig = many ? L.hosts.map(h => h.id + h.code).join() : '';
      if (sig !== this.sig) { this.sig = sig; el('hosts').replaceChildren(...(many ? L.hosts.map(h => { const b = document.createElement('button'); b.className = 'big'; b.dataset.host = h.id; b.textContent = h.code; return b; }) : [])); }
      return;
    }
    el('pad').style.setProperty('--me', String(me.c || '#ffd21f'));
    put('padWho', `Player ${(me.p | 0) + 1}`); put('padName', String(me.name || '')); put('padHint', String(me.hint || ''));
    put('padBow', `Bow in ${me.bow === 'R' ? 'right' : 'left'} hand`); put('padRel', me.hold ? 'Hold, then let go' : 'Press to release');
    const lag = L.lag ? `${Math.round(L.lag)} ms` : ''; put('padLag', lag); put('padLag2', lag);
    put('padScore', String(me.score || '')); put('relMsg', String(me.msg || '')); el('relMsg').dataset.tone = String(me.tone || '');
    put('relWord', me.aim ? 'Set' : me.hold ? 'Hold' : 'Release'); put('relTip', String(me.tip || ''));
    const R = el('rel'); R.classList.toggle('on', !!me.on); R.classList.toggle('full', !!me.full);
  }
};
