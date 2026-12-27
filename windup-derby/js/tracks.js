// Track layouts. pts are [x, z, height]; at/lat place things along the lap
// (at = fraction of the lap 0..1, lat = metres right of the centre line).
// haz: something that crosses the road. grip below 1 is slippery, grav below 1 is floaty.
const TRACKS = [
  {
    id: 'coast', name: 'Marmalade Coast', level: 'Gentle bends, sea air',
    laps: 3, hw: 10, root: 57, tempo: 124,
    pts: [[-150, 40, 2], [-150, -40, 3], [-118, -104, 6], [-48, -118, 9], [10, -84, 8], [62, -92, 6], [128, -78, 4],
      [152, -18, 3], [118, 34, 3], [58, 30, 5], [30, 70, 6], [58, 116, 4], [28, 158, 3], [-44, 152, 2], [-74, 104, 2], [-118, 98, 2]],
    pads: [[0.12, 3], [0.40, -4], [0.655, 4], [0.86, 0]],
    ramps: [[0.255, 0], [0.80, 3]],
    haz: [{ at: 0.47, amp: 9, period: 5.2, r: 2.2 }],
    crates: [0.09, 0.335, 0.58, 0.84],
    pal: {
      skyTop: '#2f9fd6', skyLow: '#ffe9bd', fog: '#f7e2bd', fogNear: 130, fogFar: 520, sun: '#fff0cf', sunPow: 1.15, amb: 0.75,
      ground: ['#e9b45a', '#8fb545', '#5e9a3c'], road: '#d9774a', roadLine: '#fff3d6', curb: ['#e23d28', '#fff3d6'], card: '#f28a1d'
    }
  },
  {
    id: 'canyon', name: 'Cuckoo Canyon', level: 'Tight turns, big climbs',
    laps: 3, hw: 9.5, root: 50, tempo: 132,
    pts: [[-20, 150, 2], [-96, 140, 4], [-150, 96, 9], [-140, 34, 14], [-82, 14, 17], [-74, -36, 18], [-122, -76, 16], [-108, -134, 11],
      [-42, -146, 7], [6, -104, 5], [2, -44, 6], [42, -14, 8], [90, -48, 9], [100, -112, 7], [156, -118, 4], [176, -58, 3],
      [150, 14, 3], [92, 46, 3], [112, 100, 2], [62, 140, 2]],
    pads: [[0.07, -3], [0.36, 3], [0.52, 0], [0.76, -4]],
    ramps: [[0.215, 0], [0.70, 2]],
    haz: [{ at: 0.40, amp: 9, period: 4.2, r: 2.4 }, { at: 0.94, amp: 9, period: 4.8, r: 2.4 }],
    crates: [0.055, 0.30, 0.545, 0.80],
    pal: {
      skyTop: '#3c2a5e', skyLow: '#ff9d5c', fog: '#e88a5c', fogNear: 110, fogFar: 460, sun: '#ffc38a', sunPow: 1.2, amb: 0.62,
      ground: ['#b5502f', '#8d3a2b', '#d98242'], road: '#5b4a63', roadLine: '#ffd37a', curb: ['#0d7c7c', '#ffe3b0'], card: '#b5502f'
    }
  },
  {
    id: 'frost', name: 'Frostlight Fair', level: 'Fast, icy, after dark',
    laps: 3, hw: 10, root: 52, tempo: 140,
    pts: [[-10, -150, 3], [72, -148, 5], [138, -112, 8], [150, -46, 9], [104, -8, 7], [48, -30, 5], [0, -8, 4], [14, 46, 5],
      [80, 58, 7], [128, 92, 8], [110, 148, 6], [44, 160, 4], [-22, 128, 3], [-78, 146, 3], [-140, 122, 5], [-152, 58, 8],
      [-104, 22, 9], [-84, -28, 8], [-132, -66, 5], [-128, -124, 3], [-76, -154, 2]],
    pads: [[0.06, 0], [0.31, -4], [0.50, 4], [0.665, 0], [0.90, 3]],
    ramps: [[0.16, 0], [0.55, -2]], grip: 0.55,
    haz: [{ at: 0.42, amp: 9, period: 5.6, r: 2.5 }],
    crates: [0.04, 0.27, 0.485, 0.745],
    pal: {
      skyTop: '#0b1238', skyLow: '#3f6aa8', fog: '#2b4a80', fogNear: 90, fogFar: 430, sun: '#bcd4ff', sunPow: 0.75, amb: 0.8,
      ground: ['#dfeaf7', '#b9cfe8', '#f7fbff'], road: '#3f5f95', roadLine: '#eaf6ff', curb: ['#ff5d73', '#ffffff'], card: '#27508f'
    }
  },
  {
    id: 'toybox', name: 'Toybox Town', level: 'Short, square, crowded',
    laps: 4, hw: 9.5, root: 60, tempo: 138,
    pts: [[-140, 10, 2], [-136, -84, 2], [-66, -112, 3], [-8, -66, 5], [52, -112, 4], [130, -104, 2], [152, -34, 2], [92, 0, 3],
      [92, 58, 4], [146, 104, 3], [84, 148, 2], [6, 96, 4], [-52, 62, 5], [-70, 124, 3], [-134, 124, 2]],
    pads: [[0.06, 0], [0.30, 4], [0.58, -4], [0.90, 3]],
    ramps: [[0.42, 0]],
    haz: [{ at: 0.215, amp: 13, period: 6.4, r: 2.6 }, { at: 0.72, amp: 13, period: 5.6, r: 2.6 }],
    crates: [0.04, 0.265, 0.52, 0.79],
    pal: {
      skyTop: '#5ab4e8', skyLow: '#ffe3ef', fog: '#fbe3ea', fogNear: 130, fogFar: 500, sun: '#fff6e0', sunPow: 1.1, amb: 0.82,
      ground: ['#f3c98b', '#e9b56f', '#f7dbaf'], road: '#4d78c4', roadLine: '#ffffff', curb: ['#f5b21a', '#ffffff'], card: '#4d78c4'
    }
  },
  {
    id: 'marsh', name: 'Lantern Marsh', level: 'Dark water, blind bends',
    laps: 3, hw: 9.5, root: 53, tempo: 118,
    pts: [[-176, 16, 2], [-164, -64, 2], [-112, -114, 4], [-50, -92, 6], [-28, -32, 6], [18, 8, 4], [66, -20, 3], [74, -84, 4], [120, -132, 6],
      [176, -98, 7], [178, -24, 5], [142, 42, 3], [80, 60, 2], [56, 116, 3], [-4, 144, 5], [-58, 104, 5], [-72, 46, 3], [-122, 62, 2]],
    pads: [[0.05, 0], [0.245, 3], [0.53, -4], [0.70, 0]],
    ramps: [[0.125, 2], [0.60, 0]],
    haz: [{ at: 0.345, amp: 9, period: 5.0, r: 2.2 }, { at: 0.83, amp: 9, period: 4.4, r: 2.2 }],
    crates: [0.03, 0.29, 0.49, 0.76],
    pal: {
      skyTop: '#0c1f2c', skyLow: '#2f7f78', fog: '#1f5a58', fogNear: 60, fogFar: 330, sun: '#c8ffe6', sunPow: 0.6, amb: 0.85,
      ground: ['#2f6b46', '#1f4f3f', '#3f8a52'], road: '#8a6242', roadLine: '#ffe08a', curb: ['#ffcf4a', '#3a2a22'], card: '#1f6a5c'
    }
  },
  {
    id: 'picnic', name: 'Crumbcake Common', level: 'One bend after another',
    laps: 3, hw: 10, root: 55, tempo: 128,
    pts: Array.from({ length: 20 }, (_, i) => {
      const a = i / 20 * Math.PI * 2 + Math.PI, r = 128 + 36 * Math.sin(a * 4 + 1.57);
      return [Math.cos(a) * r * 1.12, Math.sin(a) * r, 4 + 3 * Math.sin(a * 3)];
    }),
    pads: [[0.12, 4], [0.37, -4], [0.62, 4], [0.87, -4]],
    ramps: [[0.25, 0], [0.75, 0]],
    haz: [{ at: 0.31, amp: 9, period: 4.8, r: 2.4 }, { at: 0.81, amp: 9, period: 4.0, r: 2.4 }],
    crates: [0.05, 0.30, 0.55, 0.80],
    pal: {
      skyTop: '#4aa7e0', skyLow: '#fff2cf', fog: '#eef3d2', fogNear: 130, fogFar: 520, sun: '#fff3cf', sunPow: 1.15, amb: 0.78,
      ground: ['#6fb544', '#58a03a', '#92cc56'], road: '#f0dcb4', roadLine: '#d8262f', curb: ['#d8262f', '#ffffff'], card: '#58a03a'
    }
  },
  {
    id: 'moon', name: 'Tin Moon', level: 'Low gravity, long jumps',
    laps: 3, hw: 11, root: 48, tempo: 112, grav: 0.42,
    pts: [[-184, 0, 3], [-146, -112, 7], [-36, -154, 10], [80, -142, 8], [174, -100, 5], [192, -8, 4], [132, 52, 6], [58, 22, 9],
      [-10, -30, 11], [-72, 0, 9], [-72, 74, 6], [-112, 126, 4], [-174, 92, 3]],
    pads: [[0.10, 0], [0.335, 3], [0.60, -4], [0.945, 0]],
    ramps: [[0.17, 0], [0.38, 2], [0.665, 0]],
    haz: [{ at: 0.51, amp: 10, period: 6.0, r: 2.8 }],
    crates: [0.06, 0.29, 0.555, 0.82],
    pal: {
      skyTop: '#05060f', skyLow: '#2a2350', fog: '#1c1838', fogNear: 150, fogFar: 560, sun: '#fff8e6', sunPow: 1.25, amb: 0.5,
      ground: ['#a9a4b8', '#837d99', '#cdc8d8'], road: '#3b3566', roadLine: '#8ff0ff', curb: ['#8ff0ff', '#4a3f8f'], card: '#4a3f8f'
    }
  },
  {
    id: 'foundry', name: 'Thunder Foundry', level: 'Long, hot, no mercy',
    laps: 3, hw: 9.5, root: 45, tempo: 146,
    pts: [[-162, -60, 4], [-92, -134, 6], [0, -146, 8], [92, -134, 9], [164, -80, 7], [170, 12, 5], [132, 92, 3], [50, 122, 3],
      [-20, 90, 5], [-8, 30, 7], [54, 6, 9], [58, -54, 10], [0, -84, 9], [-62, -50, 7], [-72, 22, 5], [-92, 94, 3], [-154, 84, 2], [-180, 12, 3]],
    pads: [[0.09, -3], [0.27, 4], [0.45, 0], [0.80, 0]],
    ramps: [[0.20, 0], [0.735, 0]],
    haz: [{ at: 0.155, amp: 9, period: 3.8, r: 2.5 }, { at: 0.55, amp: 9, period: 4.4, r: 2.5 }, { at: 0.90, amp: 9, period: 4.0, r: 2.5 }],
    crates: [0.05, 0.33, 0.60, 0.845],
    pal: {
      skyTop: '#1a0f16', skyLow: '#a83a1c', fog: '#5c2418', fogNear: 80, fogFar: 400, sun: '#ffb27a', sunPow: 0.95, amb: 0.7,
      ground: ['#4a3a3c', '#372a2f', '#5e4a48'], road: '#7c7f8c', roadLine: '#ffb21a', curb: ['#ffb21a', '#1d1a20'], card: '#a83a1c'
    }
  }
];

const CUPS = [
  { id: 'brass', name: 'Brass Cup', tracks: ['coast', 'toybox', 'picnic', 'canyon'] },
  { id: 'chrome', name: 'Chrome Cup', tracks: ['marsh', 'frost', 'moon', 'foundry'] },
  { id: 'tour', name: 'Whole Toyshop', tracks: ['coast', 'toybox', 'picnic', 'canyon', 'marsh', 'frost', 'moon', 'foundry'] }
];

const trackById = id => TRACKS.find(t => t.id === id);

// The same track flipped left to right.
function mirrored(t) {
  const flip = a => a.map(([at, lat]) => [at, -lat]);
  return { ...t, mirror: true, pts: t.pts.map(p => [-p[0], p[1], p[2]]), pads: flip(t.pads), ramps: flip(t.ramps) };
}
