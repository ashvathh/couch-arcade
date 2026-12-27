// The laptop screen: menus, the match, cameras, replays, penalties and the cup.

const PLAYER_COLOURS = ['#ff6a4d', '#57c7ff', '#f2c84b', '#c08bff'];
const MODES = [
  { id: 'friendly', name: 'Match', tip: 'One game. Same side or against each other' },
  { id: 'cup', name: 'Lantern Cup', tip: 'Eight clubs, three rounds. Everyone plays on player 1’s side' },
  { id: 'pens', name: 'Penalty shootout', tip: 'Swipe to shoot, swipe to dive. Nobody can see your phone' }
];
const el = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('floodlit-' + k)) || d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('floodlit-' + k, JSON.stringify(v)); } catch (e) { /* private window */ } }
};

const Game = {
  screen: 'title', players: [], keys: {}, clock: 0, paused: false,
  set: { mode: 0, size: 7, venue: 0, half: 120, level: 'steady', home: 'tidewick', away: 'emberhall', shapeH: '', shapeA: '', offside: 'auto', cam: 'wide' },

  start() {
    document.body.className = 'host';
    Object.assign(this.set, store.get('setup', {}));
    this.sound = new Sound();
    this.link = new Link('host');
    const R = this.R = new THREE.WebGLRenderer({ canvas: el('view'), antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = THREE.sRGBEncoding;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    this.cam = new THREE.PerspectiveCamera(27, 1, 0.5, 900);
    this.look = new THREE.Vector3();
    this.sizes = [Math.min(devicePixelRatio || 1, 2), 1.5, 1.2, 1, 0.8].filter((v, i, a) => i === 0 || v < a[0]);
    this.sizeAt = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.wire();
    this.attract();
    this.show('title');
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
    setInterval(() => this.tellPads(), 100);
  },

  resize() { this.w = innerWidth; this.h = innerHeight; this.R.setPixelRatio(this.sizes[this.sizeAt]); this.R.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix(); },

  // ---- people and input ---------------------------------------------------

  wire() {
    const nav = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Enter: 'go', Space: 'go' };
    this.map = { KeyS: 'pass', KeyD: 'shoot', KeyW: 'thru', KeyA: 'lob', ShiftLeft: 'run', ShiftRight: 'run', KeyE: 'fin', KeyQ: 'call', KeyC: 'guard' };
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(Arrow|Space|Enter|Tab)/.test(e.code)) e.preventDefault();
      this.sound.wake();
      if (e.repeat) return;
      this.keys[e.code] = performance.now();
      if (e.code === 'KeyM') { this.act('sound'); return; }
      if (e.code === 'KeyF') { this.act('full'); return; }
      const p = this.players.find(q => q.src === 'keys');
      if (e.code === 'Escape' || e.code === 'KeyP') { this.nav(p || null, this.screen === 'match' ? 'pause' : 'back'); return; }
      if (this.screen === 'match' && !this.paused) {
        if (!p) return;
        if (this.map[e.code]) p.ev.push({ k: this.map[e.code], down: true });
        if (e.code === 'KeyX') p.ev.push({ k: 'skill', ...this.keyStick() });
        if (e.code === 'Enter' || e.code === 'Space') this.nav(p, 'go');
        return;
      }
      if (e.code === 'Backspace') this.nav(p, 'back');
      else if (nav[e.code]) this.nav(p || this.players[0] || null, nav[e.code]);
    });
    addEventListener('keyup', e => {
      const t = this.keys[e.code], p = this.players.find(q => q.src === 'keys');
      this.keys[e.code] = 0;
      if (p && t && this.map[e.code] && this.screen === 'match') this.letGo(p, this.map[e.code], (performance.now() - t) / 850, !!this.keys.KeyE, !!this.keys.KeyQ);
    });
    addEventListener('blur', () => { this.keys = {}; });
    addEventListener('pointerdown', () => this.sound.wake());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'match') this.pause(true); });
    document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) { b.blur(); this.act(b.dataset.do, b.dataset.arg); } });
  },

  letGo(p, k, pow, fin, call) { p.ev.push({ k, down: false, pow: clamp(pow, 0, 1), fin, call }); },
  keyStick() { const K = this.keys, x = (K.ArrowRight ? 1 : 0) - (K.ArrowLeft ? 1 : 0), z = (K.ArrowDown ? 1 : 0) - (K.ArrowUp ? 1 : 0), d = Math.hypot(x, z) || 1; return { x: x / d, z: z / d }; },

  act(what, arg) {
    if (what === 'play') { if (!this.players.length) this.addPlayer('keys'); this.show('teams'); }
    if (what === 'addkeys') { if (!this.players.some(p => p.src === 'keys')) this.addPlayer('keys'); this.refresh(); }
    if (what === 'drop') { this.players.splice(Number(arg), 1); if (!this.players.length) this.show('title'); else this.refresh(); }
    if (what === 'swapside') { const p = this.players[Number(arg)]; p.side = 1 - p.side; this.refresh(); }
    if (what === 'club') { const [s, d] = arg.split(',').map(Number); this.club(s, d); }
    if (what === 'ready') this.show('setup');
    if (what === 'row') { this.row = Number(arg.split(',')[0]); this.change(Number(arg.split(',')[1])); }
    if (what === 'begin') this.begin();
    if (what === 'back') this.nav(null, 'back');
    if (what === 'resume') this.pause(false);
    if (what === 'restart') { this.pause(false); this.kick(); }
    if (what === 'quit') { this.pause(false); this.cup = null; this.show('setup'); }
    if (what === 'next') this.next();
    if (what === 'sound') el('soundBtn').textContent = this.sound.mute() ? 'Sound off' : 'Sound on';
    if (what === 'full') { const d = document, q = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen && d.documentElement.requestFullscreen(); if (q && q.catch) q.catch(() => {}); }
  },

  addPlayer(src) {
    if (this.players.length >= 4) return null;
    const p = { src, side: 0, ready: false, buzz: 0, ev: [], held: 0 };
    this.players.push(p);
    this.sound.play('pick');
    return p;
  },

  sync() {
    const pads = this.link.pads, now = performance.now(), inGame = this.screen === 'match';
    // Real controllers plugged into the laptop work too.
    const gps = navigator.getGamepads ? [...navigator.getGamepads()].filter(g => g && g.mapping === 'standard') : [];
    for (const g of gps) this.stick(g, inGame);
    for (const [id, pad] of pads) {
      if (this.players.some(p => p.src === id)) continue;
      const lost = this.players.find(p => p.sid && p.sid === pad.sid && !pads.has(p.src)) || this.players.find(p => p.lost);
      pad.press = [];
      pad.ev = [];
      if (lost) { Object.assign(lost, { src: id, sid: pad.sid, lost: false, gone: 0 }); this.paintPause(); continue; }
      if (!inGame && this.screen !== 'results' && this.screen !== 'bracket') { const np = this.addPlayer(id); if (np) np.sid = pad.sid; if (this.screen === 'setup') this.show('teams'); this.refresh(); }
    }
    for (const p of this.players.slice()) {
      if (p.src === 'keys' || p.src.startsWith('gp')) continue;
      const pad = pads.get(p.src);
      if (pad && now - pad.seen < 2500) {
        p.gone = 0;
        while (pad.press.length) this.nav(p, pad.press.shift());
        p.ev.push(...pad.ev.splice(0));
        if (pad.swipe) { p.swipe = pad.swipe; pad.swipe = null; }
        continue;
      }
      p.gone = p.gone || now;
      if (inGame) { if (!p.lost && now - p.gone > 400) { p.lost = true; this.pause(true); } }
      else if (now - p.gone > 2500) { this.players.splice(this.players.indexOf(p), 1); this.refresh(); }
    }
  },

  stick(g, inGame) {
    const src = 'gp' + g.index, B = ['pass', 'shoot', 'lob', 'thru', 'call', 'fin', 'guard', 'run'], N = { 0: 'go', 1: 'back', 9: 'pause', 12: 'u', 13: 'd', 14: 'l', 15: 'r' };
    let p = this.players.find(q => q.src === src);
    const was = (p && p.gpWas) || [], on = g.buttons.map(b => b.pressed);
    if (!p) { if (on.some(Boolean) && !inGame) { p = this.addPlayer(src); if (p) { p.gpWas = on; p.gpT = []; this.refresh(); } } return; }
    if (inGame && !this.paused) B.forEach((k, i) => { if (on[i] && !was[i]) { p.gpT[i] = performance.now(); p.ev.push({ k, down: true }); } if (!on[i] && was[i]) this.letGo(p, k, (performance.now() - p.gpT[i]) / 850, on[5], on[4]); });
    for (const i in N) if (on[i] && !was[i] && (!inGame || this.paused || N[i] === 'pause' || N[i] === 'go')) this.nav(p, N[i]);
    const r = [g.axes[2] || 0, g.axes[3] || 0], m = Math.hypot(...r);
    if (m > 0.7 && !p.gpFlick) p.ev.push({ k: 'skill', x: r[0] / m, z: r[1] / m });
    p.gpFlick = m > 0.4;
    p.gpWas = on;
    p.gp = { x: g.axes[0], y: g.axes[1], b: B.reduce((s, k, i) => s | (on[i] ? 1 << KEYS.indexOf(k) : 0), 0) };
  },

  // Copy a player's controls into the match.
  feed(p, h) {
    const i = h.in, set = (x, z, b) => { const m = Math.hypot(x, z); i.x = m > 0.12 ? x : 0; i.z = m > 0.12 ? z : 0; KEYS.forEach((k, n) => { i[k] = b >> n & 1; }); };
    if (p.src === 'keys') { const s = this.keyStick(); let b = 0; for (const c in this.map) if (this.keys[c]) b |= 1 << KEYS.indexOf(this.map[c]); set(s.x, s.z, b); }
    else if (p.src.startsWith('gp')) { const g = p.gp || { x: 0, y: 0, b: 0 }; set(g.x, g.y, g.b); }
    else { const d = this.link.pads.get(p.src); if (d) set(d.x, d.y, d.held); else set(0, 0, 0); }
    const m = this.match;
    if (m.phase === 'pen') {
      // No touchscreen? Aim with the stick, and hold shoot for power.
      for (const e of p.ev) if (!e.down && (e.k === 'shoot' || e.k === 'pass')) h.swipe = { x: i.x, y: clamp(0.35 - i.z * 0.6, 0, 1), pow: clamp(0.35 + (e.pow || 0) * 0.65, 0, 1) };
      if (p.swipe) h.swipe = p.swipe;
      p.ev.length = 0;
    } else h.ev.push(...p.ev.splice(0));
    p.swipe = null;
  },

  tellPads() {
    if (this.screen === 'title') this.paintTitle();
    const per = {}, m = this.match, live = this.screen === 'match' && !this.paused && m && !m.demo;
    const hints = { title: 'Press OK to start', teams: 'Left and right: change side. Up and down: change club', setup: 'Up and down to move, left and right to change', results: 'OK to carry on', bracket: 'OK to play', match: this.paused ? 'Paused. OK to carry on' : '' };
    this.players.forEach((p, n) => {
      const d = per[p.src] = { p: n, buzz: p.buzz, view: 'menu', hint: hints[this.screen], name: clubById(p.side ? this.set.away : this.set.home).name };
      if (!live) return;
      const h = m.humans[n], q = m.pen;
      if (!h) return;
      d.view = 'play';
      d.name = h.p ? h.p.name : '';
      d.score = `${m.sides[0].club.short} ${m.score[0]}–${m.score[1]} ${m.sides[1].club.short}`;
      d.mode = m.owner ? (m.owner.team === h.team ? 'att' : 'def') : m.to && m.to.team !== h.team ? 'def' : m.sides[h.team].chase === h.p || (m.last && m.last.team === h.team) ? 'att' : 'def';
      if (this.replay || m.phase === 'full' || m.phase === 'break') { d.view = 'menu'; d.hint = this.replay ? 'OK to skip the replay' : ''; }
      if (m.phase === 'pen' && !this.replay) {
        const s = q.shooter === h, g = q.diver === h;
        d.view = 'swipe';
        d.sw = q.step !== 'aim' ? (q.step === 'res' ? (q.in ? 'Goal' : 'No goal') : '…') : s ? 'Swipe to shoot' : g ? (q.dive ? 'Dive locked in' : 'Swipe to dive') : 'Watch the laptop';
        d.tip = q.step !== 'aim' ? '' : s ? 'Direction aims, length lifts it, speed is power. Too hard and it flies over' : g ? 'Pick your corner before they shoot. Swipe again to change your mind' : 'Your turn is coming';
      }
    });
    this.link.tell(per);
  },

  // ---- menus --------------------------------------------------------------

  nav(p, key) {
    const s = this.screen, move = () => this.sound.play('move');
    if (s === 'match') {
      if (key === 'pause') this.pause(!this.paused);
      else if (this.paused) {
        if (key === 'u' || key === 'd') { this.pauseRow = (this.pauseRow + (key === 'd' ? 1 : 2)) % 3; this.paintPause(); move(); }
        if (key === 'go') this.act(['resume', 'restart', 'quit'][this.pauseRow]);
      } else if (key === 'go' && this.replay) this.endReplay();
      return;
    }
    if (s === 'title') { if (key === 'go') this.act('play'); return; }
    if (s === 'teams') {
      if (key === 'back') { this.show('title'); return; }
      if (!p) { if (key === 'go') this.show('setup'); return; }
      if ((key === 'l' || key === 'r') && !p.ready) { p.side = key === 'l' ? 0 : 1; move(); this.paintTeams(); }
      if ((key === 'u' || key === 'd') && !p.ready) this.club(p.side, key === 'u' ? -1 : 1);
      if (key === 'go') { p.ready = true; this.sound.play('pick'); if (this.players.every(q => q.ready)) this.show('setup'); else this.paintTeams(); }
      return;
    }
    if (s === 'setup') {
      const n = this.rows().length;
      if (key === 'back') this.show('teams');
      if (key === 'u') { this.row = (this.row + n - 1) % n; move(); this.paintSetup(); }
      if (key === 'd') { this.row = (this.row + 1) % n; move(); this.paintSetup(); }
      if (key === 'l') this.change(-1);
      if (key === 'r') this.change(1);
      if (key === 'go') { if (this.row === n - 1) this.begin(); else { this.row = n - 1; move(); this.paintSetup(); } }
      return;
    }
    if (this.clock - this.shownAt > 0.8) { if (key === 'go') this.next(); if (key === 'back') this.act('quit'); }
  },

  club(side, d) {
    const k = side ? 'away' : 'home', other = side ? 'home' : 'away';
    let i = CLUBS.findIndex(c => c.id === this.set[k]);
    do i = (i + d + CLUBS.length) % CLUBS.length; while (CLUBS[i].id === this.set[other]);
    this.set[k] = CLUBS[i].id;
    store.set('setup', this.set);
    this.sound.play('move');
    this.refresh();
  },

  show(s) {
    this.screen = s;
    this.shownAt = this.clock;
    document.body.dataset.screen = s;
    if (s === 'teams') this.players.forEach(p => { p.ready = false; });
    if (s === 'setup') this.row = this.rows().length - 1;
    if (s !== 'match') this.sound.murmur(false, 0, 1);
    this.sound.drum(['title', 'teams', 'setup', 'bracket'].includes(s));
    if (['title', 'teams', 'setup'].includes(s) && (!this.match || !this.match.demo)) this.attract();
    this.refresh();
  },

  refresh() {
    if (this.screen === 'title') this.paintTitle();
    if (this.screen === 'teams') { if (this.players.length) this.paintTeams(); else this.show('title'); }
    if (this.screen === 'setup') this.paintSetup();
  },

  paintTitle() {
    const n = this.players.filter(p => p.src !== 'keys').length;
    el('phones').textContent = n ? `${n} controller${n > 1 ? 's' : ''} connected. Press OK.` : this.link.why === 'offline' && !this.link.ok ? 'Phones can’t connect in this view. Keyboard works.' : 'Waiting for a phone…';
    el('phones').classList.toggle('yes', !!n);
  },

  shirt(kit) {
    const [pat, a, b] = kit, id = 'k' + (this.kid = (this.kid || 0) + 1), R = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${b}"/>`;
    const art = { hoops: [20, 48, 76, 104].map(y => R(0, y, 140, 14)).join(''), stripes: [38, 62, 86].map(x => R(x, 0, 13, 140)).join(''), pin: [36, 46, 56, 66, 76, 86, 96, 106].map(x => R(x, 0, 2, 140)).join(''), halves: R(70, 0, 70, 140), band: R(0, 50, 140, 24), quarters: R(70, 0, 70, 62) + R(0, 62, 70, 80), sash: `<path d="M30 10h24l62 120H92z" fill="${b}"/>`, chevron: `<path d="M20 34l50 34 50-34v24L70 92 20 58z" fill="${b}"/>`, plain: '' }[pat];
    return `<svg viewBox="0 0 140 132" aria-hidden="true"><clipPath id="${id}"><path d="M46 6L16 18 2 50l22 10 8-14v80h76V46l8 14 22-10-14-32L94 6c-6 12-42 12-48 0z"/></clipPath><g clip-path="url(#${id})"><rect width="140" height="140" fill="${a}"/>${art}</g><path d="M46 6c6 12 42 12 48 0" fill="none" stroke="${b}" stroke-width="5"/></svg>`;
  },

  paintTeams() {
    const { kits } = kitsFor(clubById(this.set.home), clubById(this.set.away));
    el('sides').innerHTML = [0, 1].map(s => {
      const c = clubById(s ? this.set.away : this.set.home), bar = (n, v) => `<dt>${n}</dt><dd><i style="width:${(v - 60) * 3.2}%"></i></dd><dd>${v}</dd>`;
      const who = this.players.map((p, i) => p.side === s ? `<li style="--me:${PLAYER_COLOURS[i]}" class="${p.ready ? 'ready' : ''}"><b>Player ${i + 1}</b><span>${p.ready ? 'Ready' : p.src === 'keys' ? 'Keyboard' : p.src.startsWith('gp') ? 'Controller' : 'Phone'}</span><button data-do="swapside" data-arg="${i}" aria-label="Move player ${i + 1} to the other side">${s ? '◀' : '▶'}</button><button data-do="drop" data-arg="${i}" aria-label="Remove player ${i + 1}">×</button></li>` : '').join('');
      return `<section style="--kit:${kits[s][1]}"><small>${s ? 'Away' : 'Home'}</small><div class="pickclub"><button data-do="club" data-arg="${s},-1" aria-label="Previous club">▲</button><h3>${c.name}</h3><button data-do="club" data-arg="${s},1" aria-label="Next club">▼</button></div><div class="shirt">${this.shirt(kits[s])}</div><dl>${bar('Attack', c.att)}${bar('Midfield', c.mid)}${bar('Defence', c.def)}</dl><ul>${who || '<li class="none">Computer</li>'}</ul></section>`;
    }).join('');
    el('addkeys').hidden = this.players.length >= 4 || this.players.some(p => p.src === 'keys');
  },

  rows() {
    const S = this.set, m = MODES[S.mode].id, shapes = [['', 'Default'], ...Object.keys(SHAPES[S.size]).map(k => [k, k])];
    const rows = [{ k: 'mode', label: 'Mode', opts: MODES.map((q, i) => [i, q.name]) }];
    if (m !== 'pens') rows.push({ k: 'size', label: 'Players a side', opts: [[5, '5'], [7, '7'], [11, '11']] });
    rows.push({ k: 'venue', label: 'Setting', opts: VENUES.map((v, i) => [i, v.name]).filter(v => !VENUES[v[0]].cage || S.size === 5 || m === 'pens') });
    rows.push({ k: 'level', label: 'Computer skill', opts: Object.keys(SKILLS).map(k => [k, SKILLS[k].name]) });
    if (m !== 'pens') rows.push({ k: 'half', label: 'Half length', opts: [[60, '1 minute'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes']] },
      { k: 'shapeH', label: m === 'cup' ? 'Your shape' : 'Home shape', opts: shapes }, ...(m === 'cup' ? [] : [{ k: 'shapeA', label: 'Away shape', opts: shapes }]),
      { k: 'offside', label: 'Offside', opts: [['auto', '11-a-side only'], ['on', 'On'], ['off', 'Off']] }, { k: 'cam', label: 'Camera', opts: [['wide', 'Broadcast'], ['close', 'Close']] });
    rows.push({ go: true });
    for (const r of rows) if (r.opts && !r.opts.some(o => o[0] === S[r.k])) S[r.k] = r.opts[0][0];
    return rows;
  },

  change(d) {
    const r = this.rows()[this.row];
    if (!r || !r.opts) return;
    const i = r.opts.findIndex(o => o[0] === this.set[r.k]);
    this.set[r.k] = r.opts[(i + d + r.opts.length) % r.opts.length][0];
    store.set('setup', this.set);
    this.sound.play('move');
    if (r.k === 'venue' || r.k === 'size') { clearTimeout(this.pre); this.pre = setTimeout(() => this.screen === 'setup' && this.attract(), 280); }
    this.paintSetup();
  },

  paintSetup() {
    const rows = this.rows(), S = this.set, v = VENUES[S.venue];
    this.row = Math.min(this.row, rows.length - 1);
    el('rows').innerHTML = rows.map((r, i) => r.go ? `<button class="big ${i === this.row ? 'at' : ''}" data-do="begin">Kick off</button>`
      : `<div class="${i === this.row ? 'at' : ''}"><span>${r.label}</span><button data-do="row" data-arg="${i},-1" aria-label="${r.label}: previous">◀</button><b>${r.opts.find(o => o[0] === S[r.k])[1]}</b><button data-do="row" data-arg="${i},1" aria-label="${r.label}: next">▶</button></div>`).join('');
    el('modeTip').textContent = MODES[S.mode].tip;
    el('venueName').textContent = v.name;
    el('venueTip').textContent = v.note;
  },

  // ---- starting things ----------------------------------------------------

  attract() {
    const S = this.set, cs = CLUBS.slice().sort(() => Math.random() - 0.5), v = VENUES[S.venue], size = v.cage ? 5 : S.size;
    this.stage(new Match({ size, venue: v, clubs: this.screen === 'title' ? cs.slice(0, 2) : [clubById(S.home), clubById(S.away)], half: 9999, level: 'sharp', on: (e, p, d) => { if (e === 'goal') this.ground.cheer = 1.2; } }));
    this.match.demo = true;
    for (let i = 0; i < 400; i++) this.match.step(1 / 60);
  },

  stage(match) {
    if (this.ground) this.ground.dispose();
    this.match = match;
    this.ground = new Ground(match);
    this.crew = new Crew(this.ground.scene, match);
    this.tape = [];
    this.tapeT = 0;
    this.replay = null;
    this.shownReplay = false;
    document.body.classList.remove('replaying');
    this.shake = 0;
    this.marks = match.humans.map((h, i) => {
      const g = new THREE.Group(), c = lin(PLAYER_COLOURS[i]), ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthWrite: false })), tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 4), new THREE.MeshBasicMaterial({ color: c, fog: false }));
      ring.position.y = 0.03;
      tip.rotation.x = Math.PI;
      tip.position.y = 2.75;
      g.add(ring, tip);
      this.ground.scene.add(g);
      return { g, tip };
    });
    this.look.set(match.ball.x, 0, match.ball.z);
  },

  begin() {
    this.sound.play('pick');
    const m = MODES[this.set.mode].id, S = this.set;
    this.cup = null;
    if (m === 'cup') {
      const mine = this.players[0] && this.players[0].side ? S.away : S.home, rest = CLUBS.filter(c => c.id !== mine).sort(() => Math.random() - 0.5).slice(0, 7).map(c => c.id), eight = [mine, ...rest];
      this.cup = { mine, round: 0, ties: [[0, 1], [2, 3], [4, 5], [6, 7]].map(([a, b]) => ({ a: eight[a], b: eight[b] })), past: [] };
      this.paintBracket();
      this.show('bracket');
      return;
    }
    this.kick();
  },

  kick() {
    document.body.classList.add('busy');
    setTimeout(() => { this.setup(); document.body.classList.remove('busy'); }, 40);
  },

  setup() {
    const S = this.set, m = MODES[S.mode].id, v = VENUES[S.venue], size = m === 'pens' ? (v.cage ? 5 : 11) : S.size, tie = this.cup && this.cup.ties.find(t => t.a === this.cup.mine || t.b === this.cup.mine);
    const clubs = tie ? [this.cup.mine, tie.a === this.cup.mine ? tie.b : tie.a] : [S.home, S.away], ladder = Object.keys(SKILLS), lv = ladder[clamp(ladder.indexOf(S.level) + (this.cup && this.cup.round === 2 ? 1 : 0), 0, 3)];
    this.finalWhistle = 0;
    this.card = 0;
    this.stage(new Match({ size, venue: v, clubs: clubs.map(clubById), half: S.half, level: lv, knockout: !!this.cup, pensOnly: m === 'pens', shapes: [S.shapeH, this.cup ? '' : S.shapeA],
      offside: S.offside === 'on' || (S.offside === 'auto' && size === 11), humans: this.players.map(p => ({ team: this.cup ? 0 : p.side })), on: (e, p, d) => this.event(e, p, d) }));
    this.players.forEach(p => { p.ev.length = 0; p.swipe = null; });
    this.paused = false;
    el('pause').hidden = true;
    this.show('match');
    const c = this.match.sides;
    el('bug').innerHTML = `<span style="--kit:${this.crew.kits[0][1]}">${c[0].club.short}</span><b id="bugScore"></b><span style="--kit:${this.crew.kits[1][1]}">${c[1].club.short}</span><i id="bugTime"></i>`;
    el('chips').innerHTML = this.players.map((p, i) => `<div style="--me:${PLAYER_COLOURS[i]}"><b></b><i><u></u></i></div>`).join('');
    this.banner(m === 'pens' ? 'Shootout' : `${c[0].club.name} v ${c[1].club.name}`, this.cup ? ['Quarter-final', 'Semi-final', 'The final'][this.cup.round] : v.name, 3);
    this.sound.whistle(1);
    this.R.compile(this.ground.scene, this.cam);
  },

  // ---- what just happened -------------------------------------------------

  banner(a, b = '', t = 2.4) { el('banner').innerHTML = ''; const x = document.createElement('b'), y = document.createElement('span'); x.textContent = a; y.textContent = b; el('banner').append(x, y); el('banner').className = 'on'; this.bannerT = t; },
  say(t) { el('say').textContent = t; el('say').className = 'on'; this.sayT = 2.6; },
  buzzTeam(team) { this.match.humans.forEach((h, i) => { if (h.team === team && this.players[i]) this.players[i].buzz++; }); },

  event(e, p, d) {
    const S = this.sound, m = this.match, G = this.ground, club = t => m.sides[t].club.name, h = p && p.human >= 0 ? this.players[p.human] : null, near = Math.abs(m.ball.x) > m.f.L * 0.3;
    if (e === 'kick') S.play('kick', d);
    if (e === 'bounce') S.play('bounce', d);
    if (e === 'wall') S.play('wall', d);
    if (e === 'won') { S.play('touch'); if (h) h.buzz++; }
    if (e === 'lunge') S.play('tackle');
    if (e === 'block') S.play('glove');
    if (e === 'shot') { G.cheer = Math.max(G.cheer, 0.35); this.lastShot = this.clock; }
    if (e === 'post') { S.play('post'); S.play('ooh'); this.say('Off the woodwork!'); this.shake = 0.3; }
    if (e === 'save') { S.play('glove'); S.play('ooh'); G.cheer = 0.45; this.say(`${p.name} ${d.dive ? 'dives and saves' : 'holds on'}`); }
    if (e === 'goal') {
      S.play('net'); S.play('roar'); S.whistle(1);
      G.cheer = 1.5;
      this.goalAt = this.clock;
      this.banner(d.own ? 'Own goal' : 'Goal', `${p ? p.name + ', ' : ''}${club(d.team)}, ${m.minute()}’`, 3.2);
      this.buzzTeam(d.team);
    }
    if (e === 'dead') { if (d.kind !== 'offside' && d.kind !== 'foul' && d.kind !== 'pen') this.say({ throw: 'Throw-in, ', corner: 'Corner, ', goalkick: 'Goal kick, ' }[d.kind] + club(d.team)); if (this.lastShot && this.clock - this.lastShot < 2 && d.kind === 'goalkick') { S.play('groan'); this.lastShot = 0; } }
    if (e === 'offside') { S.whistle(1); this.say(`Offside, ${p.name}`); }
    if (e === 'foul') { S.whistle(1); S.play('groan'); if (d.pen) this.banner('Penalty', club(d.on.team), 2.2); else this.say(`Foul by ${p.name}`); if (h) h.buzz++; }
    if (e === 'trick' && h) S.play('touch');
    if (e === 'half') { S.whistle(2); this.banner('Half-time', `${m.score[0]}–${m.score[1]}`, 4); }
    if (e === 'topens') { S.whistle(3); this.banner('Level at full time', 'It goes to penalties', 3.6); }
    if (e === 'pen') { this.penCam = this.clock; }
    if (e === 'penres') { if (d.in) { S.play('net'); S.play('roar'); G.cheer = 1; } else S.play('groan'); this.banner(d.in ? 'Scored' : d.saved ? 'Saved' : 'Missed', p.name, 1.6); if (!d.inMatch) this.buzzTeam(d.in ? d.team : 1 - d.team); }
    if (e === 'full') { S.whistle(3); G.cheer = 1.2; this.finalWhistle = this.clock; const w = m.winner(); this.banner(w < 0 ? 'All square' : `${club(w)} win`, m.pens ? `${m.score[0]}–${m.score[1]}, ${this.tally().join('–')} on penalties` : `${m.score[0]}–${m.score[1]}`, 4); if (w >= 0) this.buzzTeam(w); }
  },

  tally() { return this.match.pens.score.map(s => s.reduce((a, b) => a + b, 0)); },

  pause(on) {
    if (this.screen !== 'match') return;
    if (!on) this.players.forEach(p => { if (p.lost) { p.lost = false; if (!this.players.some(q => q.src === 'keys')) p.src = 'keys'; } });
    this.paused = on;
    this.pauseRow = 0;
    el('pause').hidden = !on;
    this.paintPause();
  },

  paintPause() {
    const lost = this.players.findIndex(p => p.lost);
    el('pauseWhy').textContent = lost >= 0 ? `Player ${lost + 1}’s phone dropped out. Wake it up and it will rejoin, or carry on with the keyboard.` : 'The ball will wait.';
    el('pauseList').querySelectorAll('button').forEach((b, i) => b.classList.toggle('at', i === this.pauseRow));
  },

  results() {
    const m = this.match, w = m.winner(), c = m.sides.map(s => s.club), S = m.stats, tot = S[0].ball + S[1].ball || 1, k = this.crew.kits;
    el('resHead').textContent = w < 0 ? 'A draw' : `${c[w].name} win`;
    const goals = t => { const by = {}; m.goals.filter(g => g.team === t).forEach(g => (by[g.name] = by[g.name] || []).push(g.min + '’')); return Object.entries(by).map(([n, at]) => `<li>${n} ${at.join(', ')}</li>`).join(''); };
    const row = (n, a, b) => `<div class="stat"><b>${a}</b><span>${n}<i><u style="flex:${a * 10 + 1};background:${k[0][1]}"></u><u style="flex:${b * 10 + 1};background:${k[1][1]}"></u></i></span><b>${b}</b></div>`;
    el('resBody').innerHTML = `<div class="final"><div>${this.shirt(k[0])}<h3>${c[0].name}</h3><ul>${goals(0)}</ul></div><strong>${m.period === 5 && !this.cup && !m.goals.length ? this.tally().join('–') : m.score.join('–')}${m.pens && (this.cup || m.goals.length) ? `<small>${this.tally().join('–')} on penalties</small>` : ''}</strong><div>${this.shirt(k[1])}<h3>${c[1].name}</h3><ul>${goals(1)}</ul></div></div>`
      + (S[0].passes + S[1].passes ? row('Possession %', Math.round(S[0].ball / tot * 100), 100 - Math.round(S[0].ball / tot * 100)) + row('Shots', S[0].shots, S[1].shots) + row('On target', S[0].target, S[1].target) + row('Passes completed', S[0].done, S[1].done) + row('Tackles won', S[0].tackles, S[1].tackles) + row('Saves', S[0].saves, S[1].saves) + row('Corners', S[0].corners, S[1].corners) : '');
    if (this.cup) {
      const t = this.cup.ties.find(q => q.a === this.cup.mine || q.b === this.cup.mine);
      this.cup.ties.forEach(q => {
        if (q === t) { const me = q.a === this.cup.mine; q.win = w === 0 ? this.cup.mine : (me ? q.b : q.a); q.txt = me ? m.score.join('–') : m.score.slice().reverse().join('–'); if (m.pens) q.txt += ' p'; return; }
        const A = clubById(q.a), B = clubById(q.b), pw = c2 => (c2.att + c2.mid + c2.def) / 240, g = s => { let n = 0; for (let i = 0; i < 6; i++) if (Math.random() < 0.24 * Math.pow(s, 4)) n++; return n; };
        let x = g(pw(A) / pw(B)), y = g(pw(B) / pw(A));
        if (x === y) { if (Math.random() < 0.5) x++; else y++; }
        q.win = x > y ? q.a : q.b;
        q.txt = `${x}–${y}`;
      });
      this.cup.out = t.win !== this.cup.mine;
      this.cup.done = this.cup.out || this.cup.round === 2;
      if (this.cup.done && !this.cup.out) el('resHead').textContent = `${clubById(this.cup.mine).name} win the Lantern Cup!`;
      if (this.cup.out) el('resHead').textContent = `Out of the cup in the ${['quarter-final', 'semi-final', 'final'][this.cup.round]}`;
    }
    el('nextBtn').textContent = this.cup ? (this.cup.done ? 'Finish' : 'See the draw') : 'Play again';
    this.show('results');
  },

  next() {
    this.sound.play('pick');
    if (this.screen === 'bracket') { this.kick(); return; }
    if (!this.cup) { this.kick(); return; }
    if (this.cup.done) { this.cup = null; this.show('setup'); return; }
    const w = this.cup.ties.map(t => t.win);
    this.cup.past.push(this.cup.ties);
    this.cup.ties = [];
    for (let i = 0; i < w.length; i += 2) this.cup.ties.push({ a: w[i], b: w[i + 1] });
    this.cup.round++;
    this.paintBracket();
    this.show('bracket');
  },

  paintBracket() {
    const c = this.cup, all = [...c.past, c.ties], name = id => id ? `<span class="${id === c.mine ? 'you' : ''}" style="--kit:${clubById(id).kit[1]}">${clubById(id).name}</span>` : '<span class="tbd">To be decided</span>';
    el('draw').innerHTML = [4, 2, 1].map((n, r) => `<div><h3>${['Quarter-finals', 'Semi-finals', 'Final'][r]}</h3>${Array.from({ length: n }, (_, i) => { const t = (all[r] || [])[i] || {}; return `<article>${name(t.a)}<em>${t.txt || 'v'}</em>${name(t.b)}</article>`; }).join('')}</div>`).join('');
  },

  // ---- every frame --------------------------------------------------------

  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = (now - this.last) / 1000;
    this.last = now;
    this.step(clamp(raw, 0, 0.05));
    if (raw < 0.2 && !document.hidden) {
      this.slow = (this.slow || 0) * 0.97 + (raw > 0.0215 ? 0.03 : 0);
      if (this.slow > 0.55 && this.sizeAt < this.sizes.length - 1 && this.clock - (this.sizedAt || 0) > 3) { this.sizeAt++; this.sizedAt = this.clock; this.slow = 0; this.resize(); }
    }
  },

  step(dt) {
    this.clock += dt;
    this.sync();
    const m = this.match, live = this.screen === 'match';
    if (!m) return;
    if (!(live && this.paused)) {
      if (live) m.humans.forEach((h, i) => { if (this.players[i]) this.feed(this.players[i], h); });
      const n = Math.max(1, Math.ceil(dt / 0.0168));
      if (live || m.demo) for (let i = 0; i < n; i++) m.step(dt / n);
      if (live) this.record(dt);
    }
    if (live && !this.paused) {
      if (this.replay) this.runReplay(dt); else if (m.phase === 'goal' && !m.demo && this.clock - this.goalAt > 3 && !this.shownReplay) this.startReplay();
      if (m.phase !== 'goal') this.shownReplay = false;
      if (this.finalWhistle && this.clock - this.finalWhistle > 4.2) { this.finalWhistle = 0; this.results(); }
    }
    this.draw(live && this.paused ? 0 : dt);
    if (live) this.hud(dt);
  },

  shot(p) {
    const m = this.match, holding = m.owner === p && m.held;
    let mood = 0, act = p.act;
    if (!act && holding) act = 'hold';
    if (!act && m.phase === 'set' && m.set.p === p && m.set.kind === 'throw') act = 'over';
    if (m.phase === 'goal' && m.scorer) mood = p === m.scorer ? 1 : p.team === m.scorer.team ? 2 : 3;
    if (m.phase === 'full' && m.winner() >= 0) mood = p.team === m.winner() ? 2 : 3;
    return { x: p.x, z: p.z, y: p.y, face: p.face, stride: p.stride, sp: Math.hypot(p.vx, p.vz), act, actT: p.actT, side: p.side, slide: p.slide, high: p.high, mood };
  },

  // Keep the last few seconds on tape for replays.
  record(dt) {
    const m = this.match;
    if (!['play', 'goal', 'set', 'pen'].includes(m.phase) || (m.phase === 'goal' && this.clock - this.goalAt > 1.1)) return;
    this.tapeT += dt;
    if (this.tapeT < 1 / 30) return;
    this.tapeT = 0;
    this.tape.push({ b: [m.ball.x, m.ball.y, m.ball.z], p: m.all.map(p => { const s = this.shot(p); s.mood = 0; return s; }) });
    if (this.tape.length > 165) this.tape.shift();
  },

  startReplay() {
    this.shownReplay = true;
    if (this.tape.length < 60) return;
    this.replay = { t: Math.max(0, this.tape.length / 30 - 4.6), end: this.tape.length / 30 - 0.1, view: Math.floor(Math.random() * 3), s: Math.sign(this.match.ball.x) };
    document.body.classList.add('replaying');
  },
  endReplay() { this.replay = null; document.body.classList.remove('replaying'); this.tape = []; if (this.match.phase === 'goal') this.match.wait = Math.min(this.match.wait, 0.05); },
  runReplay(dt) { const r = this.replay; r.t += dt * (r.end - r.t < 2 ? 0.55 : 0.9); if (r.t >= r.end || this.match.phase !== 'goal') this.endReplay(); },

  draw(dt) {
    const m = this.match, c = this.cam, r = this.replay;
    let b = m.ball;
    if (r) {
      const f = r.t * 30, i = Math.min(Math.floor(f), this.tape.length - 2), u = f - i, A = this.tape[i], B = this.tape[i + 1], mix = (a, q) => lerp(a, q, u);
      b = { x: mix(A.b[0], B.b[0]), y: mix(A.b[1], B.b[1]), z: mix(A.b[2], B.b[2]) };
      A.p.forEach((p, n) => { const q = B.p[n]; this.crew.pose(n, { ...p, x: mix(p.x, q.x), z: mix(p.z, q.z), y: mix(p.y, q.y), face: p.face + wrapPi(q.face - p.face) * u, stride: mix(p.stride, q.stride) }, this.clock, dt); });
    } else m.all.forEach((p, n) => this.crew.pose(n, this.shot(p), this.clock, dt));
    this.crew.flush();
    this.marks.forEach((k, i) => { const h = m.humans[i]; k.g.visible = !!h.p && !r && ['play', 'set', 'dead'].includes(m.phase); if (h.p) { k.g.position.set(h.p.x, h.p.y, h.p.z); k.tip.position.y = 2.7 + Math.sin(this.clock * 5) * 0.07; k.tip.rotation.y = this.clock * 2; } });
    this.camera(dt, b);
    this.ground.update(this.clock, dt, b, this.look);
    this.R.render(this.ground.scene, c);
  },

  camera(dt, b) {
    const m = this.match, f = m.f, c = this.cam, r = this.replay, ease = k => 1 - Math.exp(-dt * k), L = f.L / 2, W = f.W / 2;
    let pos, look, fov = 27, k = 3.2, cut = false;
    if (r) {
      const gx = r.s * L;
      if (r.view === 0) { pos = [gx + r.s * 7, 3.6, clamp(b.z * 0.4, -4, 4) + 3]; look = [b.x, 0.8, b.z]; fov = 34; }
      else if (r.view === 1) { pos = [b.x - r.s * 5, 2.2, b.z + 9]; look = [b.x + r.s * 2, 1, b.z]; fov = 36; }
      else { pos = [gx - r.s * 13, 9, W * 0.55 + 6]; look = [lerp(b.x, gx, 0.35), 0.8, b.z * 0.7]; fov = 34; }
      k = 7;
      if (!r.cut) { r.cut = true; cut = true; }
    } else if (m.phase === 'pen') {
      const e = m.pen.end, close = this.clock - this.penCam;
      pos = [e * (L - f.spot - 7.2), 2.7, -e * 2.3]; look = [e * L, 0.95, e * 0.1]; fov = 36;
      if (close < 0.05) cut = true;
    } else if (m.phase === 'goal' && m.scorer && this.clock - this.goalAt > 1.0 && !m.demo) {
      const s = m.scorer; pos = [s.x + Math.sin(this.clock * 0.3) * 3, 2.6, s.z + (s.z > W * 0.6 ? -8 : 8)]; look = [s.x, 1.25, s.z]; fov = 34; k = 2.6; if (!this.scorerCut) { this.scorerCut = true; cut = true; }
    } else if (this.screen === 'title' || m.phase === 'full') {
      const a = this.clock * 0.05; pos = [b.x * 0.6 + Math.sin(a) * 14, 7 + Math.sin(a * 1.7) * 2, W * 0.5 + 13]; look = [b.x * 0.9, 0.8, b.z * 0.5 - 2]; fov = 34; k = 1.3;
      if (this.wasScreen !== this.screen) cut = true;
    } else {
      const close = this.set.cam === 'close', big = f.L > 90 ? 1.12 : f.L > 60 ? 1 : 0.86, narrow = clamp(1.6 / c.aspect, 1, 1.6), v = m.owner ? m.dir[m.owner.team] * 3.2 : clamp((m.ball.vx || 0) * 0.35, -5, 5);
      const x = clamp(b.x + v, -L + (close ? 8 : 14), L - (close ? 8 : 14)), z = b.z * 0.62;
      pos = [x * 0.94, (close ? 13 : 18.5) * big * narrow, z * 0.35 + W * 0.42 + (close ? 21 : 29) * big * narrow]; look = [x, 0, z - 1.5]; fov = 27; k = 2.8;
      if (this.wasScreen !== this.screen || this.wasPhase === 'goal' && m.phase === 'set' || this.wasPhase === 'break' && m.phase !== 'break' || this.wasPhase === 'pen' && m.phase !== 'pen') cut = true;
    }
    if (m.phase !== 'goal') this.scorerCut = false;
    if (this.wasReplay && !r) cut = true;
    this.wasReplay = !!r;
    this.wasScreen = this.screen;
    this.wasPhase = m.phase;
    if (cut || !this.camReady) { c.position.set(...pos); this.look.set(...look); c.fov = fov; this.camReady = true; }
    else { const e = ease(k); c.position.lerp(new THREE.Vector3(...pos), e); this.look.lerp(new THREE.Vector3(...look), ease(k * 1.5)); c.fov += (fov - c.fov) * e; }
    this.shake = Math.max(0, this.shake - dt);
    c.lookAt(this.look.x + (Math.random() - 0.5) * this.shake, this.look.y + (Math.random() - 0.5) * this.shake, this.look.z);
    c.updateProjectionMatrix();
  },

  hud(dt) {
    const m = this.match, put = (n, t) => { if (n.textContent !== t) n.textContent = t; }, pens = m.pens;
    put(el('bugScore'), pens && !m.goals.length && !this.cup ? this.tally().join('–') : m.score.join('–'));
    put(el('bugTime'), pens ? 'Pens' : m.t > m.half ? `${m.period === 1 ? 45 : 90}+` : `${Math.floor(m.t / m.half * 45) + (m.period === 2 ? 45 : 0)}:${String(Math.floor(m.t / m.half * 2700) % 60).padStart(2, '0')}`);
    el('spots').hidden = !pens;
    document.body.classList.toggle('spotkick', m.phase === 'pen');
    if (pens) { const sig = JSON.stringify(pens.score); if (sig !== this.pensSig) { this.pensSig = sig; el('spots').innerHTML = pens.score.map((s, t) => `<div><span>${m.sides[t].club.short}</span>${Array.from({ length: Math.max(5, s.length) }, (_, i) => `<i class="${s[i] === undefined ? '' : s[i] ? 'in' : 'out'}"></i>`).join('')}</div>`).join(''); } }
    m.humans.forEach((h, i) => { const d = el('chips').children[i]; if (!d) return; put(d.firstChild, h.p ? `${h.p.num} ${h.p.name}` : ''); d.lastChild.firstChild.style.width = h.hold ? clamp(h.hold.t / 0.85, 0, 1) * 100 + '%' : 0; d.lastChild.firstChild.style.background = h.hold && h.hold.t > 0.78 ? '#ff6a4d' : ''; });
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0 || this.replay) { this.bannerT = 0; el('banner').className = ''; } }
    if (this.sayT > 0) { this.sayT -= dt; if (this.sayT <= 0) el('say').className = ''; }
    const near = 1 - clamp((m.f.L / 2 - Math.abs(m.ball.x)) / (m.f.L * 0.35), 0, 1);
    this.sound.murmur(!this.paused, clamp(0.15 + near * 0.5 + this.ground.cheer * 0.4 + (pens ? 0.2 : 0), 0, 1), dt);
    // Radar
    const cv = el('radar'), g = cv.getContext('2d'), w = cv.width, hh = cv.height, X = x => (x / m.f.L + 0.5) * (w - 16) + 8, Z = z => (z / m.f.W + 0.5) * (hh - 16) + 8;
    g.clearRect(0, 0, w, hh);
    g.fillStyle = 'rgba(16,20,44,.62)';
    g.fillRect(0, 0, w, hh);
    g.strokeStyle = 'rgba(246,243,234,.5)';
    g.lineWidth = 2;
    g.strokeRect(8, 8, w - 16, hh - 16);
    g.beginPath(); g.moveTo(w / 2, 8); g.lineTo(w / 2, hh - 8); g.stroke();
    for (const p of m.all) { g.beginPath(); g.arc(X(p.x), Z(p.z), p.human >= 0 ? 8 : 5.5, 0, 7); g.fillStyle = p.human >= 0 ? PLAYER_COLOURS[p.human] : this.crew.kits[p.team][1]; g.fill(); g.lineWidth = p.human >= 0 ? 3 : 1.5; g.strokeStyle = p.human >= 0 ? '#fff' : p.team ? '#17151f' : 'rgba(255,255,255,.8)'; g.stroke(); }
    g.beginPath(); g.arc(X(m.ball.x), Z(m.ball.z), 4, 0, 7); g.fillStyle = '#fff'; g.fill();
  }
};

{
  let saved = null;
  try { saved = sessionStorage.getItem('floodlit-role'); } catch (e) { /* fine */ }
  const tag = location.hash.slice(1), small = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 620;
  if (tag === 'controller' || (tag !== 'screen' && saved !== 'host' && small)) Pad.start();
  else {
    Game.start();
    const url = window.LOCAL ? window.LOCAL.pad : PAD_URL;
    if (url && window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); el('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); el('padUrl').textContent = url.replace(/^https:\/\//, ''); } else el('qr').hidden = true;
  }
}
