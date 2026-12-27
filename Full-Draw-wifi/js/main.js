// The laptop side: title, players, games, set-up, pause and results, and how hands, phones, keys and the mouse move through them.
import { E, v, clamp } from './core.js';
import { loadHumans, hasBody, CAST } from './human.js';
import { Input } from './input.js';
import { Snd } from './audio.js';
import { UI, esc } from './ui.js';
import { MODES, PARTY, MIX, PACE, PACED } from './catalog.js';
import { Link } from './link.js';
import { AimIn } from './aimin.js';
import { Recorder, saveRecording } from './rec.js';
import { Stage } from './stage.js';
import { TEAM } from './shoot.js';

const el = id => document.getElementById(id);
const put = (id, t) => { const n = el(id); if (n.textContent !== t) n.textContent = t; };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('fulldraw.' + k)) ?? d; } catch (e) { return d; } },
  set(k, x) { try { localStorage.setItem('fulldraw.' + k, JSON.stringify(x)); } catch (e) { /* fine */ } }
};

const KITS = [['Red', '#d2352a', '#ffffff'], ['Blue', '#2277bd', '#ffd21f'], ['Gold', '#f0b81f', '#17181b'], ['Green', '#2f8f4e', '#f4f3ee'], ['Plum', '#8b4fae', '#ffd21f'], ['Orange', '#ef7a22', '#ffffff'], ['White', '#f1efe6', '#d2352a'], ['Black', '#24262d', '#ffd21f']];
const ALL = Object.keys(CAST);
const PICTURES = 'assets/thumbs/';
const modePic = id => `${PICTURES}m_${id}.jpg`, facePic = who => `${PICTURES}w_${who}.jpg`;
const dark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 < 120; };

const input = new Input();
input.rec = new Recorder();
const link = new Link('host');

