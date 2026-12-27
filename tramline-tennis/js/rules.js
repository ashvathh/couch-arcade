// Tennis scoring: points, deuce, games, tiebreaks, sets, who serves and from where.

class Score {
  constructor(format, first) {
    this.f = format;
    this.server = first;
    this.firstOfTb = first;
    this.pts = [0, 0];
    this.games = [0, 0];
    this.sets = [0, 0];
    this.past = [];             // finished sets, [a, b]
    this.tb = !!format.tb;
    this.winner = -1;
    this.gameCount = 0;
    this.flipped = false;       // have they changed ends an odd number of times?
  }

  played() { return this.pts[0] + this.pts[1]; }
  court() { return this.played() % 2 === 0 ? 'deuce' : 'ad'; }

  // Returns what the point meant: point, game, set or match, and whether to change ends.
  point(w) {
    const l = 1 - w;
    this.pts[w]++;
    if (this.tb) {
      if (this.pts[w] >= 7 && this.pts[w] - this.pts[l] >= 2) return this.takeGame(w);
      const n = this.played();
      if (n % 2 === 1) this.server = 1 - this.server;
      const ends = n % 6 === 0;
      if (ends) this.flipped = !this.flipped;
      return { type: 'point', ends };
    }
    if (this.pts[w] >= 4 && this.pts[w] - this.pts[l] >= 2) return this.takeGame(w);
    return { type: 'point', ends: false };
  }

  takeGame(w) {
    const l = 1 - w, F = this.f, wasTb = this.tb;
    this.games[w]++;
    this.gameCount++;
    this.lastPts = this.pts;
    this.pts = [0, 0];
    this.server = wasTb ? 1 - this.firstOfTb : 1 - this.server;
    const total = this.games[0] + this.games[1];
    const ends = total % 2 === 1;
    if (wasTb || (this.games[w] >= F.games && this.games[w] - this.games[l] >= 2)) {
      this.past.push(wasTb && F.tb ? [this.lastPts[0], this.lastPts[1]] : [this.games[0], this.games[1]]);
      this.sets[w]++;
      this.tb = false;
      this.games = [0, 0];
      if (this.sets[w] >= F.sets) { this.winner = w; return { type: 'match', ends: false }; }
      if (ends) this.flipped = !this.flipped;
      return { type: 'set', ends };
    }
    if (this.games[0] === F.games && this.games[1] === F.games) { this.tb = true; this.firstOfTb = this.server; }
    if (ends) this.flipped = !this.flipped;
    return { type: 'game', ends };
  }

  // What the scoreboard shows for one side.
  show(i) {
    if (this.tb) return String(this.pts[i]);
    const a = this.pts[i], b = this.pts[1 - i];
    if (a >= 3 && b >= 3) return a === b ? '40' : a > b ? 'Ad' : '40';
    return ['0', '15', '30', '40'][Math.min(3, a)];
  }

  // What the umpire says, server's score first.
  call(names) {
    const s = this.server, r = 1 - s, a = this.pts[s], b = this.pts[r];
    if (this.tb) {
      if (!a && !b) return this.f.tb ? '' : 'Tiebreak';
      return a === b ? `${a} all` : `${Math.max(a, b)} ${Math.min(a, b) || 'love'}, ${names[a > b ? s : r]}`;
    }
    if (!a && !b) return '';
    if (a >= 3 && b >= 3) return a === b ? 'Deuce' : `Advantage, ${names[a > b ? s : r]}`;
    const w = ['Love', 'Fifteen', 'Thirty', 'Forty'];
    return a === b ? `${w[a]} all` : `${w[a]}, ${w[b].toLowerCase()}`;
  }

  // Is anyone one point from something big? Good for tension.
  stake() {
    for (const w of [1 - this.server, this.server]) {
      const c = Object.assign(Object.create(Score.prototype), JSON.parse(JSON.stringify(this)));
      const t = c.point(w).type;
      if (t === 'match') return { w, text: 'Match point' };
      if (t === 'set') return { w, text: 'Set point' };
      if (t === 'game' && w !== this.server) return { w, text: 'Break point' };
    }
    return null;
  }
}
