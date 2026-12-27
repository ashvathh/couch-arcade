// The phone: a racket you swing, or a thumb pad with shot buttons.
// The layout follows the racket hand.

const Pad = {
  wantSwing: true, hand: 1, sense: 1, sid: '', n: PRESS.map(() => 0), w: [0, 0, 0, 0, 0, 0], x: 0, y: 0, kind: 0, mode: 'thumb', permState: 'none', last: '', lastAt: 0, seenHit: null, picked: false,

  start() {
    document.body.className = 'pad';
    try { const s = JSON.parse(localStorage.getItem('tramline-pad') || '{}'); if (s.hand) { this.hand = s.hand; this.picked = true; } if (s.sense) this.sense = s.sense; if (s.wantSwing !== undefined) this.wantSwing = s.wantSwing; if (s.taught && s.taught.fore && s.taught.back) this.taught = s.taught; } catch (e) { /* fresh start */ }
    try { this.sid = sessionStorage.getItem('tramline-sid') || Math.random().toString(36).slice(2, 10); sessionStorage.setItem('tramline-sid', this.sid); } catch (e) { this.sid = Math.random().toString(36).slice(2, 10); }
    this.link = new Link('pad');
    this.link.onHear = () => this.felt();
    this.swing = new Swing(s => this.swung(s));
    this.swing.sense = this.sense;
    this.swing.taught = this.taught || null;
    this.gate();
    this.wire();
    setInterval(() => this.tick(), 33);
    setInterval(() => this.paint(), 110);
  },

  save() { try { localStorage.setItem('tramline-pad', JSON.stringify({ hand: this.hand, sense: this.sense, wantSwing: this.wantSwing, taught: this.swing.taught })); } catch (e) { /* fine */ } },

  // The hosted page has its own permission for motion. Look it up early, because
  // iPhones insist that their own prompt follows directly from a tap.
  async gate() {
    if (window.LOCAL || !window.claude || !window.claude.use) return;
    this.perm = await window.claude.use('permissions').catch(() => null);
    if (this.perm) this.permState = await Promise.resolve(this.perm.state('motion')).catch(() => 'prompt');
  },

  async askMotion() {
    this.asked = true;
    const D = window.DeviceMotionEvent, note = el('padNote');
    if (!D) { note.textContent = 'This phone has no motion sensor the browser can use. The shot buttons work instead.'; return; }
    try {
      if (this.perm && this.permState === 'unavailable') throw new Error('unavailable');
      if (this.perm && this.permState !== 'granted') { await this.perm.request(['motion']); this.permState = await Promise.resolve(this.perm.state('motion')).catch(() => 'prompt'); }
      if (D.requestPermission && await D.requestPermission() !== 'granted') throw new Error('denied');
    } catch (e) {
      note.textContent = e && e.message === 'denied' ? 'Motion was turned down, so you have shot buttons. Reload to be asked again.' : 'Swinging isn’t available here. Open this page in Safari or Chrome rather than inside an app. The shot buttons work meanwhile.';
      return;
    }
    if (!this.listening) {
      this.listening = true;
      addEventListener('devicemotion', e => { if (this.swing.feed(e, performance.now())) this.sensor = true; });
    }
    setTimeout(() => {
      if (this.sensor) { this.mode = 'swing'; note.textContent = 'Swing control is on. Hold the phone firmly, like a racket handle.'; }
      else note.textContent = 'No motion readings are arriving. Open this page in Safari or Chrome rather than inside an app. The shot buttons work meanwhile.';
      this.paint();
    }, 700);
  },

  swung(s) {
    if (this.mode !== 'swing') return;
    if (this.lesson) { this.study(s); return; }
    const side = this.swing.side(s.shape, this.hand);
    // On the wire: + is a swing from the player's right to left, whichever hand it is.
    this.shoot(s.at, s.power, side * this.hand, s.lift);
    el('meter').style.setProperty('--p', Math.round(s.power * 100) + '%');
    el('meterText').textContent = `${side > 0 ? 'Forehand' : side < 0 ? 'Backhand' : 'Swing'}, ${Math.round(s.power * 100)}% speed`;
  },

  // ---- teaching it your own forehand and backhand ----

  teach() {
    if (this.mode !== 'swing') {
      el('padNote').textContent = 'Turning on swing control first. Tap Teach it my swings again once it is on.';
      this.wantSwing = true;
      if (this.sensor) this.mode = 'swing'; else this.askMotion();
      return;
    }
    this.lesson = { fore: [], back: [], best: null };
    this.paintLesson('Swing as you would at a real ball, then pause before the next one.');
  },

  // The racket goes back first, so wait a moment and keep the strongest movement.
  study(s) {
    const L = this.lesson;
    if (L.done) return;
    if (!L.best || s.peak > L.best.peak) L.best = s;
    clearTimeout(L.timer);
    L.timer = setTimeout(() => {
      const list = L.fore.length < 3 ? L.fore : L.back;
      list.push(L.best.shape);
      L.best = null;
      this.buzz(40);
      if (this.snd) this.snd.tick(1);
      if (L.back.length < 3) { this.paintLesson(L.fore.length === 3 && !L.back.length ? 'Good. Now swing from the other side.' : 'Got it. Again.'); return; }
      if (this.swing.learn(L.fore, L.back)) {
        L.done = true;
        this.save();
        if (this.snd) this.snd.ok();
        this.paintLesson('The game knows your forehand and backhand now.');
        setTimeout(() => { this.lesson = null; this.paint(); }, 1600);
      } else {
        this.lesson = { fore: [], back: [], best: null };
        this.paintLesson('Those looked too alike to tell apart. Keep the same grip and try again.');
      }
    }, 650);
  },

  paintLesson(sub) {
    const L = this.lesson, fore = L.fore.length < 3, n = fore ? L.fore.length : L.back.length;
    el('teachText').textContent = L.done ? 'All set' : `${fore ? 'Forehand' : 'Backhand'} ${n + 1} of 3`;
    el('teachSide').textContent = L.done ? '' : (fore ? this.hand > 0 : this.hand < 0) ? 'Ball on your right. Swing right to left.' : 'Ball on your left. Swing left to right.';
    el('teachSub').textContent = sub;
    this.paint();
  },

  shoot(at, power, yaw, lift, kind = this.kind) {
    // A clear high-to-low swing is a slice, as it would be with a racket.
    if (kind === 0 && lift < -1.7) kind = 2;
    this.w = [this.w[0] + 1, Math.round(at * 10) / 10, Math.round(power * 100) / 100, Math.round(yaw * 100) / 100, Math.round(lift * 100) / 100, kind];
    this.kind = 0;
    this.tick(true);
  },

  press(name) {
    if (this.wantSwing && !this.asked) this.askMotion();
    this.n[PRESS.indexOf(name)]++;
    this.buzz(12);
    this.tick(true);
  },

  buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no motor */ } },

  // The laptop says the strings met the ball: feel it and hear it in your hand.
  felt() {
    const me = this.link.info && this.link.info.me;
    if (!me) return;
    if (this.seenHit !== null && (me.hit | 0) > this.seenHit) {
      this.buzz(me.hp > 0.7 ? 55 : 30);
      if (this.snd) this.snd.strings(Number(me.hp) || 0.5, Number(me.hq) || 1, 0);
    }
    this.seenHit = me.hit | 0;
    if (me.hand && me.hand !== this.hand) { this.hand = me.hand === -1 ? -1 : 1; this.picked = true; this.swing.taught = null; this.save(); }
  },

  wire() {
    const wake = () => {
      if (!this.snd) { this.snd = new Sound(); this.snd.voice = false; } this.snd.wake();
      try { if (navigator.wakeLock && !this.lock) navigator.wakeLock.request('screen').then(l => { this.lock = l; l.addEventListener('release', () => { this.lock = null; }); }, () => {}); } catch (e) { /* fine */ }
    };
    addEventListener('pointerdown', wake);
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (e.target.closest('#play')) e.preventDefault(); }, { passive: false });
    document.querySelectorAll('[data-press]').forEach(b => b.addEventListener('click', () => this.press(b.dataset.press)));
    // Shot buttons: pick the next shot when swinging, play it at once when not.
    document.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('pointerdown', () => {
      const k = Number(b.dataset.kind);
      this.buzz(10);
      if (this.mode === 'swing') this.kind = this.kind === k ? 0 : k;
      else this.shoot(performance.now(), [0.72, 0.92, 0.55, 0.6, 0.5][k], 0, 0, k);
      this.paint();
    }));
    el('toss').addEventListener('pointerdown', () => { this.buzz(12); this.shoot(performance.now(), 0.8, 0, 0, this.kind); });
    const aim = el('aim');
    let id = null, ox = 0, oy = 0;
    const move = e => { const d = v => clamp(v / 56, -1, 1); this.x = d(e.clientX - ox); this.y = d(oy - e.clientY); el('nub').style.transform = `translate(${this.x * 56}px, ${-this.y * 56}px)`; };
    aim.addEventListener('pointerdown', e => { id = e.pointerId; ox = e.clientX; oy = e.clientY; aim.classList.add('on'); try { aim.setPointerCapture(id); } catch (q) { /* fine */ } });
    aim.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    const up = e => { if (e.pointerId !== id) return; id = null; this.x = this.y = 0; aim.classList.remove('on'); el('nub').style.transform = ''; this.tick(true); };
    aim.addEventListener('pointerup', up); aim.addEventListener('pointercancel', up);
    el('useSwing').addEventListener('click', () => { this.wantSwing = this.mode !== 'swing'; this.save(); if (!this.wantSwing) { this.mode = 'thumb'; el('padNote').textContent = 'Using shot buttons. Press them as the ring closes.'; } else if (this.sensor) this.mode = 'swing'; else this.askMotion(); this.paint(); });
    el('sense').addEventListener('click', () => { const s = [0.8, 1, 1.3]; this.sense = s[(s.indexOf(this.sense) + 1) % 3]; this.swing.sense = this.sense; this.save(); this.paint(); });
    el('teachGo').addEventListener('click', () => this.teach());
    el('teachStop').addEventListener('click', () => { clearTimeout(this.lesson && this.lesson.timer); this.lesson = null; this.paint(); });
    el('hosts').addEventListener('click', e => { const b = e.target.closest('[data-host]'); if (b) this.link.host = b.dataset.host; });
    el('toScreen').addEventListener('click', () => { try { sessionStorage.setItem('tramline-role', 'host'); } catch (e) { /* fine */ } location.hash = 'screen'; location.reload(); });
  },

  tick(now) {
    if (!this.link.host) return;
    const key = [this.x.toFixed(2), this.y.toFixed(2), this.n, this.w[0], this.hand].join('|'), t = performance.now();
    if (!now && key === this.last && t - this.lastAt < 200) return;
    this.last = key;
    this.lastAt = t;
    this.link.send({ s: Math.round(this.x * 100) / 100, u: Math.round(this.y * 100) / 100, n: this.n, w: this.w, h: this.picked ? this.hand : 0, k: this.sid, l: Math.round(this.link.lag), t: Math.round(t * 10) / 10 });
  },

  paint() {
    const L = this.link, i = L.info, me = i && i.me, view = !L.host || !me || me.full ? 'join' : i.phase === 'play' ? 'play' : 'menu';
    if (view !== 'menu') this.lesson = null;
    el('teach').hidden = !this.lesson;
    document.body.dataset.view = view;
    document.body.dataset.side = this.hand < 0 ? 'left' : 'right';
    document.body.dataset.mode = this.mode;
    if (view === 'join') {
      const many = L.hosts.length > 1 && !L.host;
      el('joinMsg').textContent = L.why === 'offline' ? 'This view can’t reach the laptop. Sign in to Claude in this browser and reload.' : me && me.full ? 'Two players are already in. You’ll join as soon as a place is free.' : many ? 'Pick the number shown on your laptop:' : L.host ? 'Joining…' : 'Looking for your laptop. Open this same page there.';
      const sig = many ? L.hosts.map(h => h.id + h.code).join() : '';
      if (sig !== this.sig) { this.sig = sig; el('hosts').replaceChildren(...(many ? L.hosts.map(h => { const b = document.createElement('button'); b.className = 'big'; b.dataset.host = h.id; b.textContent = h.code; return b; }) : [])); }
      return;
    }
    el('padWho').textContent = `Player ${(me.p | 0) + 1}`;
    el('padScore').textContent = String(me.score || '');
    el('padHint').textContent = String(me.hint || '');
    el('padName').textContent = String(me.name || '');
    el('padHand').textContent = this.hand < 0 ? 'Left-handed' : 'Right-handed';
    el('useSwing').textContent = this.mode === 'swing' ? 'Use shot buttons instead' : 'Turn on swing control';
    el('sense').textContent = `Swing needed: ${this.sense < 1 ? 'full' : this.sense > 1 ? 'light' : 'medium'}`;
    el('padMsg').textContent = String(me.msg || me.cue || '');
    el('teachGo').textContent = this.swing.taught ? 'Teach it my swings again' : 'Teach it my swings';
    el('padMsg').dataset.tone = String(me.tone || '');
    el('padTip').textContent = me.toss ? (this.mode === 'swing' ? 'Your serve. Tap Toss, then swing at the top.' : 'Your serve. Tap Toss, then a shot at the top.') : this.mode === 'swing' ? 'Swing as the ring closes' : 'Tap a shot as the ring closes';
    el('toss').hidden = !me.toss;
    document.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', this.mode === 'swing' && this.kind === Number(b.dataset.kind) && this.kind > 0));
    el('padLag').textContent = L.lag ? `${Math.round(L.lag)} ms` : '';
  }
};
