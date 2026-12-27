// Before you shoot: point at the middle. That finds your bow hand, and what "straight ahead" means for you today.
import { clamp } from './core.js';
import { Reader } from './aim.js';
import { Snd } from './audio.js';
import { esc } from './ui.js';

const el = id => document.getElementById(id);
const RING = 610;
const FACE = `<svg viewBox="-100 -100 200 200"><circle r="92" fill="#f4f3ee"/><circle r="74" fill="#17181b"/><circle r="56" fill="#2f9fd8"/><circle r="38" fill="#e2362b"/><circle r="20" fill="#ffd21f"/><circle class="go" r="97" fill="none" stroke="#3dff7a" stroke-width="6" stroke-dasharray="${RING}" stroke-dashoffset="${RING}" transform="rotate(-90)"/></svg>`;

// What is wrong with where you are standing, if anything.
export function framing(I) {
  const Q = I.sense, S = I.lm;
  if (!I.tracked || !S) return 'Stand in front of the camera';
  if (Math.min(S.lSh.y, S.rSh.y) < .08) return 'Tilt the screen back a little';
  if (!Q.hips) return 'Step back until it sees your hips';
  if (Q.m * .5 > .46) return 'Step back a little';
  if (Q.m * .5 < .10) return 'Come a little closer';
  return '';
}

export class AimIn {
  // people: one, or two at once. app gives: input, link, bowOf(i), setAim(person, side, zero), buzz(seat, what)
  constructor(app, people, go, back) {
    this.app = app; this.people = people; this.go = go; this.back = back;
    this.two = people.length > 1;
    const { input } = app;
    if (!app.game) input.pair(this.two);
    this.W = people.map((p, k) => {
      const I = k ? input.mate : input, w = { p, I, k, R: { L: new Reader('L'), R: new Reader('R') }, side: '', t: 0, still: 0, ready: 0, done: false };
      w.old = I.read;
      I.read = w.fn = (Q, at) => { w.R.L.feed(Q, at); w.R.R.feed(Q, at); };
      return w;
    });
    el('screen').innerHTML = `<div class="aimin${this.two ? ' two' : ''}">${this.W.map(w => `<div class="one"><h1>${w.p.name ? esc(w.p.name) : 'Take aim'}</h1><div class="bull">${FACE}</div><p class="say" role="status"></p></div>`).join('')}<div class="row"><button data-do="aimback">Back</button><button data-do="aimskip">Skip</button></div></div>`;
    this.boxes = [...el('screen').querySelectorAll('.one')];
  }

  // Give the camera back to whoever had it.
  end() {
    this.dead = true;
    el('screen').innerHTML = '';
    for (const w of this.W) if (w.I.read === w.fn) w.I.read = w.old || null;
  }
  leave() { this.end(); if (!this.app.game) this.app.input.pair(false); this.back(); }
  skip() { this.end(); this.go(); }

  // The phone's button: "that is the middle".
  press(seat) { const w = this.W[this.two ? Math.min(1, seat) : 0]; if (!w.done && w.side && w.ready > .25) this.set(w); }

  set(w) {
    const r = w.R[w.side];
    r.center();
    this.app.setAim(w.p, w.side, { ...r.zero });
    w.p.bow = w.side; w.done = true;
    Snd.ok();
    this.app.buzz(this.two ? w.k : w.p.i ?? 0, 'hit');
    if (this.W.every(x => x.done)) setTimeout(() => { if (!this.dead) { this.end(); this.go(); } }, 420);
  }

  step(dt) {
    if (this.dead) return;
    const phone = this.app.link.count > 0, need = phone ? 2.6 : 1.5;
    this.W.forEach((w, k) => {
      const say = this.boxes[k].querySelector('.say'), ring = this.boxes[k].querySelector('.go');
      let s = framing(w.I);
      if (w.done) { s = 'Got it'; ring.style.strokeDashoffset = 0; }
      else if (s) { w.still = w.ready = 0; w.side = ''; }
      else {
        const l = w.R.L.up, r = w.R.R.up;
        w.ready = l || r ? w.ready + dt : 0;
        if (l !== r) {                                   // one hand up: that is the bow hand
          const n = l ? 'L' : 'R';
          w.t = w.cand === n ? w.t + dt : 0; w.cand = n;
          if (w.t > .22) w.side = n;
        } else if (!l) w.side = '';
        else if (!w.side) {                              // both up: the one used last time
          w.both = (w.both || 0) + dt;
          if (w.both > .5) { w.side = this.app.bowOf(w.p); w.both = 0; }
        }
        const R = w.side && w.R[w.side];
        if (R && R.up) {
          w.still = R.speed < .16 ? w.still + dt : Math.max(0, w.still - dt * 1.6);
          ring.style.strokeDashoffset = RING * (1 - clamp(w.still / need));
          s = phone ? 'Point at the gold, then press the phone' : 'Point at the gold and hold still';
          if (w.still > need) this.set(w);
        } else { w.still = 0; ring.style.strokeDashoffset = RING; s = 'Point your bow hand at the gold, other hand down'; }
      }
      if (say.textContent !== s) say.textContent = s;
      say.classList.toggle('ok', w.done);
    });
  }
}
