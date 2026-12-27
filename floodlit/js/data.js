// Clubs, players and grounds. All invented.

const PITCH = {
  5: { L: 46, W: 30, gw: 4.6, gh: 2.1, boxD: 8, boxW: 15, spot: 7, away: 4, range: 19 },
  7: { L: 70, W: 46, gw: 6, gh: 2.3, boxD: 12, boxW: 27, spot: 9, away: 6, range: 24 },
  11: { L: 104, W: 66, gw: 7.32, gh: 2.44, boxD: 16.5, boxW: 40, spot: 11, away: 8, range: 28 }
};

// [how far forward -1..1, across -1..1, line]
const SHAPES = {
  5: { Diamond: [[-0.52, 0, 'D'], [0, -0.62, 'M'], [0, 0.62, 'M'], [0.5, 0, 'F']], Box: [[-0.5, -0.45, 'D'], [-0.5, 0.45, 'D'], [0.4, -0.45, 'F'], [0.4, 0.45, 'F']] },
  7: { '2-3-1': [[-0.56, -0.4, 'D'], [-0.56, 0.4, 'D'], [-0.02, -0.74, 'M'], [-0.14, 0, 'M'], [-0.02, 0.74, 'M'], [0.5, 0, 'F']], '3-2-1': [[-0.5, -0.66, 'D'], [-0.64, 0, 'D'], [-0.5, 0.66, 'D'], [0, -0.35, 'M'], [0, 0.35, 'M'], [0.5, 0, 'F']],
    '2-2-2': [[-0.56, -0.4, 'D'], [-0.56, 0.4, 'D'], [-0.05, -0.5, 'M'], [-0.05, 0.5, 'M'], [0.48, -0.36, 'F'], [0.48, 0.36, 'F']] },
  11: { '4-3-3': [[-0.56, -0.74, 'D'], [-0.66, -0.25, 'D'], [-0.66, 0.25, 'D'], [-0.56, 0.74, 'D'], [-0.22, 0, 'M'], [0, -0.42, 'M'], [0, 0.42, 'M'], [0.42, -0.72, 'F'], [0.52, 0, 'F'], [0.42, 0.72, 'F']],
    '4-4-2': [[-0.56, -0.74, 'D'], [-0.66, -0.25, 'D'], [-0.66, 0.25, 'D'], [-0.56, 0.74, 'D'], [0.02, -0.76, 'M'], [-0.1, -0.24, 'M'], [-0.1, 0.24, 'M'], [0.02, 0.76, 'M'], [0.5, -0.2, 'F'], [0.5, 0.2, 'F']],
    '3-5-2': [[-0.6, -0.5, 'D'], [-0.66, 0, 'D'], [-0.6, 0.5, 'D'], [-0.02, -0.82, 'M'], [-0.16, -0.32, 'M'], [-0.26, 0, 'M'], [-0.16, 0.32, 'M'], [-0.02, 0.82, 'M'], [0.5, -0.2, 'F'], [0.5, 0.2, 'F']] }
};

// kit: [pattern, main, second, shorts, socks]; att/mid/def out of 100
const CLUBS = [
  { id: 'tidewick', name: 'Tidewick Rovers', short: 'TID', kit: ['hoops', '#1f6f9e', '#f6f3ea', '#f6f3ea', '#1f6f9e'], att: 78, mid: 80, def: 79 },
  { id: 'kilnworth', name: 'Kilnworth Athletic', short: 'KIL', kit: ['stripes', '#c4452d', '#241a22', '#241a22', '#c4452d'], att: 84, mid: 76, def: 74 },
  { id: 'verdmoor', name: 'Verdmoor Town', short: 'VER', kit: ['halves', '#2e7d4f', '#f2c84b', '#f6f3ea', '#2e7d4f'], att: 74, mid: 79, def: 82 },
  { id: 'lanternport', name: 'Lanternport City', short: 'LAN', kit: ['sash', '#f0a63a', '#3b1f4a', '#3b1f4a', '#f0a63a'], att: 82, mid: 83, def: 77 },
  { id: 'santabrisa', name: 'Santa Brisa', short: 'SBR', kit: ['plain', '#f6f3ea', '#d8436b', '#d8436b', '#f6f3ea'], att: 87, mid: 82, def: 73 },
  { id: 'monsoon', name: 'Monsoon City', short: 'MON', kit: ['pin', '#3a2f7d', '#7fe0d0', '#3a2f7d', '#7fe0d0'], att: 80, mid: 85, def: 80 },
  { id: 'frostholm', name: 'Frostholm', short: 'FRO', kit: ['band', '#bfe3f2', '#19324f', '#19324f', '#bfe3f2'], att: 75, mid: 77, def: 86 },
  { id: 'emberhall', name: 'Emberhall United', short: 'EMB', kit: ['quarters', '#7a1f3d', '#9fd3ee', '#f6f3ea', '#7a1f3d'], att: 83, mid: 81, def: 82 },
  { id: 'oldquarry', name: 'Old Quarry', short: 'OLQ', kit: ['stripes', '#6d6a75', '#f2c84b', '#2b2a31', '#f2c84b'], att: 72, mid: 74, def: 80 },
  { id: 'zephyr', name: 'Zephyr Park', short: 'ZEP', kit: ['chevron', '#f47fa0', '#25304a', '#25304a', '#f47fa0'], att: 79, mid: 75, def: 75 },
  { id: 'nocturne', name: 'Real Nocturna', short: 'NOC', kit: ['pin', '#1b1a24', '#d9b45b', '#1b1a24', '#1b1a24'], att: 86, mid: 86, def: 84 },
  { id: 'saltmarsh', name: 'Saltmarsh Wanderers', short: 'SAL', kit: ['hoops', '#e8d9a8', '#8a4b2a', '#8a4b2a', '#e8d9a8'], att: 73, mid: 72, def: 74 }
];

