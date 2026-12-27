// Runs before each game. Gives this laptop a room code, draws the code its phones
// scan, and points the game's own connection at that room.
{
  const { game, wire } = document.currentScript.dataset;
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ', rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(v => letters[v % 24]).join('');
  const slot = `online-${game}`, asked = (new URLSearchParams(location.search).get('room') || '').toUpperCase(), padRoom = /^[A-Z]{4}$/.test(asked) ? asked : '';

  // Kept for this tab, so a reload keeps the phones that are already connected.
  let mine = null;
  try { mine = JSON.parse(sessionStorage.getItem(slot)); } catch (e) { /* private window */ }
  if (!mine || !/^[A-Z]{4}$/.test(mine.room) || !mine.key) mine = { room: rand(4), key: rand(20) };
  const keep = () => { try { sessionStorage.setItem(slot, JSON.stringify(mine)); } catch (e) { /* fine */ } };
  keep();

  const url = `${location.origin}/${game}/${mine.room}`, q = qrcode(0, 'M');
  q.addData(url);
  q.make();
  const info = { pad: url, url, qr: q.createSvgTag({ cellSize: 8, margin: 0, scalable: true }) };
  if (wire === 'arena') window.ARENA_WIFI = info; else window.LOCAL = info;

  const Real = window.WebSocket;
  // Stands in for a connection that should not be made. The games treat it as "not connected".
  const nothing = () => ({ readyState: 3, send() {}, close() {} });
  let moved = false;

  function banner(text) {
    const b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'position:fixed;z-index:9999;top:12px;left:50%;transform:translateX(-50%);padding:12px 20px;border:0;border-radius:10px;background:#fff;color:#16181d;font:600 16px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 20px #0006';
    b.onclick = () => location.reload();
    document.body.append(b);
  }

  function open(address) {
    const to = new URL(address, location.href);
    if (to.pathname !== '/ws') return new Real(address);
    const role = to.searchParams.get('role') === 'pad' ? 'pad' : 'host';
    if (moved || (role === 'pad' && !padRoom)) return nothing();
    const ws = new Real(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/${game}/ws?role=${role}&room=${role === 'pad' ? padRoom : mine.room}${role === 'pad' ? '' : `&key=${mine.key}`}`);
    if (role === 'host') ws.addEventListener('message', e => {
      if (e.data === '{"bye":1}') { moved = true; e.stopImmediatePropagation(); banner('This game is open in another tab. Click to play here instead.'); }
      else if (e.data === '{"taken":1}') { moved = true; e.stopImmediatePropagation(); mine = { room: rand(4), key: rand(20) }; keep(); location.reload(); }
    });
    return ws;
  }
  window.WebSocket = new Proxy(Real, { construct: (T, [address]) => open(address) });

  // A phone can also type the code, or change it if the laptop has a new one.
  addEventListener('DOMContentLoaded', () => {
    const spot = document.getElementById('hosts');
    if (!spot) return;
    const f = document.createElement('form');
    f.innerHTML = '<label for="roomCode" style="display:block;font-size:17px;margin-bottom:8px">Code at the end of the address on your laptop</label><div style="display:flex;gap:10px"><input id="roomCode" maxlength="4" required pattern="[A-Za-z]{4}" autocomplete="off" autocapitalize="characters" spellcheck="false" style="width:5.2em;min-width:0;padding:10px 12px;border:0;border-radius:10px;background:#fff;color:#16181d;font:700 26px ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;user-select:text;-webkit-user-select:text;touch-action:auto"><button style="padding:10px 22px">Join</button></div>';
    f.elements[0].value = padRoom;
    f.addEventListener('submit', e => { e.preventDefault(); location.href = `/${game}/${f.elements[0].value.toUpperCase()}`; });
    spot.before(f);
  });
}