const App = {
  screen: 'title', party: false, game: null, paused: false, aiming: null,
  who: store.get('who', 'arjun'), kit: store.get('kit', 1), bow: store.get('bow', 'L'), bows: store.get('bows', {}),
  opts: store.get('opts', {}), best: store.get('best', {}),
  set: { button: 'tap', draw: 'arms', sense: 1, view: 'eye', clock: 'normal', ...store.get('set', {}) },
  crew: store.get('crew', null), n: store.get('n', 2), ready: [], pair: 0,
  zeros: {}, shots: [], seats: [], row: 0, at: '', sel: {}, link, input,

  // ---- who is who ----------------------------------------------------------
  cam() { return input.mode === 'camera'; },
  options(g = this.g) { const o = this.opts[g.id] ||= {}; for (const p of g.opts || []) if (!p.v.some(x => x[0] === o[p.k])) o[p.k] = p.d; return o; },
  crewList() {
    const c = this.crew ||= ALL.map((w, i) => ({ who: ALL[(ALL.indexOf(this.who) + i) % ALL.length] }));
    while (c.length < 8) c.push({ who: ALL.find(w => !c.some(q => q.who === w)) || ALL[c.length % ALL.length] });
    return c.slice(0, this.n);
  },
  person(i) { const who = this.crewList()[i].who; return { i, name: CAST[who].name, who, kit: KITS[i % 8], color: TEAM[i % 8], bow: this.bows[i] || 'L', seat: i }; },
  // the two who shoot in a game for two, when more are here
  pairs() { const L = []; for (let a = 0; a < this.n; a++) for (let b = a + 1; b < this.n; b++) L.push([a, b]); return L; },
  people() { const two = this.g.max === 2 && this.n > 2; return (two ? this.pairs()[this.pair % this.pairs().length] : this.crewList().map((c, i) => i)).map((s, i) => ({ ...this.person(s), i, seat: s })); },
  bowOf(p) { return this.party ? this.bows[p.seat ?? p.i ?? 0] || p.bow || 'L' : this.bow; },
  setAim(p, side, zero) {
    const i = p.i ?? 0;
    this.zeros[i] = zero;
    if (this.party) { this.bows[p.seat ?? i] = side; store.set('bows', this.bows); } else { this.bow = side; store.set('bow', side); }
  },
  buzz(seat, what) { const L = link.list, i = this.game && this.last?.[1].solo !== undefined ? this.last[1].solo : seat, s = this.X ? this.X.P[i]?.seat ?? i : i; link.buzz(L.find(q => q.seat === s) || (L.length === 1 ? L[0] : null), what); },

  // ---- moving between screens ----------------------------------------------
  show(screen) {
    this.screen = screen;
    document.body.dataset.screen = screen;
    el('pause').hidden = true;
    this.paused = false;
    this.handWait = performance.now() + 900;
    this.at = this.sel[screen] || '';
    this.said = '';
    this['paint_' + screen]?.();
    this.mark();
  },
  // Something that takes a moment: say so first, then do it.
  async busy(f, text = 'Stringing the bows…') {
    el('busy').firstChild.textContent = text;
    document.body.classList.add('busy');
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    try { await f(); } finally { document.body.classList.remove('busy'); this.handWait = performance.now() + 700; }
  },
  scene(kind, who = null) {
    if (this.game) { this.game.dispose(); this.game = null; UI.hud(false); Stage.on = false; }
    if (kind === 'crew') Stage.crew(input, this.crewList().map((c, i) => ({ who: c.who, kit: KITS[i], left: this.bows[i] === 'R' })));
    else {
      const p = who || (this.party && kind !== 'title' ? this.person(0) : { who: this.who, kit: KITS[this.kit], bow: this.bow });
      Stage.solo(kind, input, hasBody(p.who) ? p.who : ALL.find(hasBody), p.kit, p.bow === 'R');
    }
  },

  paint_title() {
    this.X = null;
    this.scene('title');
    this.camNote();
  },
  camNote() {
    const on = this.cam(), t = this.camSay || (on ? 'Stand about 2 metres back. Raise a hand to point, and hold it on a button to press. The video stays on this device.' : 'Stand about 2 metres back, facing the screen. No camera? The mouse works too.');
    put('titleNote', t);
    put('camBtn', this.starting ? 'Starting camera…' : on ? 'Turn camera off' : 'Turn on camera');
    if (this.screen === 'setup') this.paint_setup();
    if (this.screen === 'games') this.paintGamesNote();
    UI.far(on || link.count > 0);
  },
  phonesNote() {
    const n = link.count, box = el('phones');
    const off = !link.way && link.why === 'offline';
    put('phones', n ? n === 1 ? 'One phone is connected' : `${n} phones are connected` : link.why === 'other' ? 'The game is open in another tab. Reload this one to use phones here.' : off ? 'Phones need the Wi-Fi version. In its folder, run: node server.js' : link.way ? `Waiting for a phone…${link.way === 'room' ? ` Laptop code ${link.code}` : ''}` : 'Connecting…');
    el('title').querySelector('.join').classList.toggle('none', off || !window.PAD.qr);
    box.classList.toggle('yes', n > 0);
    UI.far(this.cam() || n > 0);
  },

  paint_archers() {
    this.X = null;
    this.ready.length = this.n = clamp(Math.max(this.n, 2), 2, 8);
    this.scene('crew');
    const turn = this.nextUp();
    el('seats').style.setProperty('--n', this.n);
    el('seats').innerHTML = this.crewList().map((c, i) => {
      const own = link.list.some(p => p.seat === i) && link.count > 1, r = this.ready[i];
      return `<li style="--me:${TEAM[i]};--on:${dark(TEAM[i]) ? '#fff' : '#14161b'}" class="${r ? 'ready' : ''}${i === turn ? ' turn' : ''}">${i === this.n - 1 && this.n > 2 ? '<button class="out" data-do="drop">Leave</button>' : ''}<small>Player ${i + 1}${own ? ', own phone' : ''}${r ? ', ready' : ''}</small><b>${esc(CAST[c.who].name)}</b><div><button data-do="who" data-arg="${i},-1" aria-label="Previous archer">◀</button><button data-do="who" data-arg="${i},1" aria-label="Next archer">▶</button></div></li>`;
    }).join('');
    el('addBtn').hidden = this.n >= 8;
  },
  // Who is choosing now: the first player who has not said they are ready.
  nextUp() { for (let i = 0; i < this.n; i++) if (!this.ready[i]) return i; return this.n - 1; },
  seatFor(pad) { return pad && link.count > 1 && pad.seat < this.n ? pad.seat : this.nextUp(); },
  swapWho(i, d) {
    const L = this.crewList(), used = L.map(c => c.who);
    let k = ALL.indexOf(L[i].who);
    do k = (k + d + ALL.length) % ALL.length; while (used.includes(ALL[k]) && used.length < ALL.length);
    this.crew[i].who = ALL[k];
    store.set('crew', this.crew);
    this.ready[i] = false;
  },

  list() { return this.party ? PARTY : MODES; },
  paint_games() {
    this.X = null;
    if (!this.game && Stage.on && !Stage.line) Stage.view('games'); else this.scene('games');
    put('gamesHead', this.party ? `Party for ${this.n}` : 'Pick a game');
    const L = this.list();
    el('tiles').innerHTML = L.map(g => `<button class="tile" data-do="game" data-arg="${g.id}"><img src="${modePic(g.id)}" alt="">${this.best[g.id] ? `<em class="best">Best ${esc(this.best[g.id])}</em>` : this.party && g.max === 2 ? '<em>Two at a time</em>' : ''}<b>${esc(g.n)}</b></button>`).join('');
    if (!L.some(g => this.at === 'game|' + g.id)) this.at = 'game|' + L[0].id;
    this.paintGamesNote();
  },
  paintGamesNote() { const g = this.list().find(q => this.at === 'game|' + q.id); put('gamesNote', this.camSay || (g ? g.d : '')); },

  // ---- set-up: one list of rows, each changed with left and right -----------
  rows() {
    const g = this.g, o = this.options(), S = this.set, L = [], cam = this.cam(), phone = link.count > 0;
    const cycle = (n, list, now, set) => { const k = Math.max(0, list.findIndex(x => x[0] === now)); L.push({ n, v: list[k][1], go: d => set(list[(k + d + list.length) % list.length][0]) }); };
    const keep = (k, n, list) => cycle(n, list, S[k], x => { S[k] = x; store.set('set', S); });
    for (const p of g.opts || []) cycle(p.n, p.v, o[p.k], x => { o[p.k] = x; store.set('opts', this.opts); });
    if (PACED.includes(g.kind === 'turns' ? o.mode : g.id)) {
      const s = PACE[o.level] || PACE.medium;
      keep('clock', 'Time per arrow', [['normal', `${s} seconds`], ['relaxed', `${Math.round(s * 1.5)} seconds`], ['off', 'No limit']]);
    }
    if (this.party) {
      if (g.max === 2 && this.n > 2) { const P = this.pairs(), q = P[this.pair %= P.length]; L.push({ n: 'Shooting', v: q.map(i => this.person(i).name).join(' and '), go: d => { this.pair = (this.pair + d + P.length) % P.length; } }); }
    } else {
      cycle('Archer', ALL.map(w => [w, CAST[w].name]), this.who, x => { this.who = x; store.set('who', x); this.scene('setup'); });
      cycle('Shirt', KITS.map((k, i) => [i, k[0]]), this.kit, x => { this.kit = x; store.set('kit', x); this.scene('setup'); });
    }
    L.push({ n: 'Aim with', v: this.starting ? 'Starting camera…' : cam ? 'Camera' : 'Mouse', go: () => this.camera() });
    if (!cam && !this.party) cycle('Bow hand', [['L', 'Left'], ['R', 'Right']], this.bow, x => { this.bow = x; store.set('bow', x); this.zeros = {}; this.scene('setup'); });
    if (phone || link.way) keep('button', 'Phone button', [['tap', 'Press to release'], ['hold', 'Hold, then let go']]);
    if (cam || phone) keep('draw', 'Drawing', [['arms', 'With my arms'], ['auto', 'By itself']]);
    if (cam) keep('sense', 'Aim speed', [[.75, 'Slow'], [1, 'Normal'], [1.35, 'Quick']]);
    keep('view', 'View', [['eye', 'Archer’s eye'], ['back', 'Behind']]);
    return L;
  },
  paint_setup() {
    const g = this.g, cam = this.cam(), phone = link.count > 0, L = this.rows();
    this.scene('setup');
    this.row = clamp(this.row, 0, L.length - 1);
    put('setupHead', this.party ? `${this.people().length} archers` : 'Set up');
    el('rows').style.setProperty('--k', L.length);
    el('rows').innerHTML = L.map((r, i) => `<div class="row${i === this.row ? ' on' : ''}"><span>${r.n}</span><button data-do="row" data-arg="${i},-1" aria-label="${r.n}: previous">◀</button><b>${esc(r.v)}</b><button data-do="row" data-arg="${i},1" aria-label="${r.n}: next">▶</button></div>`).join('');
    const box = el('rows'), on = box.children[this.row];
    if (box.scrollHeight > box.clientHeight + 2) box.scrollTop = on.offsetTop - box.offsetTop - box.clientHeight / 2 + on.offsetHeight / 2;
    put('setupNote', this.camSay || (cam ? 'Both hands up to play. Arms crossed to go back.' : phone ? '' : 'Mouse: move to aim, hold the button to draw, let go to shoot.'));
    if (el('pickPic').dataset.id !== g.id) { el('pickPic').dataset.id = g.id; el('pickPic').src = modePic(g.id); }
    put('pickName', g.n); put('pickTip', g.d);
    const i = cam ? 1 : 2, hold = this.set.button === 'hold';
    const how = (g.how || MODES[0].how.slice(0, 3)).map(h => {
      if (h[0] === 'Release') return ['Release', phone ? hold ? 'Hold the phone button to draw, let go to shoot' : 'Press the button on your phone' : cam ? 'Let your string hand spring back past your ear' : h[2]];
      if (h[0] === 'Draw' && this.set.draw === 'auto' && (cam || phone)) return ['Draw', 'The bow draws itself'];
      if (h[0] === 'Draw' && !cam && phone) return ['Draw', 'The bow draws itself'];
      return [h[0], h[i]];
    });
    el('pickHow').innerHTML = how.map(h => `<li><b>${esc(h[0])}</b><span>${esc(h[1])}</span></li>`).join('');
  },

  // ---- the camera ------------------------------------------------------------
  async camera(on = !this.cam()) {
    if (this.starting) return;
    this.camSay = '';
    if (!on) { input.stopCamera(); this.camNote(); return; }
    if (!navigator.mediaDevices?.getUserMedia) { this.camSay = 'This view has no camera access. Open the page in Chrome or Safari on a computer, or use the mouse.'; this.camNote(); return; }
    this.starting = true; this.camNote();
    try { await input.startCamera(t => { this.camSay = t + '…'; this.camNote(); }); this.camSay = ''; }
    catch (e) {
      input.stopCamera();
      this.camSay = { NotAllowedError: 'The camera was not allowed. If you just said yes, press the button again.', NotFoundError: 'No camera was found. Plug one in, or use the mouse.', NotReadableError: 'Another app is using the camera. Close it, then try again.' }[e.name] || 'Body tracking could not start: ' + (e.message || e);
    }
    this.starting = false; this.camNote();
  },

  // ---- starting a game --------------------------------------------------------
  aimIn(L, go, back) {
    el('screen').innerHTML = '';
    this.aiming = new AimIn(this, L, () => { this.aiming = null; go(); }, () => { this.aiming = null; back(); });
  },
  begin() {
    Snd.start();
    const g = this.g, o = { ...this.options(), ...g.x };
    this.shots = []; this.last = null;
    if (this.party) { this.partyGo(o); return; }
    const go = () => this.play(g, o);
    if (this.cam()) { this.show('aim'); this.aimIn([{ i: 0, name: '' }], go, () => this.show('setup')); } else go();
  },
  async play(g, o) {
    this.playing = g; this.last = [g, o];
    if (this.cam()) {
      input.rec = new Recorder();
      input.rec.about = { id: g.id, ...o, crew: o.crew?.length, set: { ...this.set }, zero: this.zeros[0], bow: this.bow, phones: link.count };
      if (input.mate) input.mate.rec = input.rec;
    }
    this.show('play');
    let G = null;
    await this.busy(async () => {
      try {
        await bodies.catch(() => loadHumans('assets/', ALL));
        const C = (await CODE[g.f]())[g.c];
        this.game?.dispose(); this.game = null; Stage.on = false;
        input.read = null;
        if (!o.together) input.pair(false);
        E.newScene(); input.clear(); UI.hud(true); voice(); input.instant = false;
        G = new C(ctx, { ...o }); G.g = g;
        await G.init();
        if (o.solo !== undefined && this.zeros[o.solo]) G.P[0].c.r.zero = { ...this.zeros[o.solo] };
        this.game = G;
        Snd.start();
        E.r.compile(E.s, E.cam.c);
        G.step(1 / 60);
        E.cam.p.copy(E.cam.tp); E.cam.l.copy(E.cam.tl);
      } catch (e) {
        console.error(e);
        this.game = null; G = null;
        this.card({ top: 'That did not load', head: 'Sorry', tip: e.message, go: 'Back to the games', next: () => this.show('games') });
      }
    }, g.n);
    if (!G) return;
    say(g.n);
    if (!o.quick) UI.call(g.n, '', '', 1.2);
    if (o.crew?.length > 1 && !o.together) this.turnTo(G.me1);
  },

  // Somebody else steps up. Nothing counts until they have pointed at the middle, so no arrow is lost while people swap places.
  turnTo(p) {
    const G = this.game;
    if (!G || !this.cam() || G.two) return;
    G.arm(false);
    this.wait = true;
    setTimeout(() => {
      if (this.game !== G || G.over) { this.wait = false; return; }
      this.aimIn([p], () => {
        this.wait = false;
        p.c.bow = p.bow; p.c.r.zero = { ...this.zeros[p.i] };
        p.A.setLeft(p.bow === 'R');
        G.arm(true);
      }, () => { this.wait = false; this.act('menu'); });
    }, 700);
  },

  pause(on, why = '') {
    if (this.screen !== 'play' || !this.game || this.game.over && on || this.wait || this.aiming || document.body.classList.contains('busy')) return;
    this.paused = this.game.paused = on;
    this.handWait = performance.now() + 900;
    this.at = 'resume|';
    el('pause').hidden = !on;
    put('pauseWhy', why);
    const b = n => el('pauseList').querySelector(`[data-do=${n}]`);
    b('restart').hidden = !!this.X; b('aim').hidden = !this.cam(); b('keep').hidden = !this.canSave(); b('keep').textContent = 'Save recording';
    this.mark();
  },
  // Point at the middle again, without leaving the game.
  resetAim() {
    const G = this.game, L = G.two ? G.P : [G.me1], solo = this.last[1].solo;
    el('pause').hidden = true;
    this.aimIn(L.map(q => { q.i ??= 0; return solo === undefined ? q : Object.assign(q, { i: solo }); }), () => {
      L.forEach(q => { q.c.bow = q.bow; q.c.r.zero = { ...this.zeros[q.i] }; q.A.setLeft(q.bow === 'R'); if (solo !== undefined) q.i = 0; });
      this.pause(false);
    }, () => { if (solo !== undefined) L[0].i = 0; this.pause(true); });
  },

  // ---- results -----------------------------------------------------------------
  canSave() { return this.cam() && input.rec?.f.length > 60; },
  finish(r) {
    if (this.X) { this.partyDone(r); return; }
    const g = this.playing;
    if (r.points !== undefined) { const b = this.best[g.id] || 0; if (r.points > b) { this.best[g.id] = r.points; store.set('best', this.best); if (b) r.record = true; } }
    if (r.win) Snd.fanfare();
    say(r.record ? 'A new best!' : r.title);
    this.results({ head: r.title, sub: (r.score || '') + (r.record ? ', a new best' : ''), body: r.stats?.length ? `<div class="stats">${r.stats.map(s => `<div><b>${esc(s[1])}</b><span>${esc(s[0])}</span></div>`).join('')}</div>` : '', next: 'Play again', go: () => this.replay() });
  },
  results(q) {
    UI.hud(false);
    this.after = q.go; this.closing = q.last !== false;
    this.show('results');
    put('resHead', q.head); put('resSub', q.sub || ''); el('resBody').innerHTML = q.body || '';
    put('nextBtn', q.next); put('resMenu', q.last === false ? 'Leave' : 'Games');
    el('keepBtn').hidden = !(this.closing && this.canSave()); put('keepBtn', 'Save recording');
    // the best moments, for this screen only
    el('shots').replaceChildren(...(this.closing ? this.shots.slice(-3).map(p => p.c) : []));
    if (this.closing) this.shots = [];
    this.at = 'next|'; this.mark();
  },
  replay() { const [g, o] = this.last; if (this.X) this.partyGo(this.X.o); else this.play(g, o); },

  // A single message with one button.
  card(q) {
    this.after = q.next; this.leave = q.leave;
    this.show('card');
    put('cardTop', q.top || ''); put('cardHead', q.head); put('cardTip', q.tip || ''); put('cardGo', q.go);
    el('cardPic').hidden = !q.pic; if (q.pic) el('cardPic').src = q.pic;
    el('card').querySelector('[data-do=menu]').hidden = !q.leave;
    this.at = 'next|'; this.mark();
  },

  // ---- party ---------------------------------------------------------------------
  partyGo(o) {
    const g = this.g, P = this.people(), both = g.kind === 'both';
    this.zeros = {}; this.shots = [];
    this.X = { g, o, P, tot: P.map(() => 0), r: 0, k: 0, now: [] };
    if (both || g.kind === 'group') {
      const go = () => this.play(g, { ...o, crew: P, ...(both ? { together: 1 } : {}) });
      if (both && this.cam()) { if (this.game) this.scene('setup'); this.show('aim'); this.aimIn(P, go, () => this.act('menu')); } else go();
      return;
    }
    const mix = [...MIX].sort(() => Math.random() - .5);
    this.X.list = g.kind === 'turns' ? [o.mode] : Array.from({ length: +o.rounds }, (_, i) => mix[i % mix.length]);
    this.round();
  },
  round() {
    const X = this.X, m = MODES.find(q => q.id === X.list[X.r]);
    X.k = 0; X.now = [];
    this.scene('card');
    say(m.n);
    this.card({ top: X.list.length > 1 ? `Round ${X.r + 1} of ${X.list.length}` : 'Everyone has a go', head: m.n, tip: m.d, pic: modePic(m.id), go: 'Start', leave: true, next: () => {
      X.order = X.P.map(p => p.i);
      if (X.r) X.order.sort((a, b) => X.tot[a] - X.tot[b]);     // last place goes first
      this.stepUp();
    } });
  },
  stepUp() {
    const X = this.X, p = X.P[X.order[X.k]], m = MODES.find(q => q.id === X.list[X.r]);
    const go = () => this.play(m, { ...m.x, level: X.o.level, dist: '18', quick: X.g.kind === 'mix' ? 1 : 0, length: 'quick', crew: [p], solo: p.i });
    say(p.name);
    UI.hud(false);
    if (this.cam()) { this.show('aim'); this.aimIn([p], go, () => this.act('menu')); }
    else { this.scene('card', p); this.card({ top: m.n, head: `${p.name}’s turn`, go: 'Ready', leave: true, next: go }); }
  },
  partyDone(r) {
    const X = this.X, g = X.g;
    if (g.kind === 'group' || g.kind === 'both') {
      const R = r.ranks || X.P.map(p => ({ i: p.i, s: '' }));
      this.table(r.title, R.map(q => ({ p: X.P[q.i], a: '', b: q.s })), true, r.score);
      return;
    }
    X.now.push({ i: X.order[X.k], pts: r.points ?? 0, s: r.score });
    X.k++;
    if (X.k < X.P.length) { this.stepUp(); return; }
    const n = X.P.length;
    X.now.sort((a, b) => b.pts - a.pts);
    for (const q of X.now) { q.got = n - X.now.findIndex(z => z.pts === q.pts); X.tot[q.i] += q.got; }
    X.r++;
    const last = X.r >= X.list.length;
    if (X.list.length === 1) { this.table(`${X.P[X.now[0].i].name} wins`, X.now.map(q => ({ p: X.P[q.i], a: '', b: q.s })), true); return; }
    const S = X.now.map(q => ({ p: X.P[q.i], a: q.s, c: '+' + q.got, b: X.tot[q.i] })).sort((a, b) => b.b - a.b);
    this.table(!last ? `After round ${X.r}` : S[1].b === S[0].b ? 'A draw at the top' : `${S[0].p.name} wins`, S, last);
  },
  table(head, L, last, sub = '') {
    const top = L[0].p;
    this.game?.dispose(); this.game = null; UI.hud(false); Stage.on = false;
    Stage.solo(last ? 'win' : 'card', input, top.who, top.kit, top.bow === 'R');
    if (last) { Snd.fanfare(); say(head); E.after(.3, () => E.fx.confetti(v(0, 2.4, 0), 220)); }
    const body = `<ol class="table">${L.map((q, k) => `<li style="--me:${q.p.color}">${k + 1}<i style="background-image:url(${facePic(q.p.who)})"></i><b>${esc(q.p.name)}</b><span>${esc(q.a)}</span><u>${q.c || ''}</u><strong>${esc(q.b)}</strong></li>`).join('')}</ol>`;
    this.results({ head, sub, body, last, next: last ? 'Play again' : 'Next round', go: () => last ? this.partyGo(this.X.o) : this.round() });
    if (last) Stage.view('win', true);
  },

  // ---- everything a button can do, whoever presses it --------------------------------
  act(what, arg = '', pad = null) {
    Snd.start();
    if (what !== 'row' && what !== 'who') Snd.ui(880); else Snd.ui(620);
    if (what === 'solo') { this.party = false; Snd.ambient('crowd'); this.sel.title = 'solo|'; this.show('games'); }
    if (what === 'party') { this.party = true; this.ready = []; this.sel.title = 'party|'; Snd.ambient('crowd'); this.busy(() => this.show('archers')); }
    if (what === 'cam') this.camera();
    if (what === 'who') { const [i, d] = arg.split(',').map(Number); this.swapWho(i, d); this.paint_archers(); }
    if (what === 'add') { this.n = Math.min(8, this.n + 1); store.set('n', this.n); this.paint_archers(); }
    if (what === 'drop') { this.n = Math.max(2, this.n - 1); store.set('n', this.n); this.ready.length = this.n; this.paint_archers(); }
    if (what === 'seat') { this.ready[+arg] = true; Stage.cheer(+arg); Snd.ok(); this.paint_archers(); if (this.ready.filter(Boolean).length >= this.n) setTimeout(() => { if (this.screen === 'archers') this.act('ready'); }, 900); }
    if (what === 'ready') { store.set('n', this.n); this.busy(() => this.show('games')); }
    if (what === 'game') { this.sel.games = 'game|' + arg; this.g = this.list().find(g => g.id === arg); this.row = 0; this.camSay = ''; this.show('setup'); }
    if (what === 'row') { const [i, d] = arg.split(',').map(Number); this.row = i; this.rows()[i]?.go(d); if (this.screen === 'setup') this.paint_setup(); }
    if (what === 'start') { Snd.ok(); this.begin(); }
    if (what === 'next') { Snd.ok(); this.after?.(); }
    if (what === 'resume') this.pause(false);
    if (what === 'pause') this.pause(!this.paused);
    if (what === 'restart') { this.pause(false); this.replay(); }
    if (what === 'aim') this.resetAim();
    if (what === 'aimback') this.aiming?.leave();
    if (what === 'aimskip') this.aiming?.skip();
    if (what === 'keep') saveRecording(input, this.paused ? el('pauseList').querySelector('[data-do=keep]') : el('keepBtn'));
    if (what === 'menu') {
      const to = this.screen === 'play' || this.X && this.screen !== 'results' ? 'setup' : 'games';
      this.X = null; this.wait = false;
      this.busy(() => { this.scene('setup'); this.show(to); });
    }
    if (what === 'back') {
      if (this.screen === 'setup') this.show('games');
      else if (this.screen === 'games') { if (this.party) this.busy(() => this.show('archers')); else this.show('title'); }
      else if (this.screen === 'archers') this.busy(() => this.show('title'));
    }
    if (what === 'sound') { Snd.mute(Snd.on); put('soundBtn', Snd.on ? 'Sound on' : 'Sound off'); }
    if (what === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => { }); }
  },

  // ---- arrows, OK and back: the same for the keyboard and the phones --------------------
  buttons() {
    const box = this.paused ? el('pause') : this.aiming ? el('screen') : el(this.screen);
    return box ? [...box.querySelectorAll('[data-do]')].filter(b => b.offsetWidth) : [];
  },
  key(b) { return b.dataset.do + '|' + (b.dataset.arg || ''); },
  // Ring the chosen button. The set-up screen lights a whole row instead.
  mark() {
    const L = this.screen === 'setup' || this.screen === 'archers' || this.screen === 'aim' ? [] : this.buttons();
    if (L.length && !L.some(b => this.key(b) === this.at)) this.at = this.key(L.find(b => b.classList.contains('big')) || L[0]);
    document.querySelectorAll('.at').forEach(b => { if (b !== this.aimEl) b.classList.remove('at'); });
    if (link.count || this.cam() || this.keys) L.find(b => this.key(b) === this.at)?.classList.add('at');
    if (this.screen === 'games') this.paintGamesNote();
  },
  nav(k, pad) {
    const s = this.screen;
    if (this.aiming) { if (k === 'back' || k === 'pause') this.act('aimback'); else if (k === 'go') this.aiming.press(pad?.seat ?? 0); return; }
    if (document.body.classList.contains('busy')) return;
    if (k === 'pause') { if (s === 'play') this.act('pause'); return; }
    if (s === 'play' && !this.paused) { if (k === 'back') this.act('pause'); return; }
    if (this.paused && k === 'back') { this.act('resume'); return; }

    if (s === 'setup') {
      const n = this.rows().length;
      if (k === 'u' || k === 'd') { this.row = (this.row + (k === 'd' ? 1 : n - 1)) % n; Snd.ui(520); this.paint_setup(); }
      if (k === 'l' || k === 'r') this.act('row', `${this.row},${k === 'r' ? 1 : -1}`);
      if (k === 'go') this.act('start');
      if (k === 'back') this.act('back');
      return;
    }
    if (s === 'archers') {
      const i = this.seatFor(pad);
      if (k === 'l' || k === 'r') this.act('who', `${i},${k === 'r' ? 1 : -1}`);
      if (k === 'u') this.act('add');
      if (k === 'd') this.act('drop');
      if (k === 'go') this.act(this.ready[i] ? 'ready' : 'seat', String(i));
      if (k === 'back') { const j = this.ready.lastIndexOf(true); if (j >= 0) { this.ready[j] = false; this.paint_archers(); } else this.act('back'); }
      return;
    }
    if (k === 'back') { this.act(s === 'results' || s === 'card' ? 'menu' : 'back'); return; }
    const L = this.buttons(), b = L.find(q => this.key(q) === this.at) || L[0];
    if (!b) return;
    if (k === 'go') { this.act(b.dataset.do, b.dataset.arg, pad); return; }
    // the nearest button that way
    const mid = q => { const r = q.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r]; }, [x, y] = mid(b), [dx, dy] = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[k];
    let best = null, near = 1e9;
    for (const q of L) {
      const [u, w, r] = mid(q), a = (u - x) * dx + (w - y) * dy, off = dx ? Math.max(0, r.top - y, y - r.bottom) : Math.max(0, r.left - x, x - r.right), d = a + off * 2.6 + Math.abs(dx ? w - y : u - x) * .25;
      if (q !== b && a > 6 && d < near) { near = d; best = q; }
    }
    if (best) { this.at = this.key(best); Snd.ui(520); this.mark(); }
  },

  // ---- hands ----------------------------------------------------------------------------
  // What a held pose does on this screen, and how to describe it.
  gesture(k) {
    const s = this.screen, act = (a, b) => () => this.act(a, b);
    if (document.body.classList.contains('busy')) return null;
    if (this.aiming) return k === 'cross' ? { text: 'Hold to go back', go: act('aimback') } : null;
    if (k === 'both') {
      if (this.paused) return { text: 'Hold to carry on', go: act('resume') };
      if (s === 'title') return { text: 'Hold for the games', go: act('solo') };
      if (s === 'archers') return { text: 'Hold when everyone’s ready', go: act('ready') };
      if (s === 'setup') return { text: 'Hold to play', go: act('start') };
      if (s === 'card') return { text: 'Hold to start', go: act('next') };
      if (s === 'results') return { text: 'Hold to play on', go: act('next') };
    } else {
      if (s === 'play' && !this.paused) return this.game && !this.game.over && !this.wait ? { text: 'Hold to pause', go: () => this.pause(true) } : null;
      if (s === 'results' || s === 'card') return { text: 'Hold to leave', go: act('menu') };
      if (!this.paused && s !== 'title' && s !== 'aim') return { text: 'Hold to go back', go: act('back') };
    }
    return null;
  },
  // The hand pointer, and the bar that fills while a pose is held.
  hands(dt, now) {
    const P = el('handPtr'), bar = el('holdBar'), all = !this.cam() ? [] : input.two ? [input, input.mate] : [input], menu = !this.aiming && (this.screen !== 'play' || this.paused);
    let g = null, held = 0;
    for (const I of all) for (const k of ['both', 'cross']) { const h = I.sense.poses[k]; if (I.tracked && h && h.v > held) { const q = this.gesture(k); if (q) { g = q; held = h.v; } } }
    bar.hidden = !g;
    if (g) { bar.firstElementChild.style.width = held * 100 + '%'; if (bar.lastElementChild.textContent !== g.text) bar.lastElementChild.textContent = g.text; }

    const I = menu && !g && !document.body.classList.contains('busy') && all.find(q => q.tracked && q.sense.point);
    if (!I) {
      P.hidden = true;
      if (this.aimEl) { this.aimAt(null); this.mark(); }
      this.ptr = null;
      return;
    }
    const tx = I.sense.point.x * innerWidth, ty = I.sense.point.y * innerHeight, p = this.ptr ||= { x: tx, y: ty };
    // Steady when nearly still, quick when the hand moves far.
    const gap = Math.hypot(tx - p.x, ty - p.y), s = 1 - Math.exp(-dt * (3 + Math.min(14, gap / 14)));
    p.x += (tx - p.x) * s; p.y += (ty - p.y) * s;
    // Snap to the nearest button, and favour the one already chosen.
    let best = null, near = 64;
    for (const q of this.buttons()) {
      const r = q.getBoundingClientRect(), key = this.key(q);
      const d = Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom)) - (key === this.aimKey ? 16 : 0);
      if (d < near) { near = d; best = { q, key }; }
    }
    this.aimAt(best);
    let f = 0;
    if (best && now > this.handWait && !this.aimDone) {
      f = clamp((now - Math.max(this.aimT, this.handWait)) / 950);
      if (f >= 1) {
        // Arrows repeat while you stay on them; everything else presses once.
        if (/^(row|who)$/.test(best.q.dataset.do)) this.aimT = now - 250; else this.aimDone = true;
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
    if (key !== this.aimKey) {
      this.aimKey = key; this.aimT = performance.now(); this.aimDone = false;
      if (b) { Snd.ui(520); document.querySelectorAll('.at').forEach(q => q.classList.remove('at')); if (this.screen !== 'setup' && this.screen !== 'archers') { this.at = key; if (this.screen === 'games') this.paintGamesNote(); } }
    }
    if (this.aimEl && (!b || this.aimEl !== b.q)) this.aimEl.classList.remove('at');
    this.aimEl = b ? b.q : null;
    if (b) b.q.classList.add('at');
    if (b && b.q.dataset.do === 'row' && parseInt(b.q.dataset.arg) !== this.row) { this.row = parseInt(b.q.dataset.arg); [...el('rows').children].forEach((q, i) => q.classList.toggle('on', i === this.row)); }
  },

  // ---- phones ----------------------------------------------------------------------------
  live() { return this.screen === 'play' && this.game && !this.paused && !this.game.over && !this.aiming && !this.wait; },
  // Which bow a phone fires: its own player's, or whoever is up when a phone is shared.
  bowFor(p) {
    const G = this.game;
    if (!G) return null;
    const own = i => this.X ? this.X.P[i]?.seat ?? i : i;
    if (G.two) return (G.P.find(q => own(q.i) === p.seat) || G.P[Math.min(1, p.seat)]).c;
    const me = own(this.last[1].solo ?? G.i);
    return link.count === 1 || p.seat === me || !link.list.some(q => q.seat === me) ? G.me1.c : null;
  },
  shoot() {
    for (const p of link.pads.values()) while (p.shots.length) {
      const s = p.shots.shift(), age = clamp((performance.now() - s.when) / 1000, 0, .6);
      if (this.aiming) { if (s.down) this.aiming.press(this.aimSeat(p)); }
      else if (this.live()) { const c = this.bowFor(p); if (c) s.down ? c.down(age) : c.lift(age); }
    }
  },
  aimSeat(p) { const L = this.aiming.people; return Math.max(0, L.findIndex(q => (q.seat ?? q.i) === p.seat)); },
  // Give new phones the first free place, and hold the place of one that dropped out.
  seat() {
    const now = performance.now(), menu = this.screen !== 'play' && this.screen !== 'aim';
    for (const [id, p] of link.pads) if (now - p.seen > 2500) link.lose(id);
    const here = [...link.pads.values()];
    let changed = false;
    for (const p of here) if (p.seat < 0) {
      const taken = s => here.some(q => q.seat === s);
      let s = this.seats.indexOf(p.sid);
      if (s < 0 && this.gone) { s = this.seats.indexOf(this.gone); this.gone = p.sid; }      // the page was opened afresh: same place
      if (s < 0 || taken(s)) { s = 0; while (s < 8 && (taken(s) || !menu && this.seats[s])) s++; }
      if (s > 7) continue;
      p.seat = s; this.seats[s] = p.sid; changed = true;
      if (this.party && this.screen === 'archers' && s >= this.n) { this.n = s + 1; }
    }
    this.seats.forEach((sid, s) => {
      if (!sid || here.some(p => p.seat === s)) return;
      if (menu) { this.seats[s] = ''; changed = true; }
      else if (this.gone !== sid && this.live()) {
        this.gone = sid;
        this.pause(true, link.why === 'other' ? 'The game was opened in another tab. Play there, or reload this one.' : `${here.length || s ? `Player ${s + 1}’s` : 'Your'} phone dropped out. Open the page on it again, or carry on without it.`);
      }
    });
    if (here.some(p => p.sid === this.gone)) { this.gone = ''; if (this.paused) put('pauseWhy', 'The phone is back.'); }
    if (changed || this.phonesWere !== link.count + link.way + link.why) {
      this.phonesWere = link.count + link.way + link.why;
      this.phonesNote();
      if (this.screen === 'setup' || this.screen === 'archers') this['paint_' + this.screen]();
      this.mark();
    }
  },
  phones(now) {
    this.seat();
    for (const p of link.pads.values()) while (p.press.length) { const k = p.press.shift(); if (p.seat >= 0) this.pressed(k, p); }
    if (now - (this.toldAt || 0) < (link.soon ? 30 : 100)) return;
    this.toldAt = now; link.soon = false;
    const per = {}, play = this.live() || !!this.aiming || this.screen === 'play' && !this.paused && !this.game?.over;
    for (const p of link.pads.values()) per[p.id] = p.seat < 0 ? { full8: 1 } : play ? this.playNote(p) : this.menuNote(p);
    link.tell(play ? 'play' : 'menu', per);
  },
  pressed(k, p) {
    if (k === 'rel') { this.set.button = this.set.button === 'tap' ? 'hold' : 'tap'; store.set('set', this.set); if (this.screen === 'setup') this.paint_setup(); return; }
    if (k === 'bow') {
      if (this.party) { const i = this.seatFor(p); this.bows[i] = this.bows[i] === 'R' ? 'L' : 'R'; store.set('bows', this.bows); if (this.screen === 'archers') this.paint_archers(); }
      else { this.bow = this.bow === 'L' ? 'R' : 'L'; store.set('bow', this.bow); this.zeros = {}; if (!this.game && Stage.on && !Stage.line) this.scene(this.screen === 'setup' ? 'setup' : 'title'); }
      return;
    }
    if (k === 'who') {
      if (this.game) return;
      if (this.party) { this.swapWho(Math.min(this.seatFor(p), this.n - 1), 1); if (this.screen === 'archers') this.paint_archers(); }
      else { this.who = ALL[(ALL.indexOf(this.who) + 1) % ALL.length]; store.set('who', this.who); this.scene(this.screen === 'setup' ? 'setup' : 'title'); if (this.screen === 'setup') this.paint_setup(); }
      return;
    }
    if (k === 'aim') {
      if (!this.cam()) { p.note = ['Turn the camera on first. The mouse needs no aiming step.', performance.now()]; return; }
      if (this.paused) this.act('aim');
      else if (!this.game && !this.aiming) { const s = this.screen, who = this.party ? this.person(this.seatFor(p)) : { i: 0, name: '' }, back = () => this.show(s); this.show('aim'); this.aimIn([who], back, back); }
      return;
    }
    this.nav(k, p);
  },
  playNote(p) {
    const G = this.game, A = this.aiming, hold = this.set.button === 'hold' ? 1 : 0, base = { p: p.seat, c: this.party ? TEAM[p.seat % 8] : '#ffd21f', hold };
    if (A) { const q = A.people[this.aimSeat(p)]; return { ...base, name: q.name || '', aim: 1, on: 1, full: 1, hold: 0, score: q.name || 'Take aim', tip: 'Point your bow hand at the gold on the screen, then press' }; }
    if (!G) return base;
    const c = this.bowFor(p), q = G.two && c ? G.P.find(z => z.c === c) : G.me1, h = UI.h[G.two && q.i ? 1 : 0]?.said, fresh = h && performance.now() - h.at < 1500, left = G.clk > 0 && G.clk <= 5 ? Math.ceil(G.clk) : 0;
    return { ...base, name: q.name === 'You' ? '' : q.name, score: `${q.name && q.name !== 'You' ? q.name : 'Score'} ${q.pts ?? ''}`, msg: fresh ? h.t : c && left ? String(left) : '', tone: fresh ? h.tone : left ? 'bad' : '', on: c && c.on ? 1 : 0, full: c && c.full ? 1 : 0, tip: !c ? `${q.name} is shooting` : c.on ? hold ? 'Hold to draw, let go to shoot' : 'Press anywhere in here to let the arrow go' : 'Wait for the next arrow' };
  },
  menuNote(p) {
    const i = this.party ? Math.min(this.screen === 'archers' ? this.seatFor(p) : p.seat, this.n - 1) : 0, who = this.party ? this.crewList()[i].who : this.who;
    const out = { p: this.party && this.screen === 'archers' ? i : p.seat, c: this.party ? TEAM[i % 8] : '#ffd21f', name: this.party || !p.seat ? CAST[who].name : '', bow: this.party ? this.bows[i] || 'L' : this.bow, hold: this.set.button === 'hold' ? 1 : 0 };
    out.hint = p.note && performance.now() - p.note[1] < 3500 ? p.note[0] : this.hint(i);
    return out;
  },
  hint(i) {
    const s = this.screen, b = this.buttons().find(q => this.key(q) === this.at), name = b ? b.textContent.trim() : '';
    if (document.body.classList.contains('busy')) return 'One moment…';
    if (s === 'archers') return this.ready[i] ? 'Ready. OK again when everyone is.' : '◀ ▶ picks your archer, OK when ready. ▲ adds a player, ▼ takes one away.';
    if (s === 'setup') { const r = this.rows()[this.row]; return `${r.n}: ${r.v}. ◀ ▶ changes it, ▲ ▼ moves, OK plays.`; }
    if (s === 'games') { const g = this.list().find(q => this.at === 'game|' + q.id); return g ? `${g.n}. OK opens it.` : `${name}. OK to choose.`; }
    return name ? `${name}. Arrows move, OK chooses.` : 'OK carries on.';
  }
};

