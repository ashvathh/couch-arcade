// Bits shared by the laptop screen and the phone controller.

const PLAYER_COLOURS = ['#ff5a45', '#3fa7ff', '#ffc928', '#54d06a'];

const ICONS = {
  coil: '<path d="M14 50h36M16 42l32-6M16 32l32-6M16 22l32-6" stroke="#8ff0e0" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M14 12h36" stroke="#f0c25a" stroke-width="7" stroke-linecap="round"/>',
  oil: '<path d="M18 28h28v26H18z" fill="#e23d28"/><path d="M24 28l4-12h8l4 12z" fill="#f0c25a"/><path d="M36 17l18-8" stroke="#f0c25a" stroke-width="5" stroke-linecap="round"/><path d="M32 34c5 6 7 9 7 12a7 7 0 0 1-14 0c0-3 2-6 7-12z" fill="#1d2433"/>',
  cork: '<path d="M8 40l26-18 9 13-26 18z" fill="#0d7c7c"/><path d="M36 20l9-6 9 13-9 6z" fill="#d79a55"/><path d="M52 10l5-4M57 18l6-1M46 6l1-5" stroke="#ffc928" stroke-width="4" stroke-linecap="round"/>',
  bubble: '<circle cx="32" cy="32" r="22" fill="#9fe8ff" fill-opacity=".35" stroke="#c9f4ff" stroke-width="4"/><path d="M20 27a14 14 0 0 1 9-9" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>',
  magnet: '<path d="M14 12v22a18 18 0 0 0 36 0V12H39v22a7 7 0 0 1-14 0V12z" fill="#e23d28"/><path d="M14 12h11v9H14zM39 12h11v9H39z" fill="#fff3d6"/>',
  bell: '<circle cx="20" cy="16" r="9" fill="#f0c25a"/><circle cx="44" cy="16" r="9" fill="#f0c25a"/><circle cx="32" cy="36" r="20" fill="#e23d28"/><circle cx="32" cy="36" r="14" fill="#fff3d6"/><path d="M32 27v10l7 4" stroke="#1d2433" stroke-width="4" stroke-linecap="round" fill="none"/>'
};
const icon = n => ICONS[n] ? `<svg viewBox="0 0 64 64" aria-hidden="true">${ICONS[n]}</svg>` : '';

const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
const clock = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
const el = id => document.getElementById(id);
