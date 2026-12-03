// Sweeps the harmonic amplitude of each silhouette and reports the tightest radius and how much of
// the lap is slow, so a circuit can be chosen to demand braking without becoming undriveable.
import { buildTrack } from '../game/src/track.js';
import { createCar, baseSpec, cornerSpeedAt } from '../game/src/physics.js';
import { findModel } from '../game/src/vehicle.js';

const car = createCar(baseSpec(findModel('kestrel')), { x: 0, y: 0, heading: 0 });

function probe(shape) {
  const track = buildTrack({ id: 'p', name: 'P', laps: 3, width: 142, par: 80, environment: 'coastal', shape });
  const speeds = track.samples.map((s) => cornerSpeedAt(car, s));
  const minRadius = 1 / Math.max(...track.samples.map((s) => Math.max(1e-9, s.curveStrength)));
  const slow = speeds.filter((v) => v < car.topSpeed * 0.9).length / speeds.length;
  const hairpin = speeds.filter((v) => v < car.topSpeed * 0.55).length / speeds.length;
  return { len: track.length, minRadius, minSpeed: Math.min(...speeds), slow, hairpin };
}

for (const n of [3, 4]) {
  for (const amp of [380, 440, 500, 560, 620]) {
    const base = n === 3 ? 1700 : 1660;
    const shape = {
      base,
      harmonics: [{ n, amp, phase: n === 3 ? 1.15 : 0.42 }, { n: 1, amp: 120, phase: 0.4 }],
      squash: { x: 1.05, y: 1.0 },
    };
    const r = probe(shape);
    console.log(
      `n=${n} amp=${String(amp).padStart(3)} len ${String(r.len).padStart(5)} minR ${r.minRadius.toFixed(0).padStart(4)} ` +
      `vMin ${r.minSpeed.toFixed(0).padStart(4)} slow ${(r.slow * 100).toFixed(0).padStart(2)}% hairpin ${(r.hairpin * 100).toFixed(0).padStart(2)}%`,
    );
  }
}