// ---- what the games themselves need --------------------------------------------------------
const CODE = { modes: () => import('./modes.js'), group: () => import('./group.js') };
const ctx = {
  input, ui: UI, link: { get count() { return link.count; }, get list() { return App.X ? link.list.map(p => ({ ...p, seat: App.X.P.findIndex(q => q.seat === p.seat) })) : link.list; } },
  get who() { return App.who; }, get kit() { return KITS[App.kit]; },
  snd: k => Snd.ambient(k), done: r => App.finish(r), say, moment,
  rec: { mark: (e, d) => input.rec?.mark(e, d) },
  opt: k => App.set[k], bow: () => App.bow, zero: p => App.zeros[p.i ?? 0], foeKit: k => KITS[k === KITS[0] ? 1 : 0],
  buzz: (seat, w) => App.buzz(seat, w), turnTo: p => App.turnTo(p)
};

let voicePick;
function say(t) {
  if (!t || !Snd.on || !window.speechSynthesis) return;
  try {
    const vs = speechSynthesis.getVoices();
    voicePick ||= vs.find(x => /en-GB/i.test(x.lang) && /male|daniel|google uk/i.test(x.name)) || vs.find(x => /^en/i.test(x.lang));
    const u = new SpeechSynthesisUtterance(t);
    if (voicePick) u.voice = voicePick;
    u.rate = 1.1; u.volume = .9;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { /* no voice here */ }
}
// A snapshot of a good shot, kept only for the results screen.
let lastShot = 0;
function moment(label = '') {
  const vd = input.video;
  if (!vd || vd.readyState < 2 || performance.now() - lastShot < 5000) return;
  lastShot = performance.now();
  setTimeout(() => {
    try {
      const c = document.createElement('canvas'), g = c.getContext('2d'), w = 270 * vd.videoWidth / vd.videoHeight;
      c.width = 360; c.height = 270;
      g.translate(360, 0); g.scale(-1, 1); g.drawImage(vd, (360 - w) / 2, 0, w, 270);
      App.shots.push({ c, label });
      if (App.shots.length > 12) App.shots.shift();
    } catch (e) { /* no picture */ }
  }, 200);
}
function voice() { input.on('voice', d => { if (d.cmd === 'pause' && !App.paused) App.pause(true); else if (d.cmd === 'resume' && App.paused) App.pause(false); }); }
UI.onCall = (t, s) => input.rec?.mark('call', { t, s: s || undefined });
input.subs.push({ ev: 'pose', keep: true, fn: d => { const g = App.gesture(d.pose); if (g) g.go(); } });
link.onShot = () => App.shoot();

// ---- mouse and keyboard ----------------------------------------------------------------------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b || !window.READY) return;
  if (e.detail) b.blur();
  App.act(b.dataset.do, b.dataset.arg);
});
const byMouse = () => App.live() && !App.cam() && !link.count;
addEventListener('pointerdown', e => { if (byMouse() && !e.button && !e.target.closest?.('button')) App.game.me1.c.mouse = 1; });
addEventListener('pointerup', () => { if (!byMouse()) return; const c = App.game.me1.c; if (c.mouse) { c.mouse = 0; if (c.pull > .3) c.fire(0); } });
addEventListener('pointercancel', () => { if (App.game) App.game.me1.c.mouse = 0; });
addEventListener('keydown', e => {
  if (!window.READY || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Enter: 'go', Escape: 'back' }[e.code];
  if (k === 'go' && (e.repeat || document.activeElement?.matches('button'))) return;
  if (k) { const first = !App.keys; App.keys = true; if (App.screen !== 'play' || App.paused) e.preventDefault(); if (first && k !== 'go' && k !== 'back' && App.screen !== 'setup' && App.screen !== 'archers' && !link.count && !App.cam()) App.mark(); else App.nav(k); return; }
  if (e.code === 'KeyM' && !e.repeat) App.act('sound');
  if (e.code === 'Space' && !e.repeat) { if (App.aiming) App.aiming.press(0); else if (App.live()) App.game.me1.c.down(0); }
});
addEventListener('keyup', e => { if (e.code === 'Space' && App.live()) App.game.me1.c.lift(0); });
addEventListener('visibilitychange', () => { if (document.hidden) App.pause(true); });

