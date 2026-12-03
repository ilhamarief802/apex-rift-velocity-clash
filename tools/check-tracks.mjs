// Design-time validator: reports the tightest pinch of each circuit so the control points can be
// fixed before any renderer work depends on them. Not shipped to the browser.
import { TRACKS, buildTrack } from '../game/src/track.js';

for (const def of TRACKS) {
  const track = buildTrack(def);
  const n = track.count;
  let worst = { d: Infinity };
  for (let i = 0; i < n; i += 2) {
    for (let j = i + 60; j < n - 60; j += 2) {
      const a = track.samples[i];
      const b = track.samples[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < worst.d) worst = { d, i, j, a, b };
    }
  }
  const clearance = worst.d - def.width;
  console.log(
    `${def.id.padEnd(9)} len ${String(track.length).padStart(5)} samples ${String(n).padStart(5)} ` +
    `pinch ${worst.d.toFixed(0).padStart(4)} @ ${String(worst.i).padStart(4)}/${String(worst.j).padStart(4)} ` +
    `(${worst.a.x.toFixed(0)},${worst.a.y.toFixed(0)}) (${worst.b.x.toFixed(0)},${worst.b.y.toFixed(0)}) ` +
    `width ${def.width} clearance ${clearance.toFixed(0)} ${clearance > def.width * 0.35 ? 'OK' : 'PINCHED'}`,
  );
}
