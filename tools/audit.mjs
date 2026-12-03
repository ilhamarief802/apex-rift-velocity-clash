// Definitive geometry check: walks the shipped centreline and reports (a) whether any two
// non-adjacent segments cross, and (b) the smallest clearance between two parts of the road, which
// must exceed the road width or the barriers would overlap.
import { filletPolygon } from '../game/src/track.js';

function segDist(ax, ay, bx, by, cx, cy, dx, dy) {
  const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy;
  const wx = ax - cx, wy = ay - cy;
  const a = ux * ux + uy * uy, b = ux * vx + uy * vy, c = vx * vx + vy * vy;
  const d = ux * wx + uy * wy, e = vx * wx + vy * wy;
  const D = a * c - b * b;
  let sc, tc;
  if (D < 1e-12) { sc = 0; tc = b > c ? d / b : e / c; }
  else { sc = (b * e - c * d) / D; tc = (a * e - b * d) / D; }
  sc = Math.max(0, Math.min(1, sc));
  tc = Math.max(0, Math.min(1, tc));
  const px = ax + ux * sc, py = ay + uy * sc;
  const qx = cx + vx * tc, qy = cy + vy * tc;
  return Math.hypot(px - qx, py - qy);
}

export function audit(corners, width) {
  const poly = filletPolygon(corners);
  const n = poly.length;
  // Closest approach between segments at least `gap` apart along the path.
  let worst = Infinity, at = null;
  const gap = Math.max(12, Math.ceil((width * 2.2) / 3)); // segments >= ~2.2 widths apart along path
  for (let i = 0; i < n; i += 1) {
    const a = poly[i], b = poly[(i + 1) % n];
    for (let j = 0; j < n; j += 1) {
      // Circular separation along the path; skip the segment itself and its close neighbours.
      const along = Math.abs(i - j);
      const circular = Math.min(along, n - along);
      if (circular < gap) continue;
      const c = poly[j], d = poly[(j + 1) % n];
      const dist = segDist(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      if (dist < worst) { worst = dist; at = [i, j]; }
    }
  }
  return { worst, clearance: worst - width, at, points: n };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sets = {
    halcyon: [
      { x: -1750, y: 1150, radius: 210 },
      { x: 1500, y: 1240, radius: 240 },
      { x: 700, y: -1350, radius: 200 },
    ],
  };
  for (const [name, corners] of Object.entries(sets)) {
    const r = audit(corners, 150);
    console.log(`${name}: points ${r.points} minSegDist ${r.worst.toFixed(1)} clearance ${r.clearance.toFixed(1)} ${r.clearance > 0 ? 'OK' : 'OVERLAP'} at ${r.at}`);
  }
}