// ---- the clock --------------------------------------------------------------------------------
let last = 0, odd = false;
function advance(raw) {
  const now = performance.now();
  input.update(raw);
  App.phones(now);
  App.aiming?.step(raw);
  App.hands(raw, now);
  UI.mirror();
  // Behind the tiles nothing needs to move, and the camera gets the whole machine.
  if (App.screen === 'games' && Stage.on && !document.body.classList.contains('busy')) { if ((App.still = (App.still || 0) + raw) > .6) return; } else App.still = 0;
  if (App.paused) { E.render(); return; }
  const dt = E.scale(raw);
  if (App.game) App.game.step(dt);
  E.update(dt);
  Stage.slide(!!App.game);
  odd = !odd;
  if (!E.half || odd) E.render();
}
function tick(now) {
  requestAnimationFrame(tick);
  if (window.arena.manual) return;
  const raw = Math.min(.05, (now - last) / 1000 || .016);
  last = now;
  advance(raw);
  E.adapt(raw, input.starved);
}

window.arena = { App, E, input, ctx, link, Snd, MODES, PARTY, Stage, advance, start: (id, o = {}) => { App.party = PARTY.some(g => g.id === id) && !MODES.some(g => g.id === id); App.g = [...MODES, ...PARTY].find(g => g.id === id); return App.play(App.g, o); } };

