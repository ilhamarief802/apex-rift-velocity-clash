// Layout helper: reports the pinch, the tightest radius, and the braking share of a candidate
// polygon-with-fillets circuit, so a shape can be iterated before it ships. Design-time only.
import { buildTrack } from '../game/src/track.js';
import { createCar, baseSpec, cornerSpeedAt } from '../game/src/physics.js';
import { findModel } from '../game/src/vehicle.js';
import { audit } from './audit.mjs';

const car = createCar(baseSpec(findModel('kestrel')), { x: 0, y: 0, heading: 0 });

export function evaluate(corners, width) {
  const track = buildTrack({ id: 'p', name: 'P', laps: 3, width, par: 80, environment: 'coastal', corners });
  const n = track.count;
  const geom = audit(corners, width);
  const speeds = track.samples.map((s) => cornerSpeedAt(car, s));
  const minRadius = 1 / Math.max(...track.samples.map((s) => Math.max(1e-9, s.curveStrength)));
  const slow = speeds.filter((v) => v < car.topSpeed * 0.9).length / speeds.length;
  const hairpin = speeds.filter((v) => v < car.topSpeed * 0.55).length / speeds.length;
  const straight = track.samples.filter((s) => s.curveStrength < 0.0004).length / n;
  return {
    len: track.length, pinch: geom.worst, clearance: geom.clearance,
    minRadius, minSpeed: Math.min(...speeds), slow, hairpin, straight, track,
  };
}

export function report(label, corners, width) {
  const r = evaluate(corners, width);
  console.log(
    `${label.padEnd(12)} len ${String(r.len).padStart(5)} clr ${r.clearance.toFixed(0).padStart(4)} ` +
    `${r.clearance > width * 0.3 ? 'OK ' : 'BAD'} ` +
    `minR ${r.minRadius.toFixed(0).padStart(4)} vMin ${r.minSpeed.toFixed(0).padStart(4)} ` +
    `slow ${(r.slow * 100).toFixed(0).padStart(2)}% hair ${(r.hairpin * 100).toFixed(0).padStart(2)}% str ${(r.straight * 100).toFixed(0).padStart(2)}%`,
  );
  return r;
}

// Spread a polygon outward from its centroid by a factor, keeping corner radii.
export function spread(corners, factor, cx = 0, cy = 0) {
  return corners.map((c) => ({ x: cx + (c.x - cx) * factor, y: cy + (c.y - cy) * factor, radius: c.radius * factor }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const halcyon = [
    { x: -1750, y: 1150, radius: 210 },
    { x: 1500, y: 1240, radius: 240 },
    { x: 700, y: -1350, radius: 200 },
  ];
  report('halcyon-1.0', halcyon, 150);
  report('halcyon-1.15', spread(halcyon, 1.15), 150);
  report('halcyon-1.3', spread(halcyon, 1.3), 150);

  const meridian = [
    { x: -1850, y: -700, radius: 300 },
    { x: -900, y: -1500, radius: 150 },
    { x: -250, y: -900, radius: 130 },
    { x: 700, y: -1400, radius: 165 },
    { x: 1850, y: -520, radius: 290 },
    { x: 1250, y: 900, radius: 175 },
    { x: 150, y: 1450, radius: 220 },
    { x: -1250, y: 1050, radius: 260 },
  ];
  report('meridian-1.0', meridian, 142);
  report('meridian-1.2', spread(meridian, 1.2), 142);
  report('meridian-1.35', spread(meridian, 1.35), 142);

  const vellum = [
    { x: -1600, y: 900, radius: 150 },
    { x: -1500, y: 100, radius: 165 },
    { x: -900, y: -700, radius: 145 },
    { x: 100, y: -1250, radius: 185 },
    { x: 1100, y: -1100, radius: 150 },
    { x: 1750, y: -350, radius: 175 },
    { x: 1500, y: 550, radius: 140 },
    { x: 600, y: 1250, radius: 190 },
    { x: -700, y: 1350, radius: 170 },
  ];
  report('vellum-1.0', vellum, 136);
  report('vellum-1.2', spread(vellum, 1.2), 136);
}
