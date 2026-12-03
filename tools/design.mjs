// Explores loop parameters and reports, for each, the tightest radius and the corner-speed array a
// mid-field car would face. Design-time only: it fits candidate circuits before any are shipped.
import { buildTrack } from '../game/src/track.js';
import { createCar, baseSpec, cornerSpeedAt } from '../game/src/physics.js';
import { findModel } from '../game/src/vehicle.js';

function evaluate(shape, width) {
  const track = buildTrack({ id: 'probe', name: 'P', laps: 3, width, par: 80, environment: 'coastal', shape });
  const car = createCar(baseSpec(findModel('kestrel')), { x: 0, y: 0, heading: 0 });
  const speeds = track.samples.map((s) => cornerSpeedAt(car, s));
  const min = Math.min(...speeds);
  const minRadius = 1 / Math.max(...track.samples.map((s) => Math.max(1e-9, s.curveStrength)));
  // Fraction of the lap the car must be below 92% of its top speed.
  const slow = speeds.filter((v) => v < car.topSpeed * 0.92).length / speeds.length;
  const tight = speeds.filter((v) => v < car.topSpeed * 0.65).length / speeds.length;
  return { track, car, min, minRadius, slow, tight, len: track.length };
}

const candidates = {
  'lobe-2': { base: 1750, harmonics: [{ n: 2, amp: 620, phase: 0.55 }, { n: 1, amp: 160, phase: 2.1 }], squash: { x: 1.14, y: 0.9 } },
  'lobe-3': { base: 1650, harmonics: [{ n: 3, amp: 700, phase: 1.15 }, { n: 1, amp: 140, phase: 0.4 }], squash: { x: 1.04, y: 1.0 } },
  'lobe-4': { base: 1600, harmonics: [{ n: 4, amp: 660, phase: 0.42 }, { n: 2, amp: 160, phase: 1.7 }], squash: { x: 1.06, y: 0.98 } },
  'lobe-5': { base: 1550, harmonics: [{ n: 5, amp: 620, phase: 0.2 }, { n: 2, amp: 130, phase: 0.9 }], squash: { x: 1.0, y: 1.02 } },
  'deep-3': { base: 1450, harmonics: [{ n: 3, amp: 830, phase: 1.15 }, { n: 1, amp: 120, phase: 0.4 }], squash: { x: 1.02, y: 1.0 } },
  'deep-4': { base: 1400, harmonics: [{ n: 4, amp: 800, phase: 0.42 }, { n: 2, amp: 130, phase: 1.7 }], squash: { x: 1.04, y: 0.99 } },
  'deep-2': { base: 1500, harmonics: [{ n: 2, amp: 700, phase: 0.55 }, { n: 1, amp: 130, phase: 2.1 }], squash: { x: 1.12, y: 0.92 } },
};

for (const [name, shape] of Object.entries(candidates)) {
  const r = evaluate(shape, 140);
  console.log(
    `${name.padEnd(8)} len ${String(r.len).padStart(5)} minR ${r.minRadius.toFixed(0).padStart(5)} ` +
    `vMin ${r.min.toFixed(0).padStart(4)} (${((r.min / r.car.topSpeed) * 100).toFixed(0)}% top)  ` +
    `lap<92% ${(r.slow * 100).toFixed(0).padStart(2)}%  <65% ${(r.tight * 100).toFixed(0).padStart(2)}%`,
  );
}