// ---- opening: the title is already on the screen. One archer first, everybody else behind it -----
let bodies = null;
async function boot() {
  const fail = t => { put('titleNote', t); document.body.classList.remove('busy'); };
  try { E.init(el('view')); } catch (e) { fail('This browser could not start 3D graphics. Turn on hardware acceleration, or try Chrome.'); return; }
  UI.init(input);
  App.who = CAST[App.who] ? App.who : 'arjun'; App.kit = KITS[App.kit] ? App.kit : 1;
  App.phonesNote();
  if (!window.EARLY) el('fade').classList.remove('off');
  try { await loadHumans('assets/', [App.who]); } catch (e) { fail('The game files did not load. Reload the page to try again. (' + e.message + ')'); return; }
  bodies = (async () => { for (const id of ALL) await loadHumans('assets/', [id]); })();
  bodies.catch(() => { });
  App.show('title');
  E.update(1 / 60); Stage.off = Stage.shift; Stage.slide(false); E.render();
  el('fade').classList.add('off');
  document.body.classList.remove('busy');
  window.READY = true; window.arena.ready = true;
  requestAnimationFrame(tick);
  if (window.EARLY) App.act(...window.EARLY);
  bodies.then(() => { window.arena.all = true; if (App.screen === 'archers') App.paint_archers(); else if (!App.game && Stage.on && !Stage.line && Stage.kind !== 'win') App.scene(Stage.kind); }, () => { });
  for (const f of Object.values(CODE)) f().catch(() => { });
}
boot();
