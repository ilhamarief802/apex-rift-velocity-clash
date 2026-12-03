// Computes a circuit's reference lap: the fastest a given car could lap it if it hit every apex,
// from the corner limits propagated backwards for braking and forwards for acceleration. This is the
// number track par values are set from, so a medal means something measured rather than guessed.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createCar, baseSpec, cornerSpeedAt } from '../game/src/physics.js';
import { findModel } from '../game/src/vehicle.js';

export function referenceLap(track, carId) {
  const car = createCar(baseSpec(findModel(carId)), { x: 0, y: 0, heading: 0 });
  const n = track.count;
  const ds = track.length / n;
  const v = new Float64Array(n);

  // Cap every sample by the corner it is on.
  for (let i = 0; i < n; i += 1) v[i] = Math.min(car.topSpeed, cornerSpeedAt(car, track.samples[i]));

  // Backward pass: no sample may be entered faster than the next one allows after braking.
  const decel = car.brakeForce * 0.9;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let k = n - 1; k >= 0; k -= 1) {
      const next = v[(k + 1) % n];
      const allowed = Math.sqrt(next * next + 2 * decel * ds);
      if (v[k] > allowed) v[k] = allowed;
    }
  }
  // Forward pass: no sample may be faster than the throttle can reach from the one before.
  const accel = car.accel * 0.95;
  for (let pass = 0; pass < 3; pass += 1) {
    for (let k = 0; k < n; k += 1) {
      const prev = v[(k - 1 + n) % n];
      const reachable = Math.sqrt(prev * prev + 2 * accel * ds);
      if (v[k] > reachable) v[k] = reachable;
    }
  }

  let time = 0;
  for (let i = 0; i < n; i += 1) time += ds / Math.max(1, v[i]);
  return { lap: time, minSpeed: Math.min(...v), maxSpeed: Math.max(...v) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const def of TRACKS) {
    const track = buildTrack(def);
    const lines = ['kestrel', 'bulwark', 'phantom'].map((id) => {
      const r = referenceLap(track, id);
      return `${id} ${r.lap.toFixed(2)}s (v ${r.minSpeed.toFixed(0)}-${r.maxSpeed.toFixed(0)})`;
    });
    console.log(`${def.id.padEnd(9)} len ${track.length}  ${lines.join('  ')}`);
  }
}
