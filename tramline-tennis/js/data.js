// People, places and options. Everyone and everywhere here is invented.

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const el = id => document.getElementById(id);

// Stats run -1..1 around an average tour player. hand: 1 right, -1 left.
const CAST = [
  { id: 'mira', name: 'Mira Solano', short: 'Solano', style: 'All-court', power: 0.1, spin: 0.1, speed: 0.2, control: 0.2, hand: 1, size: 0.96,
    skin: '#c98d63', hair: '#2a1712', cut: 'pony', shirt: '#ff5a3c', trim: '#ffd9a0', short: 'Solano', shorts: '#ffffff', skirt: true, band: '#ffffff' },
  { id: 'tobi', name: 'Tobi Lindgren', short: 'Lindgren', style: 'Big server', power: 0.8, spin: -0.3, speed: -0.4, control: -0.1, hand: 1, size: 1.06,
    skin: '#eab994', hair: '#d9b45c', cut: 'short', shirt: '#1f4fd1', trim: '#ffffff', shorts: '#101b3b', skirt: false, band: null },
  { id: 'anaya', name: 'Anaya Dutt', short: 'Dutt', style: 'Counter-puncher', power: -0.3, spin: 0.2, speed: 0.8, control: 0.4, hand: 1, size: 0.94,
    skin: '#a76b43', hair: '#120c0b', cut: 'bun', shirt: '#ffc21a', trim: '#7a1fa2', shorts: '#7a1fa2', skirt: true, band: '#7a1fa2' },
  { id: 'kofi', name: 'Kofi Barden', short: 'Barden', style: 'Heavy topspin', power: 0.4, spin: 0.8, speed: 0.1, control: -0.2, hand: 1, size: 1.03,
    skin: '#5d3a26', hair: '#0e0a09', cut: 'curly', shirt: '#19b28a', trim: '#0b2f2a', shorts: '#0b2f2a', skirt: false, band: '#ffffff' },
  { id: 'hana', name: 'Hana Ishiro', short: 'Ishiro', style: 'Touch and angles', power: -0.2, spin: 0.1, speed: 0.3, control: 0.8, hand: -1, size: 0.93,
    skin: '#efc6a4', hair: '#1b1416', cut: 'bob', shirt: '#ffffff', trim: '#ff3d7f', shorts: '#ff3d7f', skirt: true, band: null },
  { id: 'luca', name: 'Luca Fenn', short: 'Fenn', style: 'Left-handed attacker', power: 0.5, spin: 0.4, speed: 0.1, control: 0.0, hand: -1, size: 1.02,
    skin: '#dca27a', hair: '#5b3320', cut: 'cap', shirt: '#16161d', trim: '#b6f23c', shorts: '#e9ebef', skirt: false, band: null }
];

// e: how high it bounces. mu: how much the court grabs the ball and slows it.
const VENUES = [
  { id: 'harbour', name: 'Harbour Court', kind: 'Hard court', tip: 'Medium pace and an even, honest bounce.', e: 0.755, mu: 0.62, step: 'squeak' },
  { id: 'cypress', name: 'Cypress Garden', kind: 'Clay', tip: 'Slow and high. Topspin jumps, rallies run long.', e: 0.80, mu: 0.80, step: 'slide' },
  { id: 'lawn', name: 'Orchard Lawn', kind: 'Grass', tip: 'Fast and low. Serves and slices skid through.', e: 0.70, mu: 0.45, step: 'soft' },
  { id: 'skyline', name: 'Skyline Roof', kind: 'Night hard court', tip: 'Quick surface under the lights.', e: 0.745, mu: 0.54, step: 'squeak' }
];

const LEVELS = [
  { name: 'Club', pace: 0.70, run: 0.84, react: 0.32, err: 1.7, wit: 0.25, first: 0.72 },
  { name: 'County', pace: 0.84, run: 0.92, react: 0.25, err: 1.22, wit: 0.5, first: 0.82 },
  { name: 'Tour', pace: 0.96, run: 1.0, react: 0.19, err: 0.92, wit: 0.75, first: 0.92 },
  { name: 'Champion', pace: 1.08, run: 1.06, react: 0.14, err: 0.68, wit: 0.95, first: 1.0 }
];

const FORMATS = [
  { name: 'Tiebreak to 7', tb: true, games: 0, sets: 1 },
  { name: 'Short set, first to 4', games: 4, sets: 1 },
  { name: 'One full set', games: 6, sets: 1 },
  { name: 'Best of three sets', games: 6, sets: 2 }
];

const KINDS = ['topspin', 'flat', 'slice', 'lob', 'drop'];
