// node test/rooms.js [address]   Checks that rooms are separate and phones reach the right laptop.
const { WebSocket } = require('ws'), assert = require('assert');
const base = process.argv[2] || 'http://localhost:3000', ws = base.replace(/^http/, 'ws');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function dial(game, q, origin = base) {
  const s = new WebSocket(`${ws}/${game}/ws?${q}`, { origin }), got = s.got = [];
  s.on('message', d => got.push(JSON.parse(d)));
  await new Promise((ok, no) => { s.on('open', ok); s.on('error', no); });
  s.say = o => s.send(JSON.stringify(o));
  await wait(60);
  return s;
}
(async () => {
  const lag = 400;
  const a = await dial('floodlit', 'role=host&room=AAAA&key=1'), b = await dial('floodlit', 'role=host&room=BBBB&key=2'), other = await dial('windup-derby', 'role=host&room=AAAA&key=3');
  const p = await dial('floodlit', 'role=pad&room=AAAA'), p2 = await dial('floodlit', 'role=pad&room=AAAA');
  p.say({ t: 1 }); await wait(lag);
  assert.equal(a.got.length, 1); assert.deepEqual(a.got[0].q, { t: 1 }); assert.equal(b.got.length, 0); assert.equal(other.got.length, 0);
  const id = a.got[0].id;
  a.say({ v: { phase: 'menu', pads: { [id]: { hello: 1 } } } }); await wait(lag);
  assert.deepEqual(p.got.at(-1), { v: { phase: 'menu', pads: { [id]: { hello: 1 } } }, you: id });
  assert.deepEqual(p2.got.at(-1).v.pads, {});
  const thief = await dial('floodlit', 'role=host&room=AAAA&key=9').catch(() => null); await wait(lag);
  assert.deepEqual(thief.got, [{ taken: 1 }]); assert.equal(a.readyState, 1);
  const again = await dial('floodlit', 'role=host&room=AAAA&key=1'); await wait(lag);
  assert.deepEqual(a.got.at(-1), { bye: 1 }); p.say({ t: 2 }); await wait(lag); assert.equal(again.got.at(-1).q.t, 2);
  p.close(); await wait(lag); assert.deepEqual(again.got.at(-1), { gone: id });
  again.close(); await wait(lag); assert.equal(p2.got.at(-1).v, null);
  const mp = await dial('motion-arena', 'role=pad&room=CCCC'); assert.equal(mp.got.at(-1).k, 'nohost');
  const mh = await dial('motion-arena', 'role=host&room=CCCC&key=1'); await wait(lag);
  assert.equal(mh.got[0].m.k, 'in'); mh.say({ id: mh.got[0].id, m: { k: 'you', player: 0 } }); await wait(lag); assert.equal(mp.got.at(-1).k, 'you');
  await assert.rejects(dial('floodlit', 'role=pad&room=AAAA', 'https://elsewhere.example'));
  await assert.rejects(dial('floodlit', 'role=pad&room=nope!'));
  console.log('All room checks passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
