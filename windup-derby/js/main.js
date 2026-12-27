// The laptop screen: menus, split-screen views, effects and the running race.

const MODES = [
  { id: 'cup', name: 'Cup', tip: 'A run of tracks, points for every finish' },
  { id: 'race', name: 'Single race', tip: 'One track, eight karts' },
  { id: 'knockout', name: 'Knockout', tip: 'Every 20 seconds, last place is out' },
  { id: 'trial', name: 'Time trial', tip: 'No rivals, no gadgets. Race your own ghost' }
];
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('windup-' + k)) || d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('windup-' + k, JSON.stringify(v)); } catch (e) { /* private window */ } }
};

const Game = {
  screen: 'title', players: [], views: [], keys: {}, paused: false, clock: 0,
  set: { mode: 0, track: 0, cup: 0, level: 'medium', pace: 'brisk', rivals: 7, laps: 0, gadgets: 'normal', mirror: false },

  start() {
    document.body.className = 'host';
    Object.assign(this.set, store.get('setup', {}));
    this.sound = new Sound();
    this.link = new Link('host');
    this.canvas = el('view');
    const R = this.R = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = THREE.sRGBEncoding;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.setScissorTest(true);
    makeEnv(R);
    this.sizes = [Math.min(devicePixelRatio || 1, 2), 1.5, 1.2, 1, 0.8].filter((v, i, a) => i === 0 || v < a[0]);
    this.sizeAt = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.wire();
    this.buildShelf();
    this.attract();
    this.show('title');
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
    setInterval(() => this.tellPads(), 100);
  },

  resize() {
    this.w = innerWidth;
    this.h = innerHeight;
    this.R.setPixelRatio(this.sizes[this.sizeAt]);
    this.R.setSize(this.w, this.h, false);
  },

  // ---- players and input --------------------------------------------------

  wire() {
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(Arrow|Space|Enter|Tab)/.test(e.code)) e.preventDefault();
      this.sound.wake();
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyM') { this.toggleSound(); return; }
      if (e.code === 'KeyF') { this.fullscreen(); return; }
      const wasd = { KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd', KeyE: 'go' }, arrows = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Enter: 'go', Space: 'go' };
      const two = this.players.some(p => p.src === 'keysB');
      if (e.code === 'Escape' || e.code === 'KeyP') this.nav(null, this.screen === 'race' ? 'pause' : 'back');
      else if (e.code === 'Backspace') this.nav(null, 'back');
      else if (arrows[e.code]) this.nav(this.keyPlayer('keysA'), arrows[e.code]);
      else if (wasd[e.code]) this.nav(this.keyPlayer(two ? 'keysB' : 'keysA'), wasd[e.code]);
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });
    addEventListener('pointerdown', () => this.sound.wake());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.screen === 'race' && !this.over) this.pause(true); });
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-do]');
      if (!b) return;
      b.blur();
      this.act(b.dataset.do, b.dataset.arg);
    });
  },

  act(what, arg) {
    if (what === 'play') { if (!this.players.length) this.addPlayer('keysA'); this.show('garage'); }
    if (what === 'addkeys') { const has = s => this.players.some(p => p.src === s); if (!has('keysA')) this.addPlayer('keysA'); else if (!has('keysB')) this.addPlayer('keysB'); this.paintGarage(); }
    if (what === 'drop') { this.players.splice(Number(arg), 1); if (!this.players.length) this.show('title'); else this.paintGarage(); }
    if (what === 'racer') { const p = this.players.find(q => q.src.startsWith('keys')) || this.players[0]; if (p && !p.ready) this.choose(p, Number(arg)); }
    if (what === 'ready') { this.players.forEach(p => { p.ready = true; }); this.show('setup'); }
    if (what === 'row') { this.row = Number(arg.split(',')[0]); this.change(Number(arg.split(',')[1])); }
    if (what === 'race') this.begin();
    if (what === 'back') this.nav(null, 'back');
    if (what === 'resume') this.pause(false);
    if (what === 'restart') { this.pause(false); this.launch(); }
    if (what === 'quit') { this.pause(false); this.cup = null; this.show('setup'); }
    if (what === 'next') this.next();
    if (what === 'sound') this.toggleSound();
    if (what === 'full') this.fullscreen();
  },

  toggleSound() { const m = this.sound.mute(); el('soundBtn').textContent = m ? 'Sound off' : 'Sound on'; },
  fullscreen() { const d = document; const q = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen && d.documentElement.requestFullscreen(); if (q && q.catch) q.catch(() => {}); },

  keyPlayer(src) {
    const p = this.players.find(q => q.src === src);
    return p || (this.players[0] || null);
  },

  addPlayer(src) {
    if (this.players.length >= 4) return null;
    const used = this.players.map(p => p.racer), free = RACERS.findIndex((_, i) => !used.includes(i));
    const p = { src, racer: free, ready: false, buzz: 0, help: false };
    this.players.push(p);
    this.sound.play('pick');
    return p;
  },

  syncPads() {
    const pads = this.link.pads, now = performance.now();
    for (const [id, pad] of pads) {
      if (this.players.some(p => p.src === id)) continue;
      const lost = this.players.find(p => p.sid && p.sid === pad.sid && !pads.has(p.src)) || this.players.find(p => p.lost);
      if (lost) { lost.src = id; lost.sid = pad.sid; lost.lost = false; lost.gone = 0; pad.press = []; if (!this.players.some(p => p.lost)) this.paintPause(); continue; }
      if (this.screen !== 'race' && this.screen !== 'results') {
        const np = this.addPlayer(id);
        if (np) np.sid = pad.sid;
        pad.press = [];
        if (this.screen === 'setup') this.show('garage');
        this.refresh();
      }
    }
    for (const p of this.players.slice()) {
      if (p.src.startsWith('keys')) continue;
      const pad = pads.get(p.src);
      if (pad && now - pad.seen < 2500) { p.gone = 0; continue; }
      p.gone = p.gone || now;
      if (this.screen === 'race' && !this.over) {
        if (!p.lost && now - p.gone > 400) { p.lost = true; this.pause(true); }
      } else if (now - p.gone > 2500) { this.players.splice(this.players.indexOf(p), 1); this.refresh(); }
    }
    for (const p of this.players.slice()) {
      const pad = pads.get(p.src);
      while (pad && pad.press && pad.press.length) this.nav(p, pad.press.shift());
    }
  },

  read(p, inp) {
    const K = this.keys;
    if (p.src === 'keysA' || p.src === 'keysB') {
      const both = !this.players.some(q => q.src === 'keysB'), a = p.src === 'keysA', b = p.src === 'keysB' || both;
      const L = (a && K.ArrowLeft) || (b && K.KeyA), R = (a && K.ArrowRight) || (b && K.KeyD);
      inp.steer = (R ? 1 : 0) - (L ? 1 : 0);
      inp.gas = (a && K.ArrowUp) || (b && K.KeyW) ? 1 : 0;
      inp.brake = (a && K.ArrowDown) || (b && K.KeyS) ? 1 : 0;
      inp.drift = (a && (K.Space && both || K.ShiftRight || K.Slash)) || (b && K.ShiftLeft) ? 1 : 0;
      inp.item = (a && (K.Enter || (both && K.KeyE))) || (b && (K.KeyE || K.KeyQ)) ? 1 : 0;
      return;
    }
    const pad = this.link.pads.get(p.src);
    if (!pad) { inp.steer = inp.gas = inp.drift = inp.item = 0; return; }
    inp.steer = pad.steer;
    inp.gas = pad.held & BTN.gas ? 1 : 0;
    inp.brake = pad.held & BTN.brake ? 1 : 0;
    inp.drift = pad.held & BTN.drift ? 1 : 0;
    inp.item = pad.held & BTN.item ? 1 : 0;
  },

  tellPads() {
    if (this.screen === 'title') this.paintTitle();
    const per = {}, hints = { title: 'Press OK to start', garage: 'Left and right to choose, OK when ready', setup: 'Up and down to move, left and right to change', results: 'OK to carry on', race: '' };
    this.players.forEach((p, i) => {
      const v = this.views[i], k = this.screen === 'race' && v && v.k;
      per[p.src] = { p: i, name: RACERS[p.racer].name, buzz: p.buzz, hint: p.ready && this.screen === 'garage' ? 'Ready. Waiting for the others' : this.paused ? 'Paused. OK to carry on' : hints[this.screen],
        ...(k ? { item: k.item || '', place: k.place, wind: this.race.windLevel(k), lap: this.race.mode === 'knockout' ? '' : `Lap ${Math.min(k.lap + 1, this.race.laps)} of ${this.race.laps}` } : {}) };
    });
    for (const id of this.link.pads.keys()) if (!per[id]) per[id] = { full: true };
    this.link.tell(this.screen === 'race' && !this.paused ? 'race' : 'menu', per);
  },

  // ---- menus --------------------------------------------------------------

  nav(p, key) {
    const s = this.screen, move = () => this.sound.play('move');
    if (s === 'race') {
      if (key === 'pause') this.pause(!this.paused);
      else if (this.paused) {
        const n = 3;
        if (key === 'u' || key === 'd') { this.pauseRow = (this.pauseRow + (key === 'd' ? 1 : n - 1)) % n; this.paintPause(); move(); }
        if (key === 'go') this.act(['resume', 'restart', 'quit'][this.pauseRow]);
      }
      return;
    }
    if (s === 'title') {
      if (key === 'go') { this.sound.play('pick'); this.act('play'); }
      return;
    }
    if (s === 'garage') {
      if (key === 'back') { const r = p && p.ready ? p : this.players.find(q => q.ready); if (r) { r.ready = false; this.paintGarage(); } else this.show('title'); return; }
      if (!p) return;
      if ((key === 'l' || key === 'r') && !p.ready) {
        let n = p.racer;
        do n = (n + (key === 'r' ? 1 : 7)) % 8; while (n !== p.racer && this.players.some(q => q !== p && q.racer === n));
        this.choose(p, n);
      }
      if (key === 'go') {
        p.ready = true;
        this.sound.play('pick');
        if (this.players.every(q => q.ready)) this.show('setup'); else this.paintGarage();
      }
      return;
    }
    if (s === 'setup') {
      const rows = this.rows();
      if (key === 'back') { this.players.forEach(q => { q.ready = false; }); this.show('garage'); return; }
      if (key === 'u') { this.row = (this.row + rows.length - 1) % rows.length; move(); this.paintSetup(); }
      if (key === 'd') { this.row = (this.row + 1) % rows.length; move(); this.paintSetup(); }
      if (key === 'l') this.change(-1);
      if (key === 'r') this.change(1);
      if (key === 'go') { if (rows[this.row].go) this.begin(); else { this.row = rows.length - 1; move(); this.paintSetup(); } }
      return;
    }
    if (s === 'results' && this.clock - this.shownAt > 0.8) {
      if (key === 'go') this.next();
      if (key === 'back') this.act('quit');
    }
  },

  choose(p, n) {
    if (this.players.some(q => q !== p && q.racer === n)) return;
    p.racer = n;
    this.sound.play('move');
    this.paintGarage();
  },

  show(s) {
    this.screen = s;
    this.shownAt = this.clock;
    document.body.dataset.screen = s;
    if (s !== 'race') { this.views = []; el('huds').innerHTML = ''; this.sound.quiet(); }
    if (s === 'garage') { this.players.forEach(p => { p.ready = false; }); this.sound.music(TRACKS[3]); }
    if (s === 'title') this.sound.music(TRACKS[0]);
    if (s === 'setup') { this.row = this.rows().length - 1; this.preview(); }
    this.refresh();
  },

  refresh() {
    if (this.screen === 'title') this.paintTitle();
    if (this.screen === 'garage') { if (this.players.length) this.paintGarage(); else this.show('title'); }
    if (this.screen === 'setup') this.paintSetup();
  },

  paintTitle() {
    const n = this.players.filter(p => !p.src.startsWith('keys')).length;
    el('phones').textContent = n ? `${n} phone${n > 1 ? 's' : ''} connected. Press OK on the phone.` : this.link.why === 'offline' && !this.link.ok ? 'Phones can’t connect in this view. Keyboard works.' : 'Waiting for a phone…';
    el('phones').classList.toggle('yes', !!n);
  },

  paintGarage() {
    el('seats').innerHTML = this.players.map((p, i) => {
      const r = RACERS[p.racer], bar = (n, v) => `<dt>${n}</dt><dd><i style="width:${v}%"></i></dd>`;
      return `<li style="--me:${PLAYER_COLOURS[i]}" class="${p.ready ? 'ready' : ''}"><small>Player ${i + 1}, ${p.src === 'keysA' ? 'arrow keys' : p.src === 'keysB' ? 'WASD keys' : 'phone'}</small><b>${r.name}</b>
        <dl>${bar('Speed', 55 + r.speed * 20)}${bar('Pick-up', 45 + r.accel * 24)}${bar('Turning', 50 + r.turn * 22)}${bar('Weight', 25 + r.weight * 24)}</dl>
        <span>${p.ready ? 'Ready' : '◀ ▶ choose, OK when ready'}</span><button data-do="drop" data-arg="${i}" aria-label="Remove player ${i + 1}">Leave</button></li>`;
    }).join('') + (this.players.length < 4 ? `<li class="open"><small>${this.players.length < 3 ? 'Room for more' : 'One more seat'}</small><p>Open the page on another phone, or</p><button data-do="addkeys">Add keyboard player</button></li>` : '');
    this.garageKeys = this.players.map(p => p.racer);
  },

  rows() {
    const S = this.set, m = MODES[S.mode].id, names = (o) => Object.keys(o).map(k => [k, o[k].name]);
    const rows = [{ k: 'mode', label: 'Mode', opts: MODES.map((q, i) => [i, q.name]) }];
    if (m === 'cup') rows.push({ k: 'cup', label: 'Cup', opts: CUPS.map((c, i) => [i, `${c.name}, ${c.tracks.length} tracks`]) });
    else rows.push({ k: 'track', label: 'Track', opts: TRACKS.map((t, i) => [i, t.name]) });
    if (m !== 'trial') {
      rows.push({ k: 'rivals', label: 'Rivals', opts: [0, 1, 2, 3, 4, 5, 6, 7].filter(n => n + this.players.length <= 8 && (m !== 'knockout' || n + this.players.length > 1)).map(n => [n, n ? String(n) : 'None']) });
      rows.push({ k: 'level', label: 'Rival skill', opts: names(LEVELS) });
      rows.push({ k: 'gadgets', label: 'Gadgets', opts: [['normal', 'Normal'], ['frantic', 'Frantic'], ['off', 'Off']] });
    }
    rows.push({ k: 'pace', label: 'Pace', opts: names(PACE) });
    if (m !== 'knockout') rows.push({ k: 'laps', label: 'Laps', opts: [[0, 'Standard'], [1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7']] });
    rows.push({ k: 'mirror', label: 'Mirrored', opts: [[false, 'No'], [true, 'Yes']] });
    rows.push({ go: true });
    for (const r of rows) if (r.opts && !r.opts.some(o => o[0] === S[r.k])) S[r.k] = r.opts[r.opts.length - 1][0];
    return rows;
  },

  change(d) {
    const r = this.rows()[this.row];
    if (!r || !r.opts) return;
    const i = r.opts.findIndex(o => o[0] === this.set[r.k]);
    this.set[r.k] = r.opts[(i + d + r.opts.length) % r.opts.length][0];
    this.sound.play('move');
    store.set('setup', this.set);
    if (['track', 'cup', 'mode', 'mirror'].includes(r.k)) { clearTimeout(this.pre); this.pre = setTimeout(() => this.screen === 'setup' && this.preview(), 260); }
    this.paintSetup();
  },

  picked() {
    const S = this.set, t = MODES[S.mode].id === 'cup' ? trackById(CUPS[S.cup].tracks[0]) : TRACKS[S.track];
    return S.mirror ? mirrored(t) : t;
  },

  paintSetup() {
    const rows = this.rows(), S = this.set, m = MODES[S.mode], t = this.picked();
    this.row = Math.min(this.row, rows.length - 1);
    el('rows').innerHTML = rows.map((r, i) => r.go ? `<button class="big ${i === this.row ? 'at' : ''}" data-do="race">Race</button>`
      : `<div class="${i === this.row ? 'at' : ''}"><span>${r.label}</span><button data-do="row" data-arg="${i},-1" aria-label="${r.label}: previous">◀</button><b>${r.opts.find(o => o[0] === S[r.k])[1]}</b><button data-do="row" data-arg="${i},1" aria-label="${r.label}: next">▶</button></div>`).join('');
    const cup = m.id === 'cup' ? CUPS[S.cup] : null, best = m.id === 'trial' && store.get('ghost-' + this.ghostKey(), null);
    el('pickName').textContent = cup ? cup.name : t.name;
    el('pickTip').textContent = cup ? cup.tracks.map(id => trackById(id).name).join(', ') : t.level;
    el('modeTip').textContent = m.tip + (best ? `. Best so far ${clock(best.time)}` : '');
    const box = el('pickMap'), draw = tr => { const c = this.outline(tr); return `<svg viewBox="${c.vb}"><path d="${c.d}" fill="none" stroke="#1d2433" stroke-width="30" stroke-linejoin="round"/><path d="${c.d}" fill="none" stroke="#fff3d6" stroke-width="17" stroke-linejoin="round"/><circle cx="${c.x}" cy="${c.y}" r="15" fill="#e23d28"/></svg>`; };
    box.innerHTML = (cup ? cup.tracks.map(id => trackById(id)) : [t]).map(q => draw(S.mirror && !q.mirror ? mirrored(q) : q)).join('');
    box.dataset.n = cup ? cup.tracks.length : 1;
  },

  outline(t) {
    const c = new THREE.CatmullRomCurve3(t.pts.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal').getPoints(120), xs = c.map(p => p.x), zs = c.map(p => p.z);
    const x0 = Math.min(...xs) - 24, z0 = Math.min(...zs) - 24;
    return { vb: `${x0 | 0} ${z0 | 0} ${Math.max(...xs) - x0 + 24 | 0} ${Math.max(...zs) - z0 + 24 | 0}`, d: 'M' + c.map(p => `${p.x | 0} ${p.z | 0}`).join('L') + 'Z', x: c[0].x | 0, y: c[0].z | 0 };
  },

  // ---- scenes -------------------------------------------------------------

  buildShelf() {
    const s = this.shelf = new THREE.Scene();
    s.background = new THREE.Color('#0f6b6b');
    s.environment = ENV;
    const key = new THREE.DirectionalLight(0xfff1d8, 1.25);
    key.position.set(-9, 17, 15);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -20, right: 20, top: 14, bottom: -10, near: 1, far: 60 });
    s.add(key, new THREE.HemisphereLight(0xfff3d6, 0x3a2a22, 0.5));
    const wall = canvasTex(512, 512, g => {
      g.fillStyle = '#0f6b6b';
      g.fillRect(0, 0, 512, 512);
      g.fillStyle = '#137878';
      for (let i = 0; i < 4; i++) g.fillRect(i * 128, 0, 64, 512);
      g.strokeStyle = '#d9a441';
      g.lineWidth = 5;
      for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) { const X = x * 128 + 96, Y = y * 256 + (x % 2) * 128 + 60; g.beginPath(); g.arc(X - 13, Y, 11, 0, 7); g.moveTo(X + 24, Y); g.arc(X + 13, Y, 11, 0, 7); g.moveTo(X, Y + 4); g.lineTo(X, Y + 30); g.stroke(); }
    });
    wall.wrapS = wall.wrapT = THREE.RepeatWrapping;
    wall.repeat.set(5, 2.5);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshStandardMaterial({ map: wall, roughness: 0.9, envMapIntensity: 0.4 }));
    back.position.set(0, 9, -5);
    back.receiveShadow = true;
    s.add(back, solid([[slab(46, 9, 0.9, 0.3, 0, -0.98, 0.4), '#a8683a'], [box(46, 0.5, 0.5, 0, -1.1, 4.7), '#7a4522']], MATTE));
    this.toys = RACERS.map((r, i) => {
      const k = makeKart(r);
      k.home = (i - 3.5) * 3.7;
      k.g.position.set(k.home, 0, 0);
      s.add(k.g);
      const halo = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.4, 40), new THREE.MeshBasicMaterial({ transparent: true }));
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(k.home, 0.02, 1.4);
      s.add(halo);
      return { ...k, halo, z: 0 };
    });
    this.shelfCam = new THREE.PerspectiveCamera(34, 1, 0.5, 200);
  },

  load(track, race) {
    if (this.world) this.world.dispose();
    const c = this.course = race ? race.course : new Course(track);
    this.world = new World(c, race);
    this.dots = [];
    this.sparks = new Sparks(this.world.scene);
    const blobTex = canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.55)'); q.addColorStop(0.6, 'rgba(0,0,0,.32)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
    this.models = race ? race.karts.map(k => {
      const m = makeKart(k.racer);
      m.k = k;
      m.lean = m.yaw = m.pitch = m.squash = 0;
      m.blob = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.g.rotation.order = 'YXZ';
      this.world.scene.add(m.g, m.blob);
      return m;
    }) : [];
  },

  attract() {
    const t = TRACKS[Math.floor(Math.random() * TRACKS.length)], race = new Race(new Course(t), RACERS.map(r => ({ racer: r, human: -1 })), { count: 0.01, laps: 99 });
    this.race = race;
    this.load(t, race);
    this.cam = new THREE.PerspectiveCamera(50, 1, 0.3, 1800);
    this.camT = 0;
  },

  preview() {
    this.race = null;
    this.load(this.picked(), null);
    this.sound.music(this.picked());
    this.cam = new THREE.PerspectiveCamera(58, 1, 0.3, 1800);
    this.fly = 0;
  },

  ghostKey() { const S = this.set, t = this.picked(); return [t.id, S.laps, S.pace, S.mirror ? 'm' : ''].join('-'); },

  // ---- race flow ----------------------------------------------------------

  begin() {
    this.sound.play('pick');
    const m = MODES[this.set.mode].id, humans = this.players.map((p, i) => ({ racer: RACERS[p.racer], human: i }));
    const rest = RACERS.filter((_, i) => !this.players.some(p => p.racer === i)).sort(() => Math.random() - 0.5).slice(0, m === 'trial' ? 0 : Math.min(this.set.rivals, 8 - humans.length));
    this.field = [...rest.map(r => ({ racer: r, human: -1 })), ...humans];
    this.cup = m === 'cup' ? { list: CUPS[this.set.cup].tracks, at: 0, pts: Object.fromEntries(this.field.map(e => [e.racer.id, 0])) } : null;
    this.launch();
  },

  launch() {
    document.body.classList.add('busy');
    setTimeout(() => { this.setup(); document.body.classList.remove('busy'); }, 40);
  },

  setup() {
    const S = this.set, m = MODES[S.mode].id;
    let t = this.cup ? trackById(this.cup.list[this.cup.at]) : TRACKS[S.track];
    if (S.mirror) t = mirrored(t);
    if (this.cup && this.cup.at) this.field.sort((a, b) => this.cup.pts[a.racer.id] - this.cup.pts[b.racer.id]);
    const race = this.race = new Race(new Course(t), this.field, { mode: m === 'cup' ? 'race' : m, level: S.level, pace: S.pace, laps: S.laps || t.laps, gadgets: S.gadgets, on: (e, k, v) => this.event(e, k, v) });
    this.load(t, race);
    this.over = 0;
    this.paused = false;
    this.show('race');
    el('pause').hidden = true;
    const n = this.players.length;
    el('huds').innerHTML = this.players.map(() => `<section class="hud"><div class="pos"><b></b><i></i></div><div class="info"><span class="lap"></span><span class="time"></span></div>
      <div class="slot"></div><div class="wind"><i></i></div><div class="msg"></div><div class="toast"></div></section>`).join('');
    document.body.dataset.players = n;
    this.views = this.players.map((p, i) => {
      const k = race.karts.find(q => q.human === i), hud = el('huds').children[i], q = s => hud.querySelector(s), rect = this.rect(i, n);
      k.help = p.src.startsWith('keys') ? false : true;
      hud.style.cssText = `left:${rect[0] * 100}%;top:${rect[1] * 100}%;width:${rect[2] * 100}%;height:${rect[3] * 100}%;--me:${PLAYER_COLOURS[i]}`;
      return { p, k, i, rect, cam: new THREE.PerspectiveCamera(68, 1, 0.3, 1800), yaw: k.yaw, fov: 68, shake: 0, hud, q: { pos: q('.pos b'), of: q('.pos i'), lap: q('.lap'), time: q('.time'), slot: q('.slot'), wind: q('.wind i'), msg: q('.msg'), toast: q('.toast') } };
    });
    this.trail = [];
    this.ghost = null;
    if (m === 'trial' && n === 1) {
      const g = store.get('ghost-' + this.ghostKey(), null);
      if (g) {
        const r = RACERS.find(q => q.id === g.racer) || RACERS[0], mk = makeKart(r), mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.38, roughness: 0.4 });
        mk.g.traverse(o => { if (o.isMesh && o !== mk.bubble) { o.material = mat; o.castShadow = false; } });
        this.world.scene.add(mk.g);
        this.ghost = { ...g, mk };
      }
    }
    this.drawMap();
    this.sound.music(t);
    this.R.compile(this.world.scene, this.views[0].cam);
    this.toastAll(t.name);
  },

  rect(i, n) {
    if (n === 1) return [0, 0, 1, 1];
    if (n === 2) return [0, i / 2, 1, 0.5];
    return [i % 2 / 2, i > 1 ? 0.5 : 0, 0.5, 0.5];
  },

  view(k) { return this.views.find(v => v.k === k); },
  toast(k, text) { const v = this.view(k); if (v) { v.q.toast.textContent = text; v.toastT = 1.9; v.q.toast.className = 'toast on'; } },
  toastAll(text) { for (const v of this.views) this.toast(v.k, text); },

  event(e, k, v) {
    const vw = k && this.view(k), S = this.sound, m = k && this.models[k.slot], sp = this.sparks;
    const near = k && (vw || this.views.some(q => Math.hypot(q.k.x - k.x, q.k.z - k.z) < 40));
    if (e === 'count') { S.play('count'); for (const q of this.views) { q.q.msg.innerHTML = `<b class="tick">${v}</b>`; } }
    if (e === 'go') { S.play('go'); for (const q of this.views) { q.q.msg.innerHTML = '<b class="tick go">Go!</b>'; setTimeout(() => { if (q.q.msg.textContent === 'Go!') q.q.msg.innerHTML = ''; }, 900); } }
    if (vw) {
      const buzzy = ['hit', 'thud', 'land', 'boost', 'item', 'finish', 'out'];
      if (buzzy.includes(e)) vw.p.buzz++;
      if (['hop', 'wound', 'boost', 'crate', 'item', 'hit', 'pop', 'thud', 'bump', 'land'].includes(e)) S.play(e, v);
      if (e === 'use') S.play(v === 'coil' ? 'boost' : v);
      if (e === 'hit') { vw.shake = 0.6; this.toast(k, { oil: 'Slipped on oil!', cork: 'Corked!', bell: 'Rattled!', hazard: 'Wallop!' }[v]); }
      if (e === 'thud') vw.shake = 0.35;
      if (e === 'trick') this.toast(k, 'Trick! Boost on landing');
      if (e === 'boost' && v === 3) this.toast(k, 'Fully wound!');
      if (e === 'lap') { S.play('lap'); const last = v === this.race.laps; this.toast(k, last ? 'Final lap!' : `Lap ${v}`); if (last && !this.finalBand) { this.finalBand = true; S.music(this.race.course.track, true); } }
      if (e === 'finish') { S.play('win'); this.confetti(k); vw.q.msg.innerHTML = `<b class="fin">${this.race.mode === 'trial' ? clock(k.finish) : v === 1 ? 'Winner!' : ordinal(v)}</b>`; if (this.race.mode === 'trial') this.saveGhost(k); }
    } else if (e === 'use' && v === 'bell') S.play('bell');
    if (e === 'out') { S.play('out'); if (vw) vw.q.msg.innerHTML = `<b class="fin">Knocked out</b>`; else for (const q of this.views) if (!q.k.out) this.toast(q.k, `${k.racer.name} is out`); if (m) { sp.burst(k.x, k.y + 1, k.z, 26, k.racer.a, 9); m.g.visible = m.blob.visible = false; } }
    if (!near) return;
    if (e === 'boost') sp.burst(k.x - Math.sin(k.yaw) * 1.8, k.y + 0.6, k.z - Math.cos(k.yaw) * 1.8, 14, ['#ffffff', '#8ff0ff', '#ffc928', '#ff6ad5'][v], 7);
    if (e === 'hit') sp.burst(k.x, k.y + 1.2, k.z, 22, '#ffe26a', 10);
    if (e === 'crate') sp.burst(v.x, v.y + 1.6, v.z, 16, '#f0c25a', 8);
    if (e === 'pop') sp.burst(k.x, k.y + 1.2, k.z, 20, '#bff3ff', 9);
    if (e === 'land' && m) { m.squash = 1; sp.burst(k.x, k.y + 0.2, k.z, 8, '#efe6d2', 5); }
    if (e === 'thud') sp.burst(k.x, k.y + 0.8, k.z, 10, '#ffffff', 7);
  },

  confetti(k) { for (let i = 0; i < 90; i++) this.sparks.add(k.x + (Math.random() - 0.5) * 16, k.y + 9 + Math.random() * 5, k.z + (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 3, -1, (Math.random() - 0.5) * 3, 3.5, 0.3, FRUIT[i % FRUIT.length], 2.5); },

  saveGhost(k) {
    if (this.players.length > 1) return;
    const key = 'ghost-' + this.ghostKey(), old = store.get(key, null);
    this.record = !old || k.finish < old.time;
    if (this.record) store.set(key, { time: k.finish, racer: k.racer.id, trail: this.trail });
  },

  pause(on) {
    if (this.screen !== 'race' || (this.over && on)) return;
    if (!on) this.players.forEach(p => { if (p.lost) { p.lost = false; p.src = 'keysA'; } });
    this.paused = on;
    this.pauseRow = 0;
    el('pause').hidden = !on;
    if (on) { this.sound.quiet(); this.paintPause(); }
  },

  paintPause() {
    const lost = this.players.findIndex(p => p.lost);
    el('pauseWhy').textContent = lost >= 0 ? `Player ${lost + 1}’s phone dropped out. Wake it up and it will rejoin, or carry on with the keyboard.` : 'Take a breather.';
    el('pauseList').querySelectorAll('button').forEach((b, i) => b.classList.toggle('at', i === this.pauseRow));
  },

  results() {
    const r = this.race, trial = r.mode === 'trial';
    const rows = r.order.map((k, i) => ({ k, i, pts: this.cup ? POINTS[i] : 0 }));
    if (this.cup) for (const q of rows) this.cup.pts[q.k.racer.id] += q.pts;
    const last = this.cup && this.cup.at === this.cup.list.length - 1;
    const head = el('resHead'), win = rows[0].k;
    head.textContent = trial ? (this.record ? 'New best time' : 'Time trial') : win.human >= 0 ? `${this.players.length > 1 ? `Player ${win.human + 1}` : 'You'} won` : `${win.racer.name} takes it`;
    const seat = k => k.human >= 0 ? `<em style="--me:${PLAYER_COLOURS[k.human]}">P${k.human + 1}</em>` : '';
    let html = `<ol>${rows.map(({ k, i, pts }) => `<li class="${k.human >= 0 ? 'you' : ''}"><b>${i + 1}</b><span style="--c:${k.racer.a}">${k.racer.name}${seat(k)}</span><i>${k.out ? 'Knocked out ' + clock(k.finish) : k.done ? clock(k.finish) : 'Still racing'}</i>${this.cup ? `<u>+${pts}</u>` : ''}</li>`).join('')}</ol>`;
    if (trial) html += `<p>${r.karts[0].lapTimes.map((t, i) => `Lap ${i + 1}: ${clock(t)}`).join(', ')}</p>`;
    if (this.cup) {
      const table = this.field.slice().sort((a, b) => this.cup.pts[b.racer.id] - this.cup.pts[a.racer.id]);
      html += `<div class="cup"><h3>${last ? 'Final standings' : `After ${this.cup.at + 1} of ${this.cup.list.length}`}</h3><ol>${table.map((e, i) => `<li class="${e.human >= 0 ? 'you' : ''}"><b>${i + 1}</b><span style="--c:${e.racer.a}">${e.racer.name}${seat(e)}</span><u>${this.cup.pts[e.racer.id]}</u></li>`).join('')}</ol></div>`;
      if (last) { const c = table[0]; head.textContent = c.human >= 0 ? `${this.players.length > 1 ? `Player ${c.human + 1}` : 'You'} won the ${CUPS[this.set.cup].name}!` : `${c.racer.name} wins the ${CUPS[this.set.cup].name}`; }
    }
    el('resBody').innerHTML = html;
    el('nextBtn').textContent = this.cup ? last ? 'Finish' : `Next: ${trackById(this.cup.list[this.cup.at + 1]).name}` : 'Race again';
    this.show('results');
  },

  next() {
    this.sound.play('pick');
    if (this.cup) {
      if (this.cup.at === this.cup.list.length - 1) { this.cup = null; this.show('setup'); return; }
      this.cup.at++;
    }
    this.launch();
  },

  // ---- every frame --------------------------------------------------------

  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const raw = (now - this.last) / 1000;
    this.last = now;
    this.step(clamp(raw, 0, 0.05));
    this.pace(raw);
  },

  // If the laptop can't keep up, draw fewer pixels rather than fewer frames.
  pace(raw) {
    if (raw > 0.2 || document.hidden) return;
    this.slow = (this.slow || 0) * 0.97 + (raw > 0.0215 ? 0.03 : 0);
    if (this.slow > 0.55 && this.sizeAt < this.sizes.length - 1 && this.clock - (this.sizedAt || 0) > 3) { this.sizeAt++; this.sizedAt = this.clock; this.slow = 0; this.resize(); }
  },

  step(dt) {
    this.clock += dt;
    this.syncPads();
    if (this.screen === 'garage') { this.drawShelf(dt); return; }
    const run = this.race && !(this.screen === 'race' && this.paused);
    if (run) {
      for (const v of this.views) if (!v.k.auto) {
        this.read(v.p, v.k.input);
        const pad = this.link.pads.get(v.p.src);
        v.k.help = pad ? pad.help : false;
      }
      const n = Math.max(1, Math.ceil(dt / 0.0168));
      for (let i = 0; i < n; i++) this.race.step(dt / n);
      for (const m of this.models) this.pose(m, dt);
      this.sparks.step(dt);
    }
    if (this.world) this.world.update(this.clock, dt);
    if (this.screen === 'race' || (this.screen === 'results' && this.race)) this.raceFrame(run ? dt : 0);
    else this.roam(dt);
  },

  pose(m, dt) {
    const k = m.k, g = m.g, c = this.course, ease = r => 1 - Math.exp(-dt * r);
    if (k.out) return;
    g.position.set(k.x, k.y, k.z);
    g.rotation.y = k.yaw;
    const T = c.T[k.pr.i], turn = Math.cos(k.yaw - c.H[k.pr.i]);
    let slope = k.grounded ? Math.asin(clamp(T.y, -1, 1)) * turn : clamp(k.vy * 0.022, -0.3, 0.3);
    for (const r of c.ramps) { const s = (k.pr.i + k.pr.along - r.i) * c.ds; if (k.grounded && s > -0.5 && s < r.len && Math.abs(k.pr.lat - r.lat) < r.w) slope += Math.atan(r.h / r.len); }
    m.pitch += (slope - m.pitch) * ease(14);
    g.rotation.x = -m.pitch;
    m.yaw += ((k.drift ? -k.drift * 0.42 : -k.steer * 0.07) - m.yaw) * ease(9);
    m.lean += ((k.drift ? k.drift * 0.13 : k.steer * 0.07) - m.lean) * ease(10);
    m.squash = Math.max(0, m.squash - dt * 4);
    const sq = Math.sin(m.squash * Math.PI) * 0.22, buzz = Math.sin(this.clock * 55 + k.slot) * 0.012;
    m.body.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    m.body.position.y = buzz + (k.trick ? 0.2 : 0);
    m.body.rotation.y = m.yaw + (k.spin > 0 ? k.spin * 11 : 0) + (k.trick ? k.air * 9 : 0);
    m.body.rotation.z = m.lean + (k.stun > 0.1 ? Math.sin(this.clock * 40) * 0.09 : 0);
    m.key.rotation.z += dt * (k.drift ? -5 - this.race.windLevel(k) * 7 : 2 + Math.abs(k.speed) * 0.1 + (k.boost > 0 ? 24 : 0));
    m.head.rotation.y += ((-k.steer * 0.5 - (k.drift ? k.drift * 0.25 : 0)) - m.head.rotation.y) * ease(8);
    for (const w of m.wheels) { w.w.rotation.x += k.speed / w.r * dt; if (w.steer) w.pivot.rotation.y = -k.steer * 0.42; }
    m.bubble.visible = k.bubble > 0 && (k.bubble > 1.5 || Math.sin(this.clock * 20) > 0);
    m.bubble.scale.setScalar(1 + Math.sin(this.clock * 5) * 0.03);
    g.visible = !(k.safe > 0 && k.bubble <= 0 && Math.sin(this.clock * 45) > 0.4);
    const gy = c.ground(k.x, k.z, k.pr), h = clamp(1 - (k.y - gy) / 7, 0.25, 1);
    m.blob.position.set(k.x, gy + 0.07, k.z);
    m.blob.rotation.set(-m.pitch * (k.grounded ? 1 : 0), k.yaw + m.yaw, 0, 'YXZ');
    m.blob.scale.setScalar(h);
    // Sparks and dust
    const near = !this.views.length || this.views.some(v => Math.abs(v.k.x - k.x) + Math.abs(v.k.z - k.z) < 70);
    if (!near || !k.grounded) return;
    const sn = Math.sin(k.yaw + m.yaw), cs = Math.cos(k.yaw + m.yaw), rnd = () => Math.random() - 0.5;
    if (k.drift && Math.random() < dt * 60) {
      const lv = this.race.windLevel(k);
      for (const s of [-1, 1]) this.sparks.add(k.x - sn * 1.2 + cs * s, k.y + 0.15, k.z - cs * 1.2 - sn * s, -sn * 6 + rnd() * 5, 2.5 + Math.random() * 3, -cs * 6 + rnd() * 5, 0.35, lv ? 0.24 : 0.13, ['#e9dfca', '#8ff0ff', '#ffc928', '#ff6ad5'][lv], 14);
    }
    if (k.boost > 0 && Math.random() < dt * 90) this.sparks.add(k.x - sn * 2 + rnd(), k.y + 0.7 + rnd() * 0.5, k.z - cs * 2 + rnd(), -sn * 9, 0.5, -cs * 9, 0.3, 0.2, Math.random() < 0.5 ? '#ffb02e' : '#fff0b0', 0);
    if (k.offroad && k.speed > 12 && Math.random() < dt * 40) this.sparks.add(k.x - sn + rnd() * 2, k.y + 0.3, k.z - cs + rnd() * 2, rnd() * 3, 2 + Math.random() * 2, rnd() * 3, 0.6, 0.4, this.course.track.pal.ground[0], 5);
  },

  raceFrame(dt) {
    const r = this.race, n = this.views.length || 1;
    if (this.screen === 'race' && !this.paused && this.views.length === 1 && r.phase === 'race' && r.mode === 'trial') {
      const k = this.views[0].k, f = v => Math.round(v * 100) / 100;
      if (!k.done && k.time >= this.trail.length * 0.1) this.trail.push([f(k.x), f(k.y), f(k.z), f(k.yaw)]);
      if (this.ghost) {
        const q = k.time * 10, i = Math.floor(q), a = this.ghost.trail[i], b = this.ghost.trail[i + 1], g = this.ghost.mk.g;
        g.visible = !!b;
        if (b) { const u = q - i; g.position.set(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)); g.rotation.y = a[3] + wrapPi(b[3] - a[3]) * u; }
      }
    }
    if (this.views.length) for (const v of this.views) this.follow(v, dt);
    else { this.roam(dt || 0.016); return; }
    const watch = this.views.filter(v => !v.k.done && !v.k.out);
    if (this.screen === 'race' && !watch.length && r.phase === 'race') { this.over += dt; if (this.over > 3.4) { this.finalBand = false; this.results(); return; } }
    if (n === 3) this.paint(this.views[0].cam, [0.5, 0.5, 0.5, 0.5], null);
    for (const v of this.views) { this.paint(v.cam, v.rect, v.look); if (this.screen === 'race') this.hud(v, dt); this.sound.motor(v.i, this.paused || v.k.out ? null : v.k, 1 / Math.sqrt(n)); }
    this.miniMap();
  },

  follow(v, dt) {
    let k = v.k;
    if (k.out) { k = this.race.order[0]; }
    const m = this.models[k.slot], ease = r => 1 - Math.exp(-dt * r);
    v.yaw += wrapPi(k.yaw - (k.drift ? k.drift * 0.14 : 0) - v.yaw) * ease(k.spin > 0 ? 1.5 : 7);
    if (v.k.done) v.orbit = (v.orbit || 0) + dt * 0.55;
    const a = v.yaw + (v.orbit || 0), wide = v.rect[2] / v.rect[3] > 1.4 ? 1 : 0, far = 8.4 + (k.boost > 0 ? 0.9 : 0), up = 4.1 - wide * 0.5;
    v.y = v.y === undefined ? k.y : v.y + (k.y - v.y) * ease(k.grounded ? 12 : 6);
    let cx = k.x - Math.sin(a) * far, cz = k.z - Math.cos(a) * far, cy = v.y + up + Math.sin(m.pitch) * -2;
    cy = Math.max(cy, this.course.terrain(cx, cz) + 1.4);
    v.shake = Math.max(0, v.shake - dt);
    if (v.shake > 0) { cx += (Math.random() - 0.5) * v.shake; cy += (Math.random() - 0.5) * v.shake; }
    v.cam.position.set(cx, cy, cz);
    v.cam.lookAt(k.x + Math.sin(a) * 7, v.y + 1.5, k.z + Math.cos(a) * 7);
    v.fov += ((k.boost > 0 ? 80 : 66) - wide * 8 - v.fov) * ease(5);
    v.cam.fov = v.fov;
    v.look = k;
  },

  paint(cam, rect, k) {
    const [x, y, w, h] = rect, X = Math.round(x * this.w), Y = Math.round((1 - y - h) * this.h), W = Math.round(w * this.w), H = Math.round(h * this.h), R = this.R;
    R.setViewport(X, Y, W, H);
    R.setScissor(X, Y, W, H);
    if (k === null) { R.setClearColor('#0d3f42'); R.clear(); return; }
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    const s = this.world;
    s.sky.position.copy(cam.position);
    if (k) s.lightAt(k.x + Math.sin(k.yaw) * 22, k.y, k.z + Math.cos(k.yaw) * 22);
    // Karts right in front of this camera would block the view: leave them out of it.
    const hide = this.models.filter(m => m.k !== k && m.g.visible && Math.hypot(m.k.x - cam.position.x, m.k.z - cam.position.z) < 4.4);
    hide.forEach(m => { m.g.visible = false; });
    R.render(s.scene, cam);
    hide.forEach(m => { m.g.visible = true; });
  },

  // Title and track-preview cameras.
  roam(dt) {
    const c = this.course, cam = this.cam || (this.cam = new THREE.PerspectiveCamera(50, 1, 0.3, 1800));
    let look;
    if (this.race && this.models.length) {
      this.camT = (this.camT || 0) - dt;
      if (this.camT <= 0 || !this.star) { this.camT = 7; this.star = this.race.order[1 + Math.floor(Math.random() * 3)] || this.race.order[0]; this.shot = Math.floor(Math.random() * 3); this.angle = Math.random() * 6; }
      const k = this.star, a = this.shot === 0 ? k.yaw + Math.PI + 0.55 : this.shot === 1 ? k.yaw + 0.5 : (this.angle += dt * 0.35), d = this.shot === 1 ? 10 : 12;
      this.aim = this.aim === undefined ? a : this.aim + wrapPi(a - this.aim) * (this.camT > 6.9 ? 1 : 1 - Math.exp(-dt * 3));
      const x = k.x - Math.sin(this.aim) * d, z = k.z - Math.cos(this.aim) * d;
      cam.position.set(x, Math.max(k.y + 3, c.terrain(x, z) + 1.5), z);
      cam.lookAt(k.x, k.y + 1.2, k.z);
      look = k;
    } else {
      this.fly = (this.fly || 0) + dt * 11 / c.ds;
      const a = c.at(this.fly, 0), b = c.at(this.fly + 26, 0), i = Math.floor(this.fly) % c.N;
      this.flyH = this.flyH === undefined || this.fly < 1 ? a.h : this.flyH + wrapPi(a.h - this.flyH) * (1 - Math.exp(-dt * 1.6));
      cam.position.set(a.x - Math.sin(this.flyH) * 6, a.y + 13, a.z - Math.cos(this.flyH) * 6);
      cam.lookAt(b.x, b.y - 1, b.z);
      look = { x: a.x, y: a.y, z: a.z, yaw: c.H[i] };
    }
    this.paint(cam, [0, 0, 1, 1], look);
  },

  drawShelf(dt) {
    const picked = this.players.map(p => p.racer), R = this.R, t = this.clock;
    this.toys.forEach((k, i) => {
      const p = picked.indexOf(i), ready = p >= 0 && this.players[p].ready;
      k.z += ((p >= 0 ? 2.3 : -0.4) - k.z) * (1 - Math.exp(-dt * 9));
      k.g.position.z = k.z;
      k.g.position.y = p >= 0 ? Math.abs(Math.sin(t * 5 + i)) * (ready ? 0.55 : 0.1) : 0;
      const want = p >= 0 ? (ready ? 0.35 : t * 1.3) : 0.45;
      k.g.rotation.y = p >= 0 && !ready ? want % 6.283 : k.g.rotation.y + wrapPi(want - k.g.rotation.y) * (1 - Math.exp(-dt * 7));
      k.key.rotation.z += dt * (p >= 0 ? 9 : 0.6);
      k.halo.visible = p >= 0;
      if (p >= 0) { k.halo.material.color.set(PLAYER_COLOURS[p]).convertSRGBToLinear(); k.halo.position.z = k.z; }
    });
    const a = this.w / this.h, cam = this.shelfCam;
    cam.aspect = a;
    cam.position.set(0, 9, Math.max(24, 60 / a));
    cam.lookAt(0, -1.6, 0);
    cam.updateProjectionMatrix();
    R.setViewport(0, 0, this.w, this.h);
    R.setScissor(0, 0, this.w, this.h);
    R.render(this.shelf, cam);
  },

  // ---- heads-up display ---------------------------------------------------

  put(node, key, v) { if (node['_' + key] !== v) { node['_' + key] = v; if (key === 'text') node.textContent = v; else if (key === 'html') node.innerHTML = v; else node.className = v; } },

  hud(v, dt) {
    const { k, q } = v, r = this.race, alive = r.karts.filter(o => !o.out).length;
    if (r.mode !== 'trial') { this.put(q.pos, 'text', String(k.place)); this.put(q.of, 'text', ordinal(k.place).slice(String(k.place).length)); }
    this.put(q.lap, 'text', r.mode === 'knockout' ? `${alive} left` : `Lap ${clamp(k.lap + 1, 1, r.laps)} of ${r.laps}`);
    this.put(q.time, 'text', r.mode === 'knockout' ? (alive > 1 ? `Next out in ${Math.ceil(r.knock)}` : '') : clock(k.done ? k.finish : k.time));
    this.put(q.time, 'class', r.mode === 'knockout' && r.knock < 5 && k.place === alive && alive > 1 ? 'time hot' : 'time');
    const names = Object.keys(GADGETS), show = k.roll > 0 ? names[Math.floor(this.clock * 14) % names.length] : k.item;
    this.put(q.slot, 'html', show ? icon(show) + (k.roll > 0 ? '' : `<span>${GADGETS[show].name}</span>`) : '');
    this.put(q.slot, 'class', 'slot' + (r.gadgets ? '' : ' none') + (k.roll > 0 ? ' roll' : k.item ? ' full' : ''));
    const lv = r.windLevel(k);
    q.wind.style.width = (k.drift ? clamp(k.wind / WIND[2], 0, 1) * 100 : 0) + '%';
    this.put(q.wind, 'class', 'l' + lv);
    q.wind.parentNode.style.opacity = k.drift ? 1 : 0;
    if (k.wrong > 0.8) this.put(q.msg, 'html', '<b class="warn">Wrong way</b>');
    else if (q.msg._html === '<b class="warn">Wrong way</b>') { q.msg._html = ''; q.msg.innerHTML = ''; }
    if (v.toastT > 0) { v.toastT -= dt; if (v.toastT <= 0) q.toast.className = 'toast'; }
  },

  drawMap() {
    const c = this.course, m = el('map'), s = m.width, b = c.box, k = (s - 44) / Math.max(b.x1 - b.x0, b.z1 - b.z0);
    this.mapAt = (x, z) => [s / 2 + (x - (b.x0 + b.x1) / 2) * k, s / 2 + (z - (b.z0 + b.z1) / 2) * k];
    const base = this.mapBase = document.createElement('canvas');
    base.width = base.height = s;
    const g = base.getContext('2d'), path = () => { g.beginPath(); c.P.forEach((p, i) => { const [x, y] = this.mapAt(p.x, p.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.stroke(); };
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(20,26,40,.75)';
    g.lineWidth = 19;
    path();
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 9;
    path();
    const [x, y] = this.mapAt(c.P[0].x, c.P[0].z);
    g.fillStyle = '#e23d28';
    g.fillRect(x - 7, y - 7, 14, 14);
  },

  miniMap() {
    const m = el('map'), g = m.getContext('2d');
    g.clearRect(0, 0, m.width, m.height);
    g.drawImage(this.mapBase, 0, 0);
    for (const k of this.race.order.slice().reverse().sort((a, b) => a.human - b.human)) {
      if (k.out) continue;
      const [x, y] = this.mapAt(k.x, k.z), you = k.human >= 0;
      g.beginPath();
      g.arc(x, y, you ? 11 : 7.5, 0, 7);
      g.fillStyle = you ? PLAYER_COLOURS[k.human] : k.racer.a;
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = you ? '#ffffff' : '#1d2433';
      g.stroke();
    }
  }
};

// Sparks, dust and confetti: one pool of little lumps.
class Sparks {
  constructor(scene) {
    const n = this.n = 420;
    this.m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial(), n);
    this.m.frustumCulled = false;
    this.p = Array.from({ length: n }, () => ({ life: 0 }));
    this.at = 0;
    this.mat = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) { this.m.setColorAt(i, c); this.m.setMatrixAt(i, this.mat.makeScale(0, 0, 0)); }
    scene.add(this.m);
  }
  add(x, y, z, vx, vy, vz, life, size, col, g) {
    const i = this.at = (this.at + 1) % this.n;
    Object.assign(this.p[i], { x, y, z, vx, vy, vz, life, max: life, size, g });
    this.m.setColorAt(i, lin(col));
    this.m.instanceColor.needsUpdate = true;
  }
  burst(x, y, z, n, col, v) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, u = Math.random(); this.add(x, y, z, Math.cos(a) * v * u, v * (0.4 + Math.random() * 0.7), Math.sin(a) * v * u, 0.5 + Math.random() * 0.3, 0.16 + Math.random() * 0.16, col, 20); }
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      if (p.life <= 0 && !p.on) continue;
      p.life -= dt;
      p.on = p.life > 0;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.on ? p.size * Math.sqrt(p.life / p.max) : 0;
      this.m.setMatrixAt(i, this.mat.makeScale(s, s, s).setPosition(p.x, p.y, p.z));
    }
    this.m.instanceMatrix.needsUpdate = true;
  }
}

// ---- which device is this? -------------------------------------------------

{
  let saved = null;
  try { saved = sessionStorage.getItem('windup-role'); } catch (e) { /* fine */ }
  const tag = location.hash.slice(1), small = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 620;
  const pad = tag === 'controller' || (tag !== 'screen' && saved !== 'host' && small);
  if (pad) Pad.start();
  else {
    Game.start();
    const url = window.LOCAL ? window.LOCAL.pad : PAD_URL;
    if (url && window.qrcode) {
      const q = qrcode(0, 'M');
      q.addData(url);
      q.make();
      el('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
      el('padUrl').textContent = url.replace(/^https:\/\//, '');
    } else el('qr').hidden = true;
  }
}
