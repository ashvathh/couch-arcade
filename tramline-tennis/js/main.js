// The laptop side: screens, cameras, players' inputs, replays and the score.

const MODES = [{ name: '1 player' }, { name: '2 players' }, { name: 'Practice' }];
const TONE = ['good', 'mid', 'bad'];
const KEYSETS = {
  solo: { l: ['ArrowLeft', 'KeyA'], r: ['ArrowRight', 'KeyD'], u: ['ArrowUp', 'KeyW'], d: ['ArrowDown', 'KeyS'], shots: { Space: 0, KeyJ: 0, KeyK: 1, KeyL: 2, KeyI: 3, KeyU: 4 }, tip: 'Arrows aim. Space topspin, K flat, L slice, I lob, U drop.' },
  a: { l: ['KeyA'], r: ['KeyD'], u: ['KeyW'], d: ['KeyS'], shots: { Space: 0, KeyQ: 1, KeyE: 2, KeyR: 3, KeyF: 4 }, tip: 'WASD aim, Space topspin, Q flat, E slice, R lob, F drop' },
  b: { l: ['ArrowLeft'], r: ['ArrowRight'], u: ['ArrowUp'], d: ['ArrowDown'], shots: { Enter: 0, Slash: 1, Period: 2, Comma: 3, KeyM: 4 }, tip: 'Arrows aim, Enter topspin, / flat, . slice, comma lob, M drop' }
};

// Colours are written as they look on screen; the renderer works in linear light.
function linear(root) {
  root.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (!m.isLinear) { m.isLinear = true; if (m.color) m.color.convertSRGBToLinear(); if (m.emissive) m.emissive.convertSRGBToLinear(); } });
}

