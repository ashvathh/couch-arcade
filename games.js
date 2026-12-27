// Every game on the site: its address, its folder, and how its phones talk.
//   link   - the four games with js/link.js (state broadcast from laptop to phones)
//   arena  - Motion Arena (messages addressed to one phone)
module.exports = [
  { slug: 'floodlit', dir: 'floodlit', wire: 'link' },
  { slug: 'windup-derby', dir: 'windup-derby', wire: 'link' },
  { slug: 'tramline-tennis', dir: 'tramline-tennis', wire: 'link' },
  { slug: 'full-draw', dir: 'Full-Draw-wifi', wire: 'link' },
  { slug: 'motion-arena', file: 'Motion-Arena (5).html', wire: 'arena' },
];
