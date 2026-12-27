// Every way to play. how: [what, with a camera, with a mouse]
const LEN = { k: 'length', n: 'Length', d: 'normal', v: [['quick', 'Short'], ['normal', 'Normal'], ['long', 'Long']] }, LEVEL = { k: 'level', n: 'Level', d: 'easy', v: [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] };
const AIM = ['Aim', 'Point your bow hand at the target', 'Move the mouse'], DRAW = ['Draw', 'Pull your other hand back to your cheek', 'Hold the mouse button'], LET = ['Release', 'Press the button on your phone', 'Let go of the button'];
// Seconds for one arrow on each level. People who know the game take 4 to 10.
export const PACE = { easy: 18, medium: 14, hard: 10 }, PACED = ['range', 'duel', 'fruit', 'trail', 'long', 'ropes', 'bells', 'mix', 'grid', 'last', 'copy', 'duel2', 'open'];
export const MODES = [
  { id: 'range', n: 'Target Range', f: 'modes', c: 'Range', d: 'Ten rings, three arrows an end, and the wind.', opts: [LEVEL, { k: 'dist', n: 'Distance', d: '18', v: [['18', '18 metres'], ['30', '30 metres'], ['50', '50 metres'], ['70', '70 metres']] }, LEN], how: [AIM, DRAW, LET, ['Wind', 'It pushes arrows sideways. Aim a little into it', 'It pushes arrows sideways. Aim a little into it']] },
  { id: 'duel', n: 'Duel', f: 'modes', c: 'Range', x: { mode: 'duel' }, d: 'Three arrows each. Best end takes the set, first to six wins.', opts: [LEVEL, { k: 'dist', n: 'Distance', d: '30', v: [['18', '18 metres'], ['30', '30 metres'], ['50', '50 metres'], ['70', '70 metres']] }], how: [AIM, DRAW, LET, ['Win', 'Two points for the best end, one each if level', 'Two points for the best end, one each if level']] },
  { id: 'balloons', n: 'Balloon Drift', f: 'modes', c: 'Balloons', d: 'Sixty seconds of balloons. Leave the dark ones.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Score', 'Gold is 50. Dark ones take points away', 'Gold is 50. Dark ones take points away']] },
  { id: 'gallery', n: 'Fair Gallery', f: 'modes', c: 'Gallery', d: 'Ducks, pop-ups and spinning plates.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Streak', 'Four hits in a row doubles your points', 'Four hits in a row doubles your points']] },
  { id: 'discs', n: 'Sky Discs', f: 'modes', c: 'Discs', d: 'Discs fly across the hills. Aim ahead of them.', opts: [LEVEL, LEN], how: [AIM, DRAW, LET, ['Lead', 'Aim where the disc is going', 'Aim where the disc is going']] },
  { id: 'gate', n: 'Hold the Gate', f: 'modes', c: 'Gate', d: 'Wooden knights roll at the castle in waves.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Survive', 'Shields block the body, so aim for the head', 'Shields block the body, so aim for the head']] },
  { id: 'lanterns', n: 'Lantern Night', f: 'modes', c: 'Lanterns', d: 'Light floating lanterns with burning arrows.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Time', 'Every lantern you light adds time', 'Every lantern you light adds time']] },
  { id: 'fruit', n: 'Scarecrow Shot', f: 'modes', c: 'Fruit', d: 'Hit the fruit, not the scarecrow.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Careful', 'Three hearts. The scarecrow costs one', 'Three hearts. The scarecrow costs one']] },
  { id: 'trail', n: 'Forest Trail', f: 'modes', c: 'Trail3D', d: 'Eight foam animals along a path in the woods.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Score', 'The spot behind the shoulder is worth 12', 'The spot behind the shoulder is worth 12']] },
  { id: 'long', n: 'Long Shot', f: 'modes', c: 'Long', d: 'Every hit moves the target farther away.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Distance', 'Three misses and it is over', 'Three misses and it is over']] },
  { id: 'ropes', n: 'Cut the Rope', f: 'modes', c: 'Ropes', d: 'Drop swinging crates into a moving cart.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Timing', 'Cut when the crate is over the cart', 'Cut when the crate is over the cart']] },
  { id: 'bells', n: 'Bell Song', f: 'modes', c: 'Bells', d: 'Listen, remember, and ring it back.', opts: [LEVEL], how: [AIM, DRAW, LET, ['Order', 'Ring the bells in the order they played', 'Ring the bells in the order they played']] },
];
export const PARTY = [
  { id: 'mix', n: 'Party Mix', d: 'A new game every round. Everyone shoots, points add up.', min: 2, max: 8, kind: 'mix', opts: [{ k: 'rounds', n: 'Rounds', d: '3', v: [['3', '3 rounds'], ['5', '5 rounds'], ['7', '7 rounds']] }, LEVEL] },
  { id: 'battle', n: 'Balloon Battle', f: 'modes', c: 'Balloons', d: 'Two archers at once, side by side. Pop your own colour.', min: 2, max: 2, kind: 'both', opts: [LEVEL] },
  { id: 'grid', n: 'Three in a Row', f: 'group', c: 'Grid', d: 'Two sides claim squares. A shot in the middle steals one.', min: 2, max: 8, kind: 'group', opts: [LEVEL, LEN] },
  { id: 'last', n: 'Last Archer', f: 'group', c: 'Last', d: 'The ring shrinks every round. Miss it and lose a life.', min: 2, max: 8, kind: 'group', opts: [LEVEL] },
  { id: 'copy', n: 'Follow My Shot', f: 'group', c: 'Copy', d: 'Hit something. Everyone else has to hit it too.', min: 2, max: 8, kind: 'group', opts: [LEVEL] },
  { id: 'duel2', n: 'Range Duel', f: 'modes', c: 'Range', x: { mode: 'duel' }, d: 'Two archers, three arrows each, first to six set points.', min: 2, max: 2, kind: 'group', opts: [LEVEL, { k: 'dist', n: 'Distance', d: '30', v: [['18', '18 metres'], ['30', '30 metres'], ['50', '50 metres']] }] },
  { id: 'open', n: 'Range Open', f: 'modes', c: 'Range', d: 'Everyone shoots the same ends. Highest total wins.', min: 2, max: 8, kind: 'group', opts: [LEVEL, { k: 'dist', n: 'Distance', d: '18', v: [['18', '18 metres'], ['30', '30 metres'], ['50', '50 metres'], ['70', '70 metres']] }, LEN] },
  { id: 'turns', n: 'Pick a Game', d: 'Any solo game, one after another. Best score wins.', min: 2, max: 8, kind: 'turns', opts: [{ k: 'mode', n: 'Game', d: 'gallery', v: MODES.filter(m => m.id !== 'duel' && m.id !== 'range').map(m => [m.id, m.n]) }, LEVEL] },
];
export const MIX = ['balloons', 'gallery', 'gate', 'lanterns', 'discs', 'ropes', 'range', 'fruit', 'bells', 'long'];