const Game = {
  screen: 'title', keys: {}, row: 0, shake: 0, slow: 1, film: [], reel: null, closeUp: null, hudT: [0, 0], fbs: [null, null], hits: [0, 0], hp: [0, 0], hq: [0, 0], acc: 0, last: 0, frameAvg: 16,
  set: { mode: 0, who: [0, 3], hand: [1, 1], level: 0, tour: 0, venue: 0, format: 0, feet: 0, timing: 0, strokes: 0, view: 0, eye: [0, 0] },
  seats: [null, null],

  start() {
    document.body.dataset.screen = 'title';
    try { const s = JSON.parse(localStorage.getItem('tramline') || '{}'); for (const k in this.set) if (typeof s[k] === typeof this.set[k]) this.set[k] = s[k]; this.set.eye = [0, 1].map(i => this.set.eye[i] ? 1 : 0); } catch (e) { /* first visit */ }
    const R = this.R = new THREE.WebGLRenderer({ canvas: el('view'), antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; R.autoClear = false;
    this.ratio = Math.min(devicePixelRatio || 1, 1.75);
    this.cams = [0, 1, 2].map(() => new THREE.PerspectiveCamera(46, 1, 0.1, 900));
    this.sound = new Sound();
    this.link = new Link('host');
    Eye.onFrame = () => { Eye.sketch(el('mirror'), ['#ff8a5c', '#5ce1e6']); };
    this.qr();
    this.wire();
    addEventListener('resize', () => this.size());
    this.size();
    this.show('title');
    setInterval(() => this.phones(), 40);
    requestAnimationFrame(t => this.frame(t));
  },

  save() { try { localStorage.setItem('tramline', JSON.stringify(this.set)); } catch (e) { /* fine */ } },
  size() { this.R.setPixelRatio(this.ratio); this.R.setSize(innerWidth, innerHeight, false); },

  qr() {
    const url = window.LOCAL ? window.LOCAL.pad : PAD_URL;
    if (!url) { el('qr').textContent = 'Phones need the published page.'; return; }
    const q = qrcode(0, 'M'); q.addData(url); q.make();
    el('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    el('padUrl').textContent = url.replace('https://', '');
  },

  // ---- scenes ---------------------------------------------------------------------

  // Build a venue with two players in it, and forget the previous one.
  stage(venue, people) {
    if (this.std) this.std.dispose();
    const S = this.std = new Stadium(venue);
    this.people = people.map((c, i) => { const same = i === 1 && people[0].id === c.id; const m = makePlayer(c, same ? { shirt: '#f4f4f4', racket: '#5ce1e6' } : null); S.scene.add(m.root); return m; });
    // The ball, a little larger than life so it reads at distance, with a soft trail.
    this.ballM = new THREE.Mesh(new THREE.SphereGeometry(RAD * 1.35, 18, 14), BALLMAT()); this.ballM.castShadow = true; S.scene.add(this.ballM);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(RAD * 1.1, 8, 6), new THREE.MeshBasicMaterial({ color: '#eaff70', transparent: true, opacity: 0.22, depthWrite: false }), 14); this.trail.frustumCulled = false; S.scene.add(this.trail);
    this.trailP = [];
    // Timing rings: the outer one closes on the inner one at the moment to swing.
    this.rings = [0, 1].map(() => { const g = new THREE.Group(), mk = (r, w) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false, toneMapped: false })); m.renderOrder = 5; g.add(m); return m; }; g.a = mk(0.17, 0.011); g.b = mk(0.17, 0.016); g.visible = false; S.scene.add(g); return g; });
    linear(S.scene);
  },

  show(screen) {
    this.screen = screen;
    document.body.dataset.screen = screen;
    el('pause').hidden = true;
    this.paused = false;
    this.eyeTip = '';
    this.handWait = performance.now() + 900;
    for (const id of ['call', 'speed', 'stake', 'reel', 'keysTip', 'eyeTip']) el(id).classList.remove('show');
    this.reel = this.closeUp = null;
    this.sound.music(screen !== 'play');
    if (screen === 'title') { this.attract(); this.eyeNote(); }
    if (screen === 'setup') { this.row = Math.min(this.row, this.rows().length - 1); this.paintSetup(true); }
  },

  // The title screen is a real match between two computer players.
  attract() {
    const v = VENUES[Math.floor(Math.random() * 4)], a = Math.floor(Math.random() * 6), b = (a + 1 + Math.floor(Math.random() * 5)) % 6;
    this.stage(v, [CAST[a], CAST[b]]);
    this.match = new Match({ venue: v, format: FORMATS[1], players: [{ who: CAST[a], level: LEVELS[3] }, { who: CAST[b], level: LEVELS[3] }], on: (k, d) => this.quiet(k, d) });
    this.demo = true;
  },
  quiet(k) { if (k === 'over') setTimeout(() => { if (this.demo && this.screen === 'title') this.attract(); }, 3000); if (k === 'ends') this.std.ends(this.match.score.flipped); },

  busy(fn) { document.body.classList.add('busy'); setTimeout(() => { try { fn(); } finally { document.body.classList.remove('busy'); } }, 50); },

  // ---- set-up ----------------------------------------------------------------------

  rows() {
    const S = this.set, m = S.mode, yn = i => CAST[S.who[i]], hand = i => S.hand[i] < 0 ? 'Left-handed' : 'Right-handed';
    const turn = (key, n) => d => { S[key] = (S[key] + d + n) % n; };
    const who = i => d => { S.who[i] = (S.who[i] + d + 6) % 6; }, swap = i => () => { S.hand[i] = -S.hand[i]; };
    const ctl = i => S.eye[i] ? 'Camera' : 'Phone or keys', look = i => () => { S.eye[i] = 1 - S.eye[i]; this.camera(); };
    const R = [[m === 1 ? 'Player 1' : 'You', yn(0).name, who(0)], [m === 1 ? 'P1 plays' : 'You play', hand(0), swap(0)], [m === 1 ? 'P1 control' : 'Control', ctl(0), look(0)]];
    if (m === 1) R.push(['Player 2', yn(1).name, who(1)], ['P2 plays', hand(1), swap(1)], ['P2 control', ctl(1), look(1)]);
    if (m === 0) { R.push(['Event', S.tour ? 'Three-round tour' : 'Single match', turn('tour', 2)]); if (!S.tour) R.push(['Opponent', yn(1).name, who(1)]); }
    if (m !== 2) { if (m === 0) R.push([S.tour ? 'Tour level' : 'Level', LEVELS[S.level].name, turn('level', 4)]); }
    if (!(m === 0 && S.tour)) R.push(['Court', VENUES[S.venue].name + ['', ', clay', ', grass', ', night'][S.venue], turn('venue', 4)]);
    if (m !== 2) R.push(['Length', FORMATS[S.format].name, turn('format', 4)]);
    R.push(['Footwork', S.feet ? 'You run' : 'Automatic', turn('feet', 2)], ['Timing', S.timing ? 'Realistic' : 'Forgiving', turn('timing', 2)], ['Strokes', S.strokes ? 'Match the side' : 'Any swing', turn('strokes', 2)]);
    if (m === 1) R.push(['Screen', S.view ? 'One camera' : 'Split', turn('view', 2)]);
    return R;
  },

  paintSetup(rebuild) {
    const S = this.set, rows = this.rows();
    el('setupHead').textContent = ['Your match', 'Two players', 'Practice'][S.mode];
    el('rows').replaceChildren(...rows.map((r, i) => {
      const d = document.createElement('div'), s = document.createElement('span'), b = document.createElement('b'), mk = (t, v, a) => { const q = document.createElement('button'); q.textContent = t; q.dataset.do = 'row'; q.dataset.arg = i + ',' + v; q.setAttribute('aria-label', a + ' ' + r[0]); return q; };
      d.className = 'row' + (i === this.row ? ' on' : ''); s.textContent = r[0]; b.textContent = r[1];
      d.append(s, mk('◀', -1, 'Previous'), b, mk('▶', 1, 'Next'));
      return d;
    }));
    const opp = this.opponent();
    const sig = [S.who[0], opp.c, S.mode, this.venueNow().id, S.hand[0], opp.hand].join();
    el('cards').replaceChildren(...[[S.who[0], S.hand[0]], ...(S.mode === 2 ? [] : [[opp.c, opp.hand]])].map(([c, h], i) => {
      const q = CAST[c], d = document.createElement('div');
      d.className = 'card'; d.style.setProperty('--me', `var(--p${i})`);
      const t = document.createElement('h3'), p = document.createElement('p'), l = document.createElement('dl');
      t.textContent = q.name; p.textContent = `${q.style}. ${h < 0 ? 'Left-handed' : 'Right-handed'}`;
      for (const k of ['power', 'spin', 'speed', 'control']) { const a = document.createElement('dt'), b = document.createElement('dd'), f = document.createElement('i'); a.textContent = k[0].toUpperCase() + k.slice(1); f.style.width = 55 + q[k] * 42 + '%'; b.append(f); l.append(a, b); }
      d.append(t, p, l); return d;
    }));
    if (rebuild || sig !== this.sig) {
      const same = this.sigV === this.venueNow().id + S.who[0] + opp.c && this.demo === false && !rebuild;
      this.sig = sig; this.sigV = this.venueNow().id + S.who[0] + opp.c;
      if (!same) this.stage(this.venueNow(), [CAST[S.who[0]], CAST[opp.c]]);
      this.demo = false; this.match = null;
    }
    this.save();
  },

  // ---- camera control -----------------------------------------------------------------

  eyes(i) { const S = this.set; return !!S.eye[i] && (i === 0 || S.mode === 1); },

  // Turn the camera on or off to suit the players who want it. Resolves true if play can begin.
  async camera() {
    const seats = [0, 1].filter(i => this.eyes(i));
    if (!seats.length) { if (Eye.state !== 'off') Eye.stop(); Eye.note = ''; this.eyeNote(); return true; }
    Eye.bodies = [0, 1].map(i => this.eyes(i) ? Eye.bodies[i] || new Body((k, d) => this.seen(i, k, d)) : null);
    const go = Eye.start(this.set.mode === 1 ? 2 : 1);
    this.eyeNote();
    const ok = await go;
    this.eyeNote();
    return ok;
  },

  eyeNote() {
    const on = Eye.state === 'on', any = this.eyes(0) || this.eyes(1);
    el('setupNote').textContent = !any ? '' : on ? 'Camera is on. Stand about 2 metres back. Raise a hand to point, and hold it on a button to press. Both hands up: play. Arms crossed: back.' : Eye.note;
    el('camBtn').textContent = Eye.state === 'loading' ? 'Starting camera…' : on ? 'Turn camera off' : 'Turn on camera';
    el('titleNote').textContent = on ? 'Stand about 2 metres back. Raise a hand to point, and hold it on a button to press. The video stays on this laptop.' : any ? Eye.note : '';
    el('mirror').hidden = !on;
    document.body.classList.toggle('eyeing', on);
  },

  // What a held pose does on this screen, and how to describe it.
  gesture(k) {
    const at = this.screen, act = (a, b) => () => this.act(a, b);
    if (k === 'both') {
      if (at === 'title') return { text: 'Hold for 1 player', go: act('mode', 0) };
      if (at === 'setup') return { text: 'Hold to play', go: act('start') };
      if (at === 'results') return { text: 'Hold to play on', go: act('again') };
      if (this.paused) return { text: 'Hold to carry on', go: act('resume') };
    } else {
      if (at === 'setup') return { text: 'Hold to go back', go: act('back') };
      if (at === 'results') return { text: 'Hold to go back', go: act('menu') };
      if (at === 'play' && !this.paused && this.match && this.match.state !== 'over') return { text: 'Hold to pause', go: () => this.pause(true, 'Hold both hands up to carry on, or point at a button.') };
    }
    return null;
  },

  // The hand pointer, and the bar that fills while a pose is held.
  hands(dt, now) {
    const P = el('handPtr'), bar = el('holdBar'), on = Eye.state === 'on', menu = this.screen !== 'play' || this.paused, bodies = on ? Eye.bodies.filter(Boolean) : [];
    let g = null, v = 0;
    Eye.bodies.forEach((b, i) => { if (b) b.hand = this.set.hand[i]; });
    for (const b of bodies) for (const k of ['both', 'cross']) { const h = b.holds[k]; if (h && h.v > v && now - b.seen < 400) { const q = this.gesture(k); if (q) { g = q; v = h.v; } } }
    bar.hidden = !g;
    if (g) { bar.firstChild.style.width = v * 100 + '%'; bar.lastChild.textContent = g.text; }

    const b = menu && !g && !document.body.classList.contains('busy') && bodies.find(q => q.point && now - q.point.at < 450);
    if (!b) { P.hidden = true; this.aimAt(null); this.ptr = null; return; }
    const tx = b.point.x * innerWidth, ty = b.point.y * innerHeight, p = this.ptr || (this.ptr = { x: tx, y: ty });
    // Steady when nearly still, quick when the hand moves far.
    const gap = Math.hypot(tx - p.x, ty - p.y), s = 1 - Math.exp(-dt * (3 + Math.min(14, gap / 14)));
    p.x += (tx - p.x) * s; p.y += (ty - p.y) * s;
    // Snap to the nearest button, and favour the one already chosen.
    let best = null, near = 64;
    for (const q of (this.paused ? el('pause') : el(this.screen)).querySelectorAll('[data-do]')) {
      const r = q.getBoundingClientRect();
      if (!r.width) continue;
      const key = q.dataset.do + '|' + (q.dataset.arg || ''), d = Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom)) - (key === this.aimKey ? 16 : 0);
      if (d < near) { near = d; best = { q, key, r }; }
    }
    this.aimAt(best);
    let f = 0;
    if (best && now > (this.handWait || 0) && !this.aimDone) {
      f = clamp((now - Math.max(this.aimT, this.handWait || 0)) / 950, 0, 1);
      if (f >= 1) {
        // Arrows repeat while you stay on them; everything else presses once.
        if (best.q.dataset.do === 'row') this.aimT = now - 250; else this.aimDone = true;
        f = 0;
        this.act(best.q.dataset.do, best.q.dataset.arg);
      }
    }
    P.hidden = false;
    P.style.transform = `translate(${p.x}px, ${p.y}px)`;
    P.style.setProperty('--f', f * 360 + 'deg');
  },

  aimAt(b) {
    const key = b ? b.key : '';
    if (key !== this.aimKey) { this.aimKey = key; this.aimT = performance.now(); this.aimDone = false; }
    if (this.aimEl && (!b || this.aimEl !== b.q)) this.aimEl.classList.remove('aimed');
    this.aimEl = b ? b.q : null;
    if (b) b.q.classList.add('aimed');
  },

  // Something a player did in front of the camera.
  seen(i, k, d) {
    const m = this.match;
    if (k === 'both' || k === 'cross') { const g = this.gesture(k); if (g) g.go(); return; }
    if (this.screen !== 'play' || this.paused || !m || this.demo) return;
    if (this.reel) { if (k === 'toss') this.endReel(); return; }
    const mine = m.server === i && !m.practice, at = m.t - clamp((performance.now() - d.at) / 1000, 0, 0.5) * this.slow;
    if (k === 'toss') { if (mine && m.state === 'wait') Eye.bodies[i].asked = m.t; return; }   // watch() tosses once the player is in place
    if (mine && m.state === 'wait') return;         // winding up is not a toss: that is the other hand's job
    // One stroke can look like two quick movements; the second keeps most of the first one's pace.
    const b = Eye.bodies[i], pw = Math.max(d.power, d.at - (b.lastT || -1e9) < 320 ? b.lastP * 0.8 : 0);
    b.lastT = d.at; b.lastP = d.power;
    if (pw < 0.2) return;                           // the racket drifting back
    // Every serve comes down from above, so downward means nothing there.
    const kind = mine && m.state === 'toss' ? (pw > 0.6 ? 1 : 0) : d.kind;
    m.hit(i, { at, power: pw, kind, yaw: d.yaw, lift: d.lift });
  },

  // Between points: learn where each player is standing, and wait for anyone out of view.
  watch() {
    const m = this.match;
    let lost = -1;
    for (const i of [0, 1]) {
      if (!this.eyes(i)) continue;
      const b = Eye.bodies[i];
      if (!b) continue;
      b.hand = m.p[i].hand;
      if (!Eye.visible(i)) lost = i;
      if (m.state === 'wait' && b.home && b.place) { b.home.x += (b.place.x - b.home.x) * 0.05; b.home.size += (b.place.size - b.home.size) * 0.05; }
    }
    const hold = lost >= 0 && m.state === 'wait';
    if (hold) m.until = Math.max(m.until, m.t + 0.9);
    const mine = !hold && !m.practice && m.state === 'wait' && this.eyes(m.server) && m.t > m.until - 0.6 && m.settled(m.p[m.server]);
    if (mine) { const b = Eye.bodies[m.server]; if (b.asked !== undefined && m.t - b.asked < 2.5) { b.asked = undefined; m.hit(m.server, { at: m.t, power: 0.8, kind: 0, yaw: 0, lift: 0 }); } }
    const t = hold ? `${this.set.mode === 1 ? `Player ${lost + 1}, step` : 'Step'} back until the camera sees you from head to hips` : mine ? `${this.set.mode === 1 ? `Player ${m.server + 1}: raise` : 'Raise'} your other hand to toss, then swing` : '';
    if (t !== this.eyeTip) { this.eyeTip = t; el('eyeTip').textContent = t; el('eyeTip').classList.toggle('show', !!t); }
  },

  venueNow() { const S = this.set; return S.mode === 0 && S.tour ? VENUES[[2, 1, 3][this.round || 0]] : VENUES[S.venue]; },
  opponent() {
    const S = this.set;
    if (S.mode === 1) return { c: S.who[1], hand: S.hand[1] };
    if (S.mode === 0 && S.tour) { const c = CAST.map((_, i) => i).filter(i => i !== S.who[0])[((this.round || 0) * 2 + S.who[0]) % 5]; return { c, hand: CAST[c].hand, level: clamp(S.level - 1 + (this.round || 0), 0, 3) }; }
    const c = S.mode === 2 ? (S.who[0] + 1) % 6 : S.who[1];
    return { c, hand: CAST[c].hand, level: S.level };
  },

  change(d) { const r = this.rows()[this.row]; if (!r) return; r[2](d); this.sound.tick(d > 0); this.paintSetup(); },

  // ---- match flow -------------------------------------------------------------------

  async begin() {
    if ((this.eyes(0) || this.eyes(1)) && !(await this.camera())) { if (this.screen !== 'setup') this.show('setup'); this.eyeNote(); return; }
    const S = this.set, o = this.opponent(), v = this.venueNow(), two = S.mode === 1, rnd = S.mode === 0 && S.tour;
    this.busy(() => {
      this.stage(v, [CAST[S.who[0]], CAST[o.c]]);
      this.show('play');
      this.demo = false;
      this.film = [];
      this.match = new Match({
        venue: v, format: FORMATS[S.format], relaxed: !S.timing, realSwing: !!S.strokes, practice: S.mode === 2,
        players: [{ who: CAST[S.who[0]], hand: S.hand[0], human: true, manual: !!S.feet }, { who: CAST[o.c], hand: o.hand, human: two, manual: two && !!S.feet, level: LEVELS[o.level === undefined ? 1 : o.level] }],
        on: (k, d) => this.event(k, d)
      });
      this.hits = [0, 0]; this.fbs = [null, null];
      const split = this.split();
      el('huds').replaceChildren(...(two ? [0, 1] : [0]).map(() => { const h = document.createElement('div'); h.className = 'hud' + (split ? ' split' : ''); h.append(document.createElement('p'), document.createElement('p')); h.lastChild.className = 'cue'; return h; }));
      if (two && !split) el('huds').children[1].style.left = '50%';
      this.board();
      this.sound.hush(true); this.sound.clap(0.7);
      const m = this.match;
      this.shout(rnd ? ['Quarter-final', 'Semi-final', 'Final'][this.round || 0] : v.name, S.mode === 2 ? 'Return as many as you can' : `${m.p[m.score.server].who.name} to serve`, 2.2);
      m.until += 1.6;
      const used = (two ? [0, 1] : [0]).filter(i => !this.padFor(i) && !this.eyes(i));
      const tips = used.map(i => (two ? `P${i + 1}: ` : '') + this.keyset(i).tip);
      if (this.eyes(0) || this.eyes(1)) tips.push('Cross your arms in an X to pause');
      if (tips.length) { el('keysTip').textContent = tips.join('   |   '); el('keysTip').classList.add('show'); setTimeout(() => el('keysTip').classList.remove('show'), 6500); }
    });
  },

  split() { return this.set.mode === 1 && !this.set.view; },

  board() {
    const m = this.match, S = m.score, B = el('board').tBodies[0];
    if (m.practice) {
      B.replaceChildren(); const r = B.insertRow(); r.style.setProperty('--me', 'var(--p0)');
      for (const [t, c] of [['Returns in a row', ''], [m.drill.hits, 'pt'], [`Best ${m.drill.best}`, 'old']]) { const d = r.insertCell(); d.textContent = t; d.className = c; }
      this.std.board(['In a row', 'Best'], ['', ''], [String(m.drill.hits), String(m.drill.best)], -1);
      return;
    }
    B.replaceChildren();
    for (const i of [0, 1]) {
      const r = B.insertRow(), add = (t, c) => { const d = r.insertCell(); d.textContent = t; d.className = c || ''; };
      r.style.setProperty('--me', `var(--p${i})`);
      add(m.names[i], S.server === i && S.winner < 0 ? 'sv' : '');
      for (const p of S.past) add(p[i], 'old');
      if (S.winner < 0) { if (!S.f.tb) add(S.games[i]); add(S.show(i), 'pt'); }
    }
    this.std.board(m.names, S.f.tb ? ['', ''] : S.games, S.winner < 0 ? [S.show(0), S.show(1)] : ['', ''], S.server);
    const k = S.winner < 0 && m.state !== 'over' ? S.stake() : null;
    el('stake').textContent = k ? `${k.text}, ${m.names[k.w]}` : '';
    el('stake').classList.toggle('show', !!k);
  },

  shout(text, sub, secs = 1.6) {
    const c = el('call'); c.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; c.append(s); }
    c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    clearTimeout(this.callT); this.callT = setTimeout(() => c.classList.remove('show'), secs * 1000);
  },

  tell(i, text, tone) {
    this.fbs[i] = { text, tone, t: performance.now() };
    const h = el('huds').children[i]; if (!h) return;
    const p = h.firstChild; p.textContent = text; p.dataset.tone = tone; p.classList.add('show');
    clearTimeout(this.hudT[i]); this.hudT[i] = setTimeout(() => p.classList.remove('show'), 850);
  },

  event(k, d) {
    const m = this.match || {}, s = this.sound, pan = d.pos ? d.pos.x / 6 : d.x !== undefined ? d.x / 6 : 0, far = this.set.mode !== 1 && (d.pos ? d.pos.z < 0 : d.z < 0);
    if (k === 'hit') {
      s.strings(d.power, d.q, pan, far); s.whoosh(d.power); this.hits[d.side]++; this.hp[d.side] = d.power; this.hq[d.side] = d.q;
      el('call').classList.remove('show');
      if (m.p && m.p[d.side].human) {
        const a = Math.abs(d.e), t = a < 0.16 ? 'Perfect' : (a < 0.5 ? '' : 'Too ') + (d.e > 0 ? 'early' : 'late');
        this.tell(d.side, t[0].toUpperCase() + t.slice(1), a < 0.16 ? 'good' : a < 0.5 ? 'mid' : 'bad');
        if (m.practice) { m.drill.hits++; m.drill.best = Math.max(m.drill.best, m.drill.hits); this.board(); }
      }
      if (d.serve) { const e = el('speed'); e.textContent = Math.round(d.kmh); const q = document.createElement('small'); q.textContent = ' km/h serve'; e.append(q); e.classList.add('show'); clearTimeout(this.spT); this.spT = setTimeout(() => e.classList.remove('show'), 2600); s.hush(true); }
    }
    if (k === 'bounce') { s.bounce(d.v, pan, far); const b = m.ball; if (b && d.n < 3) this.std.mark(b.x, b.z, b.vx, b.vz); }
    if (k === 'net') s.netted();
    if (k === 'cord') { s.cord(); s.ooh(); }
    if (k === 'wall') s.wall();
    if (k === 'step') s.shoe(m.venue.step, pan);
    if (k === 'whiff') { s.whoosh(0.9); if (m.p[d.side].human) this.tell(d.side, m.realSwing && m.p[d.side].swing && m.p[d.side].swing.back ? (m.p[d.side].plan.f === m.p[d.side].hand ? 'Needed a forehand' : 'Needed a backhand') : 'Out of reach', 'bad'); }
    if (k === 'catch') { if (m.p[d.side].human) this.tell(d.side, 'Caught. Try again', 'mid'); }
    if (k === 'toss') s.puff({ f: 900, f2: 1300, d: 0.12, v: 0.05 });
    if (k === 'call') this.ruling(d);
    if (k === 'next') { this.board(); this.excite(0); s.hush(true); if (!m.practice && this.set.mode !== 1) this.std.sweep && m.venue.id !== 'cypress' && this.std.sweep(); }
    if (k === 'ends') { this.shout('Change ends', '', 1.4); this.std.ends(m.score.flipped); }
    if (k === 'over') this.finish(d.w);
  },

  // Which stroke is coming, when the side has to match.
  cue(i) {
    const m = this.match, p = m && m.p[i], L = p && p.plan;
    if (this.screen !== 'play' || !m.realSwing || !m.live || !p.human || !L || L.missed || (p.swing && !p.swing.back)) return '';
    return L.y >= 2.0 ? 'Smash' : L.f === p.hand ? 'Forehand' : 'Backhand';
  },

  excite(v) { if (this.std) this.std.excite.value = v; },

  ruling(d) {
    const m = this.match, s = this.sound, close = d.close && d.mark && !m.practice;
    if (!d.how) { s.say(d.say); this.shout(d.text, '', 1.2); if (close) this.zoom(d.mark, false); return; }
    if (m.practice) { this.shout(d.text, '', 0.9); this.board(); return; }
    const res = d.res.type, big = res !== 'point', name = m.names[d.w], good = d.how === 'ace' || d.how === 'winner';
    const reveal = () => {
      s.say(d.say);
      const sub = res === 'match' ? `Game, set and match, ${name}` : res === 'set' ? `Set, ${name}` : res === 'game' ? `Game, ${name}` : good ? name : `Point, ${name}`;
      this.shout(d.text, sub, big ? 2.4 : 1.7);
      this.board();
      const long = d.rally >= 12;
      s.hush(false); s.clap(big ? 1 : good || long ? 0.85 : 0.4, big ? 3.2 : 2.1);
      if (d.how === 'out' && d.close || d.how === 'net' && d.rally > 6) s.ooh();
      this.excite(big ? 0.75 : good || long ? 0.42 : 0.1);
      const call = res === 'match' ? `Game, set and match, ${name}` : res === 'set' ? `Game and set, ${name}` : res === 'game' ? `Game, ${name}` : m.score.call(m.names);
      setTimeout(() => { if (this.match === m) s.say(call); }, d.say ? 900 : 500);
      if (res === 'match') s.fanfare();
    };
    if (close) { this.zoom(d.mark, d.how !== 'out'); m.hang = true; setTimeout(() => { if (this.match === m) reveal(); }, 1500); } else reveal();
    // Show the best points again.
    if ((good && (d.rally > 1 ? d.rally >= 5 || Math.random() < 0.35 : Math.random() < 0.4)) || big && good || res === 'match') { m.hang = true; this.queue = { at: performance.now() + (close ? 3600 : 1700), from: m.t - Math.min(3.4, 1.2 + d.rally * 0.6), to: m.t + 0.5, side: d.w }; }
  },

  // Line check: drop the camera onto the mark the ball left.
  zoom(mark, isIn) {
    const at = this.std.mark(mark.x, mark.z, mark.vx, mark.vz, true), cm = Math.max(0.1, Math.abs(mark.gap) * 100);
    this.match.hang = true;
    this.closeUp = { x: mark.x, z: mark.z, t0: performance.now(), end: performance.now() + 2900, at };
    setTimeout(() => { if (this.closeUp) this.shout(mark.gap <= 0 ? 'In' : 'Out', mark.gap <= 0 && cm < 0.2 ? 'Touching the line' : `by ${cm < 1 ? 'less than a' : Math.round(cm)} centimetre${cm < 1.5 ? '' : 's'}`, 1.3); }, 900);
  },

  finish(w) {
    const S = this.set, m = this.match, won = w === 0, rnd = S.mode === 0 && S.tour, r = this.round || 0;
    this.board();
    setTimeout(() => {
      if (this.match !== m) return;
      this.show('results');
      const champ = rnd && won && r === 2;
      if (champ) this.sound.fanfare();
      el('resHead').textContent = champ ? `${m.p[0].who.name} wins the tour` : `${m.p[w].who.name} wins`;
      el('resSub').textContent = `${m.score.past.map(p => `${p[w]}-${p[1 - w]}`).join(', ')}${rnd && won && !champ ? `. On to the ${['', 'semi-final', 'final'][r + 1]}` : ''}`;
      const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '–', T = el('stats').tBodies[0], q = m.p.map(p => p.stats);
      T.replaceChildren();
      for (const [a, t, b] of [[m.names[0], '', m.names[1]], ...[['Points won', s => s.points], ['Aces', s => s.aces], ['Double faults', s => s.doubles], ['First serves in', s => pc(s.firstIn, s.first)], ['Winners', s => s.winners], ['Errors', s => s.errors], ['Fastest serve', s => s.fastest ? Math.round(s.fastest) + ' km/h' : '–']].map(([t, f]) => [f(q[0]), t, f(q[1])]), ['', `Longest rally: ${m.longest} shots`, '']]) { const row = T.insertRow(); for (const v of [a, t, b]) row.insertCell().textContent = v; }
      this.after = rnd && won && !champ ? 'next' : 'again';
      el('againBtn').textContent = this.after === 'next' ? 'Next round' : rnd ? (champ ? 'New tour' : 'Try the round again') : 'Rematch';
      this.champ = champ;
      if (this.eyes(0) || this.eyes(1)) el('resSub').textContent += '. Both hands up: play on. Arms crossed: menu';
    }, this.queue ? 6500 : 2600);
  },

  pause(on, why = '') {
    if (this.screen !== 'play') return;
    this.paused = on; this.pick = 0; this.handWait = performance.now() + 900;
    el('pause').hidden = !on; el('pauseWhy').textContent = why; el('pauseWhy').hidden = !why;
    this.paintPause();
  },
  paintPause() { [...el('pauseList').children].forEach((b, i) => b.classList.toggle('on', i === this.pick)); },

  act(what, arg) {
    this.sound.wake();
    if (what === 'mode') { this.set.mode = Number(arg); this.round = 0; this.row = 0; this.sound.ok(); this.busy(() => { this.show('setup'); if (this.eyes(0) || this.eyes(1)) this.camera(); else this.eyeNote(); }); }
    if (what === 'cam') { const S = this.set; if (Eye.state === 'on') S.eye = [0, 0]; else S.eye[0] = 1; this.save(); this.camera(); }
    if (what === 'row') { const [i, d] = arg.split(',').map(Number); this.row = i; this.change(d); }
    if (what === 'start') { this.sound.ok(); this.begin(); }
    if (what === 'again') { if (this.after === 'next') this.round = (this.round || 0) + 1; else if (this.champ) this.round = 0; this.champ = false; this.begin(); }
    if (what === 'restart') { this.pause(false); this.begin(); }
    if (what === 'resume') this.pause(false);
    if (what === 'pause') this.pause(!this.paused);
    if (what === 'menu') { this.round = 0; this.busy(() => this.show('setup')); }
    if (what === 'back') this.busy(() => this.show('title'));
    if (what === 'sound') el('soundBtn').textContent = this.sound.mute() ? 'Sound off' : 'Sound on';
    if (what === 'voice') { this.sound.voice = !this.sound.voice; el('voiceBtn').textContent = this.sound.voice ? 'Umpire on' : 'Umpire off'; }
    if (what === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  },

  // Menu steering, from phones or keys.
  nav(k) {
    this.sound.wake();
    if (this.screen === 'play') {
      if (this.paused) { if (k === 'u' || k === 'd') { this.pick = (this.pick + (k === 'd' ? 1 : 2)) % 3; this.paintPause(); this.sound.tick(k === 'u'); } if (k === 'go') el('pauseList').children[this.pick].click(); if (k === 'pause' || k === 'back') this.pause(false); }
      else if (this.reel) this.endReel(); else if (k === 'pause') this.pause(true);
      return;
    }
    if (this.screen === 'title') { if (k === 'go') this.act('mode', this.titlePick || 0); if (k === 'l' || k === 'r' || k === 'u' || k === 'd') { this.titlePick = ((this.titlePick || 0) + (k === 'r' || k === 'd' ? 1 : 2)) % 3; document.querySelectorAll('#title nav button')[this.titlePick].focus(); this.sound.tick(1); } return; }
    if (this.screen === 'results') { if (k === 'go') this.act('again'); if (k === 'back') this.act('menu'); return; }
    const n = this.rows().length;
    if (k === 'u' || k === 'd') { this.row = (this.row + (k === 'd' ? 1 : n - 1)) % n; this.sound.tick(k === 'u'); this.paintSetup(); }
    if (k === 'l' || k === 'r') this.change(k === 'r' ? 1 : -1);
    if (k === 'go') this.act('start');
    if (k === 'back') this.act('back');
  },

  wire() {
    addEventListener('keydown', e => {
      if (e.repeat) { if (/^Arrow|Space/.test(e.code)) e.preventDefault(); return; }
      this.keys[e.code] = true;
      if (/^Arrow|Space/.test(e.code)) e.preventDefault();
      const menu = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', Enter: 'go', Space: 'go', Escape: 'back', Backspace: 'back' };
      if (e.code === 'KeyF' && e.shiftKey) { this.act('full'); return; }
      if (this.screen !== 'play' || this.paused) { if (menu[e.code]) { if (e.code === 'Enter') e.preventDefault(); this.nav(menu[e.code]); } return; }
      if (e.code === 'KeyP' || e.code === 'Escape') { this.pause(true); return; }
      this.sound.wake();
      if (this.reel) { this.endReel(); return; }
      for (const i of this.set.mode === 1 ? [0, 1] : [0]) {
        const K = this.keyset(i).shots[e.code];
        if (K !== undefined) { e.preventDefault(); this.match.hit(i, { at: this.match.t, power: [0.72, 0.92, 0.55, 0.6, 0.5][K], kind: K, yaw: 0, lift: 0 }); }
      }
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    addEventListener('pointerdown', () => { this.sound.wake(); if (this.reel) this.endReel(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'play' && this.match && this.match.state !== 'over') this.pause(true); });
    document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) { b.blur(); this.act(b.dataset.do, b.dataset.arg); } });
  },

  keyset(i) { return this.set.mode === 1 ? i ? KEYSETS.b : KEYSETS.a : KEYSETS.solo; },
  padFor(i) { const s = this.seats[i]; if (!s) return null; for (const p of this.link.pads.values()) if (p.sid === s) return p; return null; },

  // ---- phones -------------------------------------------------------------------------

  phones() {
    const L = this.link, S = this.set, two = S.mode === 1, m = this.match, play = this.screen === 'play';
    // A phone keeps its place through a reload; a new one takes the first free seat.
    for (const p of L.pads.values()) {
      if (!p.sid || this.seats.includes(p.sid)) continue;
      const i = [0, 1].find(k => !this.seats[k] || (!this.padFor(k) && (!play || this.lost === k)));
      if (i === undefined) continue;
      this.seats[i] = p.sid; if (p.hand) S.hand[i] = p.hand;
      this.sound.ok(); if (this.screen === 'setup') this.paintSetup();
    }
    for (const i of [0, 1]) {
      const p = this.padFor(i);
      if (!p) { if (play && !this.paused && (two || i === 0) && !this.eyes(i) && this.had && this.had[i] && m && m.state !== 'over') { this.lost = i; this.pause(true, `Player ${i + 1}’s phone dropped out. Open the page on it again, or carry on with the keyboard.`); } continue; }
      while (p.press.length) {
        const k = p.press.shift();
        if (k === 'hand') { S.hand[i] = -S.hand[i]; if (m && !this.demo && play && m.p[i].human) m.p[i].hand = S.hand[i]; this.sound.tick(1); if (this.screen === 'setup') this.paintSetup(); this.save(); }
        else if (k === 'who') { if (!play) { S.who[i] = (S.who[i] + 1) % 6; this.sound.tick(1); if (this.screen === 'setup') this.paintSetup(); } }
        else this.nav(k);
      }
      while (p.swings.length) {
        const w = p.swings.shift();
        if (!play || this.paused || !m || (!two && i === 1)) continue;
        if (this.reel) { this.endReel(); continue; }
        m.hit(i, { at: m.t - clamp((performance.now() - w.when) / 1000, 0, 0.5) * this.slow, power: w.power, kind: w.kind, yaw: w.yaw, lift: w.lift });
      }
    }
    this.had = [!!this.padFor(0), !!this.padFor(1)];
    const per = {}, rows = this.screen === 'setup' ? this.rows() : null;
    for (const p of L.pads.values()) {
      const i = this.seats.indexOf(p.sid);
      if (i < 0) { per[p.id] = { full: 1 }; continue; }
      const idle = !two && i === 1 && this.screen !== 'title', fb = this.fbs[i], fresh = fb && performance.now() - fb.t < 1100, sv = play && m && !m.practice && m.server === i && m.state === 'wait' && (two || !i);
      per[p.id] = {
        p: i, hand: S.hand[i], name: CAST[S.who[i]].name, hit: this.hits[i], hp: Math.round((this.hp[i] || 0) * 100) / 100, hq: Math.round((this.hq[i] || 0) * 100) / 100,
        hint: this.screen === 'title' ? 'Press OK for 1 player, or use the arrows to choose.' : this.screen === 'results' ? 'OK plays again. Back returns to the menu.' : rows ? idle ? 'This is a one-player match. Go back and choose 2 players to join in.' : `${rows[this.row][0]}: ${rows[this.row][1]}. OK starts the match.` : '',
        cue: this.cue(i), msg: fresh ? fb.text : '', tone: fresh ? fb.tone : '', toss: sv ? 1 : 0,
        score: play && m ? m.practice ? `${m.drill.hits} in a row` : `${m.score.show(i)} - ${m.score.show(1 - i)}` : ''
      };
    }
    L.tell(play && !this.paused ? 'play' : 'menu', per);
    if (this.screen === 'title') { const n = L.pads.size; el('phones').textContent = n ? `${n === 1 ? 'One phone is' : `${n} phones are`} connected` : L.why === 'offline' ? 'Phones can’t join from this view. The keyboard works.' : `Waiting for a phone. Laptop code ${L.code}`; }
  },

  sticks() {
    const m = this.match, two = this.set.mode === 1;
    for (const i of two ? [0, 1] : [0]) {
      const p = m.p[i], pad = this.padFor(i), K = this.keyset(i), h = a => a.some(k => this.keys[k]) ? 1 : 0;
      let x = h(K.r) - h(K.l), y = h(K.u) - h(K.d);
      if (pad && Math.hypot(pad.x, pad.y) > 0.08) { x = pad.x; y = pad.y; }
      if (this.eyes(i) && !x && !y && Eye.visible(i)) { x = Eye.bodies[i].step.x; y = Eye.bodies[i].step.y; }
      p.stick.x = x; p.stick.y = y;
    }
  },

  // ---- every frame ----------------------------------------------------------------------

  snap(m) {
    const b = m.ball, held = (m.state === 'wait' && !m.practice) || (m.state === 'toss' && m.t < m.toss.up);
    return {
      t: m.t, ball: { x: b.x, y: b.y, z: b.z }, seen: !(m.state === 'wait' || held),
      p: m.p.map((p, i) => ({ x: p.x, z: p.z, side: i, hand: p.hand, vx: p.vx, vz: p.vz, ph: p.phase, t: m.t, mood: p.mood, mt: p.mt || 0, an: p.anim ? { ...p.anim } : null, held: held && m.server === i }))
    };
  },

  draw(s) {
    s.p.forEach((q, i) => pose(this.people[i], { ...q, ball: s.seen ? s.ball : null }));
    this.ballM.visible = s.seen;
    this.ballM.position.set(s.ball.x, s.ball.y, s.ball.z);
    const T = this.trailP, o = this.obj || (this.obj = new THREE.Object3D());
    if (s.seen) T.unshift({ ...s.ball }); else T.length = 0;
    if (T.length > 14) T.length = 14;
    for (let i = 0; i < 14; i++) { const q = T[i]; o.position.set(q ? q.x : 0, q ? q.y : -9, q ? q.z : 0); o.scale.setScalar(q ? 1 - i / 15 : 0.001); o.updateMatrix(); this.trail.setMatrixAt(i, o.matrix); }
    this.trail.instanceMatrix.needsUpdate = true;
  },

  ring(i, cam) {
    const g = this.rings[i], m = this.match, p = m.p[i];
    g.visible = false;
    if (!p.human || this.reel || this.closeUp) return;
    let at = null, tc = 0;
    if (m.state === 'toss' && m.server === i && !p.swing) { at = m.tossPos(m.toss.tc); tc = m.toss.tc; }
    else if (m.live && p.plan && !p.plan.missed && (!p.swing || (m.realSwing && p.swing.back))) { at = p.plan; tc = p.plan.t; }
    if (!at) return;
    const left = tc - IDEAL - m.t;
    if (left > 0.75 || left < -0.2) return;
    g.visible = true;
    g.position.set(at.x, at.y, at.z);
    g.quaternion.copy(cam.quaternion);
    const near = Math.abs(left) < 0.05, c = near ? '#d9f23a' : left < 0 ? '#ff7d66' : '#ffffff';
    g.a.scale.setScalar(1 + Math.max(0, left) * 4.2); g.a.material.color.set(c); g.b.material.color.set(c);
    g.a.material.opacity = clamp(1.1 - left, 0.3, 1);
  },

  aimCam(c, i, m, dt, aspect) {
    const p = m.p[i], s = p.sgn, k = 1 - Math.exp(-dt * 5), b = m.ball;
    c.fov = aspect < 1.15 ? 60 : 50; c.aspect = aspect;
    const tx = p.x * 0.8, tz = s * clamp(p.z * s + 5.5, 9, 18.1), ty = 2.75 + Math.max(0, 12 - p.z * s) * 0.07;
    const hi = m.live && b.y > 4 ? Math.min(3, (b.y - 4) * 0.45) : 0;
    const L = c.look || (c.look = new THREE.Vector3(tx * 0.4, 0.8, -s * 2)), P = c.pos || (c.pos = new THREE.Vector3(tx, ty, tz));
    P.x += (tx - P.x) * k; P.y += (ty - P.y) * k; P.z += (tz - P.z) * k;
    L.x += (tx * 0.42 - L.x) * k; L.y += (0.25 + hi - L.y) * k; L.z += (-s * 2.5 - L.z) * k;
    c.position.copy(P); c.lookAt(L);
  },

  endReel() { if (!this.reel) return; this.reel = null; this.trailP.length = 0; this.match.hang = false; this.match.until = this.match.t + 0.3; el('reel').classList.remove('show'); },

  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = Math.min(0.1, (now - this.last) / 1000 || 0.016); this.last = now;
    this.step(raw, now);
    // Drop the resolution if this laptop is struggling, never below a readable level.
    this.frameAvg = this.frameAvg * 0.97 + raw * 1000 * 0.03;
    if (this.frameAvg > 25 && this.ratio > 0.7 && now - (this.ratioT || 3000) > 2500) { this.ratio = Math.max(0.7, this.ratio * 0.82); this.ratioT = now; this.size(); }
  },

  step(raw, now) {
    const S = this.std, m = this.match, W = innerWidth, H = innerHeight, R = this.R, c = this.cams;
    if (!S) return;
    S.clock.value += raw;
    this.hands(raw, now);
    document.body.classList.toggle('whole', !!(this.reel || this.closeUp));
    const view = (cam, x, w) => { R.setViewport(x, 0, w, H); R.setScissor(x, 0, w, H); R.setScissorTest(true); cam.updateProjectionMatrix(); R.render(S.scene, cam); };
    R.shadowMap.needsUpdate = true;
    R.clear();

    if (this.screen === 'setup' || !m) {
      // The two players show off their grip: the racket is in the hand you chose.
      const t = now / 1000, o = this.opponent(), hands = [this.set.hand[0], o.hand], off = W > 900 ? 1.25 : 0, solo = this.set.mode === 2;
      this.people.forEach((p, i) => { p.root.visible = !(solo && i); const u = (t + i * 1.7) % 4.6 - 1.4, x = off + (solo ? 0 : i ? 0.95 : -0.95); pose(p, { x, z: 8.6, side: 1, hand: hands[i], vx: 0, vz: 0, ph: 0, t: u, mood: 0, mt: 0, an: u < 1 ? { kind: 'drive', fore: Math.floor((t + i * 1.7) / 4.6) % 2 === 0, tc: 0 } : null }); });
      this.ballM.visible = false; this.trail.visible = false; this.rings.forEach(g => { g.visible = false; });
      const k = c[2]; k.fov = 36; k.aspect = W / H; k.position.set(off * 0.2, 1.5, 14.3); k.lookAt(off * 0.2, 0.95, 8.6); view(k, 0, W);
      return;
    }

    if (!this.paused) {
      if (this.screen === 'play') { this.sticks(); if (this.eyes(0) || this.eyes(1)) this.watch(); }
      this.slow = this.closeUp ? 0.25 : 1;
      if (this.reel) {
        // Replay from the recorded film, in slow motion.
        const r = this.reel; r.t += raw * 0.42;
        while (r.i < this.film.length - 2 && this.film[r.i + 1].t < r.t) r.i++;
        this.draw(this.film[r.i]);
        if (r.t > r.to || r.i >= this.film.length - 2) this.endReel();
      }
      if (!this.reel) {
        this.acc = Math.min(0.12, this.acc + raw * this.slow);
        while (this.acc >= STEP) { m.step(); this.acc -= STEP; if ((this.nth = (this.nth || 0) + 1) % 2 === 0) { this.film.push(this.snap(m)); if (this.film.length > 420) this.film.shift(); } }
        this.draw(this.snap(m));
      }
      if (this.closeUp && now > this.closeUp.end) { this.closeUp = null; if (!this.queue) m.hang = false; }
      if (this.queue && now > this.queue.at && !this.closeUp) {
        const q = this.queue; this.queue = null;
        const i = this.film.findIndex(f => f.t >= q.from);
        if (i >= 0 && this.screen === 'play') { this.reel = { i, t: this.film[i].t, to: q.to, side: q.side, x: (Math.random() < 0.5 ? -1 : 1) }; this.trailP.length = 0; el('reel').classList.add('show'); el('call').classList.remove('show'); } else m.hang = false;
      }
    }
    this.trail.visible = true;
    for (const h of el('huds').children) { const t = this.cue([...el('huds').children].indexOf(h)), q = h.lastChild; if (t) q.textContent = t; q.classList.toggle('show', !!t); }

    if (this.screen === 'title' || this.screen === 'results') {
      const t = now / 1000 * 0.05, k = c[2]; k.fov = 40; k.aspect = W / H; k.position.set(-4.4 + Math.sin(t) * 1.4, 6.0, 23.6); k.lookAt(-1.5, 0.4, 3.4); this.rings.forEach(g => { g.visible = false; }); view(k, 0, W); return;
    }
    if (this.closeUp) {
      const u = this.closeUp, k = c[2], f = ease((now - u.t0) / 900), d = lerp(3.4, 0.62, f); this.rings.forEach(g => { g.visible = false; });
      k.fov = 40; k.aspect = W / H; k.position.set(u.x + d * 0.25, d, u.z + d * 0.85 * (u.z < 0 ? 1 : -1)); k.lookAt(u.x, 0, u.z); view(k, 0, W); return;
    }
    if (this.reel) {
      const s = this.film[this.reel.i], p = s.p[this.reel.side], g = p.side ? -1 : 1, k = c[2]; this.rings.forEach(q => { q.visible = false; });
      k.fov = 42; k.aspect = W / H; k.position.set(this.reel.x * 8.4, 1.9, g * 3.6); const near = Math.hypot(s.ball.x - p.x, s.ball.z - p.z) < 8 ? 0.35 : 0.1, tx = lerp(p.x, s.ball.x, near), tz = lerp(p.z, s.ball.z, near); const q = this.reel.l || (this.reel.l = { x: tx, z: tz }); q.x += (tx - q.x) * 0.12; q.z += (tz - q.z) * 0.12; k.lookAt(q.x, 1.05, q.z); view(k, 0, W); return;
    }
    if (this.split()) {
      const w = Math.floor(W / 2);
      for (const i of [0, 1]) { this.aimCam(c[i], i, m, raw, w / H); this.ring(i, c[i]); this.rings[1 - i].visible = false; view(c[i], i * w, w); }
    } else if (this.set.mode === 1) {
      const k = c[2]; k.fov = 34; k.aspect = W / H; k.position.set(0, 10.2, 24.5); k.lookAt(0, 0, 0.6); this.ring(0, k); this.ring(1, k); view(k, 0, W);
    } else { this.aimCam(c[0], 0, m, raw, W / H); this.ring(0, c[0]); this.rings[1].visible = false; view(c[0], 0, W); }
  }
};

// Which part does this device play? The phone opens the page at #controller.
{
  let role = '';
  try { role = sessionStorage.getItem('tramline-role') || ''; } catch (e) { /* fine */ }
  const touch = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  if (location.hash !== '#screen' && role !== 'host' && (location.hash === '#controller' || touch)) Pad.start(); else Game.start();
}
