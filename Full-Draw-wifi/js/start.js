// Which device is this? On a computer it is the game, on a phone it is the release button.
let saved = null; try { saved = sessionStorage.getItem('fulldraw-role'); } catch (e) { /* fine */ }
const tag = location.hash.slice(1), small = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 620;
if (tag === 'controller' || tag !== 'screen' && saved !== 'host' && small) { window.READY = 1; import('./pad.js').then(m => m.Pad.start()); } else import('./main.js');
