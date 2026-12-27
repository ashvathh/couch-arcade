// Finds people in camera frames, away from the game's own thread.
// Frames come in, joint positions go out, and nothing is stored or sent anywhere.

var exports = {}, module = { exports };
importScripts('../vendor/vision.js');
const vision = Object.keys(module.exports).length ? module.exports : exports;
let finder = null, last = 0;

async function open(people) {
  const files = { wasmLoaderPath: new URL('../vendor/vision_wasm.js', self.location.href).href, wasmBinaryPath: new URL('../vendor/vision_wasm.wasm', self.location.href).href };
  const reply = await fetch(new URL('../vendor/pose.bin', self.location.href));
  if (!reply.ok) throw new Error('model ' + reply.status);
  const model = new Uint8Array(await reply.arrayBuffer());
  const make = delegate => vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: model.slice(), delegate },
    runningMode: 'VIDEO', numPoses: people, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.4
  });
  if (finder) { finder.close(); finder = null; }
  let how = 'GPU';
  try { finder = await make('GPU'); } catch (e) { how = 'CPU'; finder = await make('CPU'); }
  postMessage({ ready: true, how });
}

// Shoulders, elbows, wrists, hips and nose are all the game needs.
const KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24];

onmessage = async e => {
  const d = e.data;
  try {
    if (d.open) { await open(d.open); return; }
    if (d.frame) {
      if (!finder) { d.frame.close(); postMessage({ idle: true }); return; }
      const t0 = performance.now(), t = Math.max(last + 1, Math.round(d.at));
      last = t;
      const r = finder.detectForVideo(d.frame, t);
      d.frame.close();
      const people = r.landmarks.map(L => KEEP.map(i => [L[i].x, L[i].y, L[i].visibility === undefined ? 1 : L[i].visibility]));
      if (r.close) r.close();
      postMessage({ people, at: d.at, cost: performance.now() - t0 });
    }
  } catch (x) {
    if (d.frame) { try { d.frame.close(); } catch (q) { /* already gone */ } }
    postMessage({ error: String(x && x.message || x) });
  }
};
