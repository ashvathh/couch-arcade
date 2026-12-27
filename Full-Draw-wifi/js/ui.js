// What the game writes on the screen while you shoot, and the camera picture in the corner. The menus are in main.js.
import { clamp } from './core.js';
const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HUD = '<div class="h-flash"></div><div class="h-board"></div><div class="h-side"></div><div class="h-call"><b></b><span></span></div><div class="h-meter"><i></i><s></s><em></em></div><div class="h-hint"></div>';
// One scoreboard, caption and power bar. Two players get one each.
class Hud {
  constructor() { this.el = document.createElement('div'); this.el.className = 'hud'; this.el.innerHTML = HUD; $('#hud').append(this.el); this.e = {}; for (const k of ['flash', 'board', 'side', 'call', 'meter', 'hint']) this.e[k] = this.el.querySelector('.h-' + k); this.last = {}; }
  clear() { for (const s of ['board', 'side', 'hint']) this.e[s].innerHTML = ''; this.e.call.className = 'h-call'; this.meter(null); this.said = null; this.last = {}; }
  set(k, html) { if (this.last[k] === html) return; this.last[k] = html; this.e[k].innerHTML = html; }
  board(items) { // [{n,s,me,hl}] or {t:'time'}
    this.set('board', items.map(i => i.t !== undefined ? `<div class="tm">${esc(i.t)}</div>` : i.html ? i.html : `<div class="sb${i.me ? ' me' : ''}${i.hl ? ' hl' : ''}"><span>${esc(i.n)}</span><b>${esc(i.s)}</b></div>`).join(''));
  }
  side(html) { this.set('side', html); }
  hint(t) { this.set('hint', esc(t || '')); }
  call(t, sub = '', tone = '', dur = 1.3) { UI.onCall?.(t, sub); this.said = { t: t || sub, tone, at: performance.now() }; const c = this.e.call; c.className = 'h-call'; c.firstElementChild.textContent = t; c.lastElementChild.textContent = sub; void c.offsetWidth; c.className = 'h-call on ' + tone; clearTimeout(this.ct); this.ct = setTimeout(() => c.className = 'h-call ' + tone, dur * 1000); }
  meter(x, label = '', mark) { const m = this.e.meter; m.classList.toggle('on', x !== null); if (x !== null) { m.firstElementChild.style.width = clamp(x) * 100 + '%'; m.lastElementChild.textContent = label; const s = m.children[1]; s.hidden = mark === undefined; if (mark !== undefined) s.style.left = `calc(4px + (100% - 8px) * ${clamp(mark)})`; } }
  flash() { const f = this.e.flash; f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }
}
export const UI = {
  input: null, h: [],
  init(input) { this.input = input; this.h = [new Hud()]; this.pip = $('#mirror'); this.pipC = $('#mirror canvas'); this.pipT = $('#mirror p'); this.pipG = this.pipC.getContext('2d'); },
  // two players: a second scoreboard, each over its own half
  two(on) { $('#hud').classList.toggle('two', !!on); if (on && !this.h[1]) this.h[1] = new Hud(); if (!on && this.h[1]) { this.h[1].el.remove(); this.h.length = 1; } },
  hud(on) { $('#hud').hidden = !on; if (!on) { this.clearHud(); this.two(false); } },
  clearHud() { this.h.forEach(h => h.clear()); },
  board(x) { this.h[0].board(x); }, side(x) { this.h[0].side(x); }, hint(x) { this.h[0].hint(x); }, call(...a) { this.h[0].call(...a); }, meter(...a) { this.h[0].meter(...a); }, flash() { this.h[0].flash(); },
  // text that is read from across the room is set larger
  far(on) { document.documentElement.classList.toggle('far', !!on); },
  mirror() {
    const i = this.input, show = i.mode === 'camera' && !!i.video;
    if (this.pip.hidden === show) this.pip.hidden = !show;
    if (!show || !this.pip.offsetWidth) return;
    this.drawCam(this.pipC, this.pipG);
    const t = i.two ? (!i.tracked || !i.mate.tracked ? 'Both step into view' : '') : !i.tracked ? 'Step into view' : i.sense.hips === false ? 'Step back a little' : '';
    if (this.pipT.textContent !== t) this.pipT.textContent = t;
  },
  drawCam(c, g) {
    const i = this.input, W = c.width, H = c.height, v = i.video; if (!v || v.readyState < 2) return; const as = v.videoWidth / v.videoHeight, w = H * as; const ox = (W - w) / 2; g.save(); g.translate(W, 0); g.scale(-1, 1); g.filter = 'saturate(.35) brightness(.72)'; g.drawImage(v, ox, 0, w, H); g.filter = 'none';
    const one = (S, col) => { const k = H; const p = n => [S[n].x * k + ox, S[n].y * k]; g.lineCap = 'round'; g.lineWidth = H / 34; g.strokeStyle = col; const L = (...a) => { g.beginPath(); a.forEach((n, j) => { const q = p(n); j ? g.lineTo(...q) : g.moveTo(...q); }); g.stroke(); }; L('lSh', 'rSh', 'rHip', 'lHip', 'lSh'); L('lSh', 'lEl', 'lWr'); L('rSh', 'rEl', 'rWr'); if (this.input.feet) { L('lHip', 'lKn', 'lAn'); L('rHip', 'rKn', 'rAn'); } g.fillStyle = '#f7f4ec'; for (const n of ['lWr', 'rWr', 'nose']) { g.beginPath(); g.arc(...p(n), H / 30, 0, 7); g.fill(); } };
    if (i.lm && i.tracked) one(i.lm, '#ffca3a'); if (i.two && i.mate.lm && i.mate.tracked) one(i.mate.lm, '#7cc4ff'); g.restore();
  },
};
