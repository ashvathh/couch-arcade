// The phone: a steering wheel you tilt, or a thumb pad you slide.

const Pad = {
  held: 0, wantTilt: true, flip: false, permState: 'none', sid: '', n: PRESS.map(() => 0), steer: 0, tilt: 0, zero: null, mode: 'thumb', autoGas: true, help: true, thumbs: {}, last: '', lastAt: 0, buzzed: 0,

  start() {
    document.body.className = 'pad';
    this.link = new Link('pad');
    try { Object.assign(this, JSON.parse(localStorage.getItem('windup-pad') || '{}')); } catch (e) { /* fresh start */ }
    this.mode = 'thumb';
    // A name for this phone that survives a reload, so it gets its own seat back.
    try { this.sid = sessionStorage.getItem('windup-sid') || Math.random().toString(36).slice(2, 10); sessionStorage.setItem('windup-sid', this.sid); } catch (e) { this.sid = Math.random().toString(36).slice(2, 10); }
    this.gate();
    this.wire();
    this.layout();
    addEventListener('resize', () => this.layout());
    setInterval(() => this.tick(), 33);
    setInterval(() => this.paint(), 120);
  },

  save() { try { localStorage.setItem('windup-pad', JSON.stringify({ autoGas: this.autoGas, help: this.help, wantTilt: this.wantTilt, flip: this.flip })); } catch (e) { /* fine */ } },

  // The driving screen always reads in landscape, even with rotation lock on.
  layout() {
    this.turned = innerHeight > innerWidth;
    const s = el('stage');
    s.classList.toggle('turned', this.turned);
    s.style.width = Math.max(innerWidth, innerHeight) + 'px';
    s.style.height = Math.min(innerWidth, innerHeight) + 'px';
  },

  // The hosted page has its own permission for motion. Look it up early, because
  // iPhones insist that their own prompt follows directly from a tap.
  async gate() {
    if (window.LOCAL || !window.claude || !window.claude.use) return;
    this.perm = await window.claude.use('permissions').catch(() => null);
    if (this.perm) this.permState = await Promise.resolve(this.perm.state('motion')).catch(() => 'prompt');
  },

  async askTilt() {
    this.asked = true;
    // Three gates, any of which may be missing: the page's own, then iOS's, then silence.
    const D = window.DeviceMotionEvent, note = el('tiltNote');
    if (!D) { note.textContent = 'This phone has no motion sensor the browser can use. Thumb steering works instead.'; return; }
    try {
      if (this.perm && this.permState === 'unavailable') throw new Error('unavailable');
      if (this.perm && this.permState !== 'granted') {
        await this.perm.request(['motion']);
        this.permState = await Promise.resolve(this.perm.state('motion')).catch(() => 'prompt');
      }
      if (D.requestPermission && await D.requestPermission() !== 'granted') throw new Error('denied');
    } catch (e) {
      note.textContent = e && e.message === 'denied' ? 'Motion was turned down, so you have thumb steering. Reload to be asked again.'
        : 'Tilt isn’t available here. Open this page in Safari or Chrome rather than inside an app. Thumb steering works meanwhile.';
      return;
    }
    let heard = false;
    if (!this.listening) {
      this.listening = true;
      addEventListener('devicemotion', e => {
        const g = e.accelerationIncludingGravity;
        if (!g || g.x === null) return;
        heard = true;
        this.sensor = true;
        // Gravity across the face of the phone: its angle is the wheel's angle.
        this.gx = this.gx === undefined ? g.x : this.gx * 0.55 + g.x * 0.45;
        this.gy = this.gy === undefined ? g.y : this.gy * 0.55 + g.y * 0.45;
        if (Math.hypot(this.gx, this.gy) > 2.2) {
          const a = Math.atan2(this.gy, this.gx);
          // Level = whichever long edge is down, unless you have set your own centre.
          const zero = this.zero !== null ? this.zero : Math.abs(a) < Math.PI / 2 ? 0 : Math.PI;
          const d = Math.atan2(Math.sin(a - zero), Math.cos(a - zero)) * 180 / Math.PI;
          const soft = Math.sign(d) * Math.max(0, Math.abs(d) - 2.5) / 33;
          this.tilt = clamp(Math.sign(soft) * Math.pow(Math.abs(soft), 1.15), -1, 1);
          this.angle = a;
        }
      });
    }
    setTimeout(() => {
      if (heard || this.sensor) { this.mode = 'tilt'; note.textContent = ''; this.paint(); }
      else note.textContent = 'No motion readings are arriving. Open this page in Safari or Chrome rather than inside an app. Thumb steering works meanwhile.';
    }, 700);
  },

  press(name) {
    if (name !== 'pause' && this.wantTilt && !this.asked) this.askTilt();
    this.n[PRESS.indexOf(name)]++;
    this.buzz(12);
    this.tick(true);
  },

  buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no motor */ } },

  wire() {
    const wake = () => { try { if (navigator.wakeLock && !this.lock) navigator.wakeLock.request('screen').then(l => { this.lock = l; l.addEventListener('release', () => { this.lock = null; }); }, () => {}); } catch (e) { /* fine */ } };
    addEventListener('pointerdown', wake);
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (e.target.closest('#stage')) e.preventDefault(); }, { passive: false });
    // Held buttons: follow each finger, so sliding from Gas to Brake works.
    const under = e => { const t = document.elementFromPoint(e.clientX, e.clientY); return t && t.closest('[data-hold]'); };
    const holds = new Map();
    const settle = () => {
      this.held = 0;
      for (const b of holds.values()) if (b) this.held |= BTN[b.dataset.hold];
      document.querySelectorAll('[data-hold]').forEach(b => b.classList.toggle('on', [...holds.values()].includes(b)));
      this.tick(true);
    };
    const stage = el('stage');
    stage.addEventListener('pointerdown', e => {
      const b = under(e);
      if (b) { holds.set(e.pointerId, b); this.buzz(10); settle(); return; }
      if (e.target.closest('#wheel') && this.mode === 'thumb') {
        this.thumb = { id: e.pointerId, x: this.along(e) };
        el('wheel').classList.add('on');
      }
    });
    addEventListener('pointermove', e => {
      if (holds.has(e.pointerId)) { const b = under(e); if (b !== holds.get(e.pointerId)) { holds.set(e.pointerId, b); settle(); } }
      if (this.thumb && this.thumb.id === e.pointerId) {
        const d = (this.along(e) - this.thumb.x) / 62;
        this.steer = clamp(Math.sign(d) * Math.pow(Math.min(1, Math.abs(d)), 1.2), -1, 1);
        // Pushing past the end drags the centre along, so reversing is instant.
        if (Math.abs(d) > 1) this.thumb.x += (d - Math.sign(d)) * 62;
      }
    });
    const up = e => {
      if (holds.delete(e.pointerId)) settle();
      if (this.thumb && this.thumb.id === e.pointerId) { this.thumb = null; this.steer = 0; el('wheel').classList.remove('on'); }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    document.querySelectorAll('[data-press]').forEach(b => b.addEventListener('click', () => this.press(b.dataset.press)));
    el('useTilt').addEventListener('click', () => { this.wantTilt = this.mode !== 'tilt'; this.save(); if (!this.wantTilt) this.mode = 'thumb'; else if (this.sensor) this.mode = 'tilt'; else this.askTilt(); this.paint(); });
    el('centre').addEventListener('click', () => { if (this.angle !== undefined) { this.zero = this.angle; this.buzz(25); } });
    el('autoGas').addEventListener('click', () => { this.autoGas = !this.autoGas; this.save(); this.paint(); });
    el('side').addEventListener('click', () => { this.flip = !this.flip; this.save(); this.buzz(12); this.paint(); });
    el('help').addEventListener('click', () => { this.help = !this.help; this.save(); this.paint(); });
    el('hosts').addEventListener('click', e => { const b = e.target.closest('[data-host]'); if (b) this.link.host = b.dataset.host; });
    el('toScreen').addEventListener('click', () => { try { sessionStorage.setItem('windup-role', 'host'); } catch (e) { /* fine */ } location.hash = 'screen'; location.reload(); });
  },

  along(e) { return this.turned ? e.clientY : e.clientX; },

  tick(now) {
    if (!this.link.host) return;
    const s = this.mode === 'tilt' ? this.tilt : this.steer;
    let b = this.held;
    if (this.autoGas && !(b & BTN.brake)) b |= BTN.gas;
    const key = s.toFixed(2) + '|' + b + '|' + this.n + this.help, t = performance.now();
    if (key === this.last && t - this.lastAt < 220) return;
    this.last = key;
    this.lastAt = t;
    this.link.send({ s: Math.round(s * 100) / 100, b, n: this.n, h: this.help ? 1 : 0, k: this.sid, t: Math.round(t * 10) / 10 });
    el('rim').style.transform = `rotate(${s * 75}deg)`;
  },

  paint() {
    const L = this.link, i = L.info, me = i && i.me, view = !L.host ? 'join' : !me || me.full ? 'join' : i.phase === 'race' ? 'drive' : 'menu';
    if (view !== this.view) { this.view = view; document.body.dataset.view = view; }
    if (view === 'join') {
      const many = L.hosts.length > 1 && !L.host;
      el('joinMsg').textContent = L.why === 'offline' ? 'This view can’t reach the laptop. Sign in to Claude in this browser and reload.'
        : me && me.full ? 'Four players are already in. You’ll join as soon as a seat is free.'
          : many ? 'Pick the number shown on your laptop:' : L.host ? 'Joining…' : 'Looking for your laptop. Open this same page there.';
      const sig = many ? L.hosts.map(h => h.id + h.code).join() : '';
      if (sig !== this.sig) {
        this.sig = sig;
        el('hosts').innerHTML = many ? L.hosts.map(() => '<button class="big"></button>').join('') : '';
        if (many) [...el('hosts').children].forEach((b, k) => { b.dataset.host = L.hosts[k].id; b.textContent = L.hosts[k].code; });
      }
      return;
    }
    const c = PLAYER_COLOURS[me.p] || '#fff';
    el('stage').style.setProperty('--me', c);
    el('who').textContent = `Player ${me.p + 1}`;
    el('whoName').textContent = String(me.name || '');
    el('hint').textContent = String(me.hint || '');
    el('place').textContent = me.place ? ordinal(me.place) : '';
    el('lapNo').textContent = String(me.lap || '');
    const it = GADGETS[me.item] ? me.item : '';
    if (it !== this.item) { this.item = it; el('itemIcon').innerHTML = it ? icon(it) : ''; el('itemName').textContent = it ? GADGETS[it].name : 'Gadget'; el('itemBtn').classList.toggle('full', !!it); }
    el('driftBtn').dataset.wind = me.wind || 0;
    if ((me.buzz | 0) > this.buzzed) this.buzz([40, 30, 70]);
    this.buzzed = me.buzz | 0;
    el('useTilt').textContent = this.mode === 'tilt' ? 'Switch to thumb steering' : 'Turn on tilt steering';
    // Thumb steering: which side the wheel is on. Tilt: which side Drift is on.
    el('side').textContent = `${this.mode === 'tilt' ? 'Drift button' : 'Steering'}: ${this.flip ? 'right' : 'left'} side`;
    document.body.dataset.side = this.flip ? 'right' : 'left';
    document.body.dataset.mode = this.mode;
    document.body.dataset.gas = this.autoGas ? 'auto' : 'manual';
    el('autoGas').setAttribute('aria-pressed', this.autoGas);
    el('help').setAttribute('aria-pressed', this.help);
    el('lag').textContent = L.lag ? `${Math.round(L.lag)} ms` : '';
  }
};
