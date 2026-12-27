# Couch Arcade

Five games on one website. Open a game on a laptop, scan its code, and the phone becomes the controller.

| Address | Folder |
| --- | --- |
| `/floodlit/` | `floodlit` |
| `/windup-derby/` | `windup-derby` |
| `/tramline-tennis/` | `tramline-tennis` |
| `/full-draw/` | `Full-Draw-wifi` |
| `/motion-arena/` | `Motion-Arena (5).html` |

## Try it here

    npm install
    npm run play

Then open http://localhost:3000. Phones need https for motion, so test those on the Render address
(or use each game's own `node server.js` on your Wi-Fi, which still works as before).

## How it fits together

- `build.js` copies the games into `dist/` and adds `web/online.js` to each page. The game folders are never changed.
- `web/online.js` gives each laptop tab a four-letter code. Phones open `/<game>/<code>`.
- `server.js` serves `dist/` and passes messages between a laptop and the phones with its code.
- `web/arena-pad.html` is the phone page for Motion Arena.
- `node test/rooms.js [address]` checks the phone link on a running site.

To swap in a newer Motion Arena, put the file here and update its name in `games.js`.

## On Render

`render.yaml` holds the settings. Push this folder to GitHub, then in Render choose New > Blueprint and pick the repository.
Every push after that redeploys. On the free plan the site sleeps after 15 quiet minutes, and the next visit takes about a minute to wake it.
