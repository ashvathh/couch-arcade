// The phone, as a gamepad: two sticks, four face buttons, four shoulders.

const LABELS = {
  att: { pass: 'Pass', shoot: 'Shoot', thru: 'Through', lob: 'Lob', run: 'Sprint', fin: 'Curl', call: 'Send run', guard: 'Shield' },
  def: { pass: 'Contain', shoot: 'Tackle', thru: 'Keeper out', lob: 'Slide', run: 'Sprint', fin: '2nd man', call: 'Change', guard: 'Jockey' }
};

const Pad = {
  x: 0, y: 0, held: new Map(), n: PRESS.map(() => 0), r: [], id: 1, w: [1, 0, 0, 0], opts: { flip: false, edge: true }, last: '', lastAt: 0, buzzed: 0,

  start() {
    document.body.className = 'pad';
    try { Object.assign(this.opts, JSON.parse(localStorage.getItem('floodlit-pad') || '{}')); } catch (e) { /* fresh */ }
    this.sid = Math.random().toString(36).slice(2, 10);
    try { this.sid = sessionStorage.getItem('floodlit-sid') || this.sid; sessionStorage.setItem('floodlit-sid', this.sid); } catch (e) { /* fine */ }
    this.link = new Link('pad');
    this.wire();
    this.layout();
    addEventListener('resize', () => this.layout());
    setInterval(() => this.tick(), 33);
    setInterval(() => this.paint(), 100);
  },

  save() { try { localStorage.setItem('floodlit-pad', JSON.stringify(this.opts)); } catch (e) { /* fine */ } },
  buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no motor */ } },

  // Always landscape, even with rotation lock on.
  layout() {
    this.turned = innerHeight > innerWidth;
    const s = el('stage');
    s.classList.toggle('turned', this.turned);
    s.style.width = Math.max(innerWidth, innerHeight) + 'px';
    s.style.height = Math.min(innerWidth, innerHeight) + 'px';
  },
  at(e) { return this.turned ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]; },
  box(node) { const r = node.getBoundingClientRect(); return this.turned ? [r.top, innerWidth - r.right, r.height, r.width] : [r.left, r.top, r.width, r.height]; },

  event(...e) { this.r.push([this.id++, ...e]); if (this.r.length > 6) this.r.shift(); this.tick(true); },
  down(k) { return [...this.held.values()].some(h => h.k === k); },

  wire() {
    const stage = el('stage'), touches = new Map(), R = 50;
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (e.target.closest('#stage')) e.preventDefault(); }, { passive: false });
    addEventListener('pointerdown', () => { try { if (navigator.wakeLock && !this.lock) { this.lock = true; navigator.wakeLock.request('screen').then(l => l.addEventListener('release', () => { this.lock = false; }), () => { this.lock = false; }); } } catch (e) { /* fine */ } });
    const press = (id, k) => {
      this.held.set(id, { k, t: performance.now() });
      this.buzz(9);
      this.light();
      this.event(k, 1, 0, 0, 0);
    };
    const release = id => {
      const h = this.held.get(id);
      if (!h) return;
      this.held.delete(id);
      this.light();
      // Timed here, on the phone, so a slow network can't change how hard you hit it.
      if (!h.fired) this.event(h.k, 0, Math.round(clamp((performance.now() - h.t) / 850, 0, 1) * 100) / 100, this.down('fin') ? 1 : 0, this.down('call') ? 1 : 0);
    };
    this.hurry = () => { for (const h of this.held.values()) if (!h.fired && ['pass', 'shoot', 'thru', 'lob'].includes(h.k) && this.mode === 'att' && performance.now() - h.t > 900) { h.fired = true; this.buzz(18); this.event(h.k, 0, 1, this.down('fin') ? 1 : 0, this.down('call') ? 1 : 0); } };

    stage.addEventListener('pointerdown', e => {
      const p = this.at(e), b = e.target.closest('[data-k]'), left = e.target.closest('#lstick'), right = e.target.closest('#rstick'), sw = e.target.closest('#swipe');
      if (b) { press(e.pointerId, b.dataset.k); return; }
      if (left) {
        // Floating stick: it appears wherever the thumb lands.
        const q = this.box(el('lstick')), c = [clamp(p[0], q[0] + R, q[0] + q[2] - R), clamp(p[1], q[1] + R, q[1] + q[3] - R)];
        touches.set(e.pointerId, { kind: 'l', c });
        el('lbase').style.left = c[0] - q[0] + 'px';
        el('lbase').style.top = c[1] - q[1] + 'px';
        el('lstick').classList.add('on');
        this.stick(p, c, R);
      }
      if (right) touches.set(e.pointerId, { kind: 'r', c: p, live: true });
      if (sw) touches.set(e.pointerId, { kind: 's', c: p, t: performance.now() });
    });
    addEventListener('pointermove', e => {
      const t = touches.get(e.pointerId), p = this.at(e);
      if (t && t.kind === 'l') this.stick(p, t.c, R);
      if (t && t.kind === 'r') {
        const dx = p[0] - t.c[0], dy = p[1] - t.c[1], d = Math.hypot(dx, dy);
        el('rknob').style.transform = `translate(${clamp(dx, -24, 24)}px, ${clamp(dy, -24, 24)}px)`;
        if (d > 22 && t.live) { t.live = false; this.buzz(12); this.event('skill', Math.round(dx / d * 100) / 100, Math.round(dy / d * 100) / 100); }
        if (d < 10) t.live = true;
      }
      if (t && t.kind === 's') { const b = el('trail'), q = this.box(el('swipe')); b.style.left = p[0] - q[0] + 'px'; b.style.top = p[1] - q[1] + 'px'; b.style.opacity = 1; }
      // Slide between face buttons without lifting.
      const h = this.held.get(e.pointerId);
      if (h) { const n = document.elementFromPoint(e.clientX, e.clientY), b = n && n.closest('[data-k]'); if (b && b.dataset.k !== h.k && ['run', 'guard', 'fin', 'call'].includes(b.dataset.k) === ['run', 'guard', 'fin', 'call'].includes(h.k)) { release(e.pointerId); press(e.pointerId, b.dataset.k); } }
    });
    const up = e => {
      const t = touches.get(e.pointerId), p = this.at(e);
      touches.delete(e.pointerId);
      release(e.pointerId);
      if (!t) return;
      if (t.kind === 'l') { this.x = this.y = 0; this.rush = false; el('lstick').classList.remove('on'); el('lknob').style.transform = ''; this.light(); this.tick(true); }
      if (t.kind === 'r') el('rknob').style.transform = '';
      if (t.kind === 's' && e.type === 'pointerup') {
        el('trail').style.opacity = 0;
        const q = this.box(el('swipe')), dx = p[0] - t.c[0], dy = t.c[1] - p[1], d = Math.hypot(dx, dy), ms = Math.max(40, performance.now() - t.t);
        if (d < 30) return;
        const r = v => Math.round(v * 100) / 100;
        this.w = [this.w[0] + 1, r(clamp(dx / (q[2] * 0.26), -1, 1)), r(clamp((dy / q[3] - 0.18) * 1.7, 0, 1.25)), r(clamp(d / ms / 1.9, 0.2, 1))];
        this.buzz(30);
        this.tick(true);
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    document.querySelectorAll('[data-press]').forEach(b => b.addEventListener('click', () => { this.n[PRESS.indexOf(b.dataset.press)]++; this.buzz(12); this.tick(true); }));
    el('side').addEventListener('click', () => { this.opts.flip = !this.opts.flip; this.save(); this.paint(); });
    el('edge').addEventListener('click', () => { this.opts.edge = !this.opts.edge; this.save(); this.paint(); });
    el('hosts').addEventListener('click', e => { const b = e.target.closest('[data-host]'); if (b) this.link.host = b.dataset.host; });
    el('toScreen').addEventListener('click', () => { try { sessionStorage.setItem('floodlit-role', 'host'); } catch (e) { /* fine */ } location.hash = 'screen'; location.reload(); });
  },

  stick(p, c, R) {
    const dx = p[0] - c[0], dy = p[1] - c[1], d = Math.hypot(dx, dy), m = Math.min(1, d / R);
    const was = this.rush;
    this.x = d > 6 ? dx / d * m : 0;
    this.y = d > 6 ? dy / d * m : 0;
    this.rush = this.opts.edge && d > R * 1.35;
    el('lknob').style.transform = `translate(${this.x * R}px, ${this.y * R}px)`;
    // The base follows a thumb that wanders, so turning back is instant.
    if (d > R * 1.7) { const k = (d - R * 1.7) / d, q = this.box(el('lstick')); c[0] += dx * k; c[1] += dy * k; el('lbase').style.left = c[0] - q[0] + 'px'; el('lbase').style.top = c[1] - q[1] + 'px'; }
    if (was !== this.rush) { this.light(); if (this.rush) this.buzz(8); }
  },

  light() {
    const on = new Set([...this.held.values()].map(h => h.k));
    if (this.rush) on.add('run');
    document.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', on.has(b.dataset.k)));
  },

  tick(now) {
    this.hurry();
    if (!this.link.host) return;
    let b = 0;
    for (const h of this.held.values()) if (!h.fired) b |= 1 << KEYS.indexOf(h.k);
    if (this.rush) b |= 1 << KEYS.indexOf('run');
    const f = v => Math.round(v * 100) / 100, key = [f(this.x), f(this.y), b, this.n, this.id, this.w[0]].join('|'), t = performance.now();
    if (key === this.last && t - this.lastAt < 220) return;
    this.last = key;
    this.lastAt = t;
    this.link.send({ s: [f(this.x), f(this.y)], b, n: this.n, r: this.r, w: this.w, k: this.sid, t: Math.round(t * 10) / 10 });
  },

  paint() {
    const L = this.link, me = L.info && L.info.me, view = !L.host || !me || me.full ? 'join' : ['menu', 'play', 'swipe'].includes(me.view) ? me.view : 'menu', put = (id, t) => { const n = el(id); if (n.textContent !== t) n.textContent = t; };
    if (view !== this.view) { this.view = view; document.body.dataset.view = view; }
    document.body.dataset.flip = this.opts.flip ? 1 : 0;
    if (view === 'join') {
      const many = L.hosts.length > 1 && !L.host;
      put('joinMsg', L.why === 'offline' ? 'This view can’t reach the laptop. Sign in to Claude in this browser and reload.' : me && me.full ? 'Four players are already in. You’ll join when a seat is free.' : many ? 'Pick the number shown on your laptop:' : L.host ? 'Joining…' : 'Looking for your laptop. Open this same page there.');
      const sig = many ? L.hosts.map(h => h.id + h.code).join() : '';
      if (sig !== this.sig) { this.sig = sig; el('hosts').innerHTML = many ? L.hosts.map(() => '<button class="big"></button>').join('') : ''; if (many) [...el('hosts').children].forEach((b, k) => { b.dataset.host = L.hosts[k].id; b.textContent = L.hosts[k].code; }); }
      return;
    }
    el('stage').style.setProperty('--me', PLAYER_COLOURS[me.p] || '#fff');
    put('who', `P${(me.p | 0) + 1}`);
    put('whoName', String(me.name || ''));
    put('score', String(me.score || ''));
    put('hint', String(me.hint || ''));
    put('lag', L.lag ? `${Math.round(L.lag)} ms` : '');
    put('side', `Move stick: ${this.opts.flip ? 'right' : 'left'} side`);
    put('edge', `Sprint at stick edge: ${this.opts.edge ? 'on' : 'off'}`);
    this.mode = me.mode === 'def' ? 'def' : 'att';
    if (this.shown !== this.mode) { this.shown = this.mode; document.body.dataset.mode = this.mode; document.querySelectorAll('[data-k]').forEach(b => { b.querySelector('b').textContent = LABELS[this.mode][b.dataset.k]; }); }
    if (view === 'swipe') { put('swTitle', String(me.sw || '')); put('swTip', String(me.tip || '')); }
    if ((me.buzz | 0) > this.buzzed) this.buzz([40, 30, 80]);
    this.buzzed = me.buzz | 0;
  }
};