const SURNAMES = ('Okelari Brandvik Tessaro Pellwick Dasgar Ruivano Oduvie Halvorn Shimaro Castrel Joravik Menkaru Lindqvar Bastiro Amberlow Kovrane Tamsuro Wexholt Idrissou Fenwarren Moravelle '
  + 'Sundarkar Eriksvane Quillaro Nakamori Dretch Belmarino Osterhagen Vellacourt Adeyomi Thornbeck Raskovin Calderane Yilmarez Popescaru Grenfold Mbekani Larkspur Ziegmar Corvetti Hallowby Santorelo Ivarson '
  + 'Dunmarrow Kesterman Oyelusa Petrakov Winterbourne Farrugio Jankowyn Rathnavel Silvarez Stormgate Umberto Vantongel Ashgrove Bjarnsen Chandraki Dellamont Eastwick Fiorante Gundarsen').split(' ');

const VENUES = [
  { id: 'night', name: 'Friday night lights', note: 'Dry and fast', drag: 0.55, bounce: 0.58 },
  { id: 'day', name: 'Saturday afternoon', note: 'Warm sun, true bounce', drag: 0.58, bounce: 0.6 },
  { id: 'rain', name: 'Cloudburst', note: 'Slick: passes skid through', drag: 0.4, bounce: 0.5, rain: true },
  { id: 'snow', name: 'First snow', note: 'Heavy going, orange ball', drag: 0.8, bounce: 0.36, snow: true },
  { id: 'cage', name: 'Rooftop cage', note: 'Walls all round, ball never goes out', drag: 0.5, bounce: 0.66, cage: true }
];

const SKILLS = {
  gentle: { name: 'Gentle', think: 0.7, err: 2.1, steal: 0.36, pace: 0.86, keep: 0.62 },
  steady: { name: 'Steady', think: 0.5, err: 1.65, steal: 0.55, pace: 0.915, keep: 0.76 },
  sharp: { name: 'Sharp', think: 0.3, err: 1.15, steal: 0.85, pace: 0.965, keep: 0.9 },
  ruthless: { name: 'Ruthless', think: 0.18, err: 0.85, steal: 1.15, pace: 1.01, keep: 1 }
};

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clubById = id => CLUBS.find(c => c.id === id);

// The same club always fields the same people.
function squad(club, size) {
  const ci = CLUBS.indexOf(club), rng = makeRng(ci * 97 + 11), nums = { 5: [1, 4, 7, 11, 9], 7: [1, 4, 5, 7, 8, 11, 9], 11: [1, 2, 5, 6, 3, 4, 8, 10, 7, 9, 11] }[size];
  const skin = ['#f3cfae', '#e3ab7f', '#c98a5b', '#9a6238', '#6b4226', '#4a2d1b'], hair = ['#1c1512', '#1c1512', '#3a2418', '#6b4423', '#b9853f', '#8c2f1c', '#d8d2c4'];
  return nums.map((num, i) => ({
    num, name: SURNAMES[(ci * 5 + num * 7) % SURNAMES.length], skin: skin[Math.floor(rng() * 6)], hair: hair[Math.floor(rng() * 7)], cut: Math.floor(rng() * 5), tall: 0.95 + rng() * 0.1,
    pace: 0.94 + rng() * 0.12, touch: 0.92 + rng() * 0.16
  }));
}
