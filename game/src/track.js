// The circuits. A circuit is a closed polygon of vertices, where every corner is rounded by an arc
// of a chosen radius and every edge between corners is a true straight. That construction is what
// lets a lap have the thing a race needs: long straights that end in a braking zone, a hairpin you
// cannot carry speed through, and a chicane that only works if the car is already settled.
//
// Each loop is still checked for pinching by tools/check-tracks.mjs before it ships: two parts of
// the road must never come closer than the road is wide.

/** Distance between stored centreline samples, in world units. */
const SPACING = 4;

/** The circuits, in play order. `par` is a strong reference lap, in seconds. */
export const TRACKS = [
  {
    id: 'halcyon',
    name: 'HALCYON SPUR',
    subtitle: 'Three long straights, three hairpins: won on the brakes',
    laps: 3,
    width: 150,
    par: 52,   // measured: a clean 3-lap race is ~52 s (reference lap 16.1 s, autopilot 106% of it)
    environment: 'coastal',
    // A rounded triangle: each vertex filleted to a hairpin, each edge a straight long enough for the
    // car to reach its top speed before the next braking zone. The simplest circuit in the game and
    // the one where a late brake costs the most.
    corners: [
      { x: -2362, y: 1552, radius: 283 },
      { x: 2025, y: 1674, radius: 324 },
      { x: 945, y: -1822, radius: 270 },
    ],
  },
  {
    id: 'meridian',
    name: 'MERIDIAN SPINE',
    subtitle: 'A chicane between two sweepers: a rhythm circuit',
    laps: 3,
    width: 142,
    par: 72,   // measured: reference lap 21.5 s on this circuit's 8 corners
    environment: 'industrial',
    // Six vertices, one of them paired tightly with its neighbour to make a chicane. Two of the
    // corner radii are wide (a sweeper taken flat), so the lap alternates commitment and patience.
    corners: [
      { x: -2497, y: -945, radius: 405 },
      { x: -1215, y: -2025, radius: 202 },
      { x: -337, y: -1215, radius: 175 },
      { x: 945, y: -1890, radius: 223 },
      { x: 2497, y: -702, radius: 391 },
      { x: 1687, y: 1215, radius: 236 },
      { x: 202, y: 1957, radius: 297 },
      { x: -1687, y: 1417, radius: 351 },
    ],
  },
  {
    id: 'vellum',
    name: 'VELLUM ASCENT',
    subtitle: 'Nine corners, two of them blind: the technical circuit',
    laps: 3,
    width: 136,
    par: 65,   // measured: reference lap 19.1 s on this circuit's 9 corners
    environment: 'alpine',
    // The most corners and the tightest: a staircase of decreasing radius up one side and a pair of
    // linked hairpins down the other, so a lap is a sequence of small commitments.
    corners: [
      { x: -2160, y: 1215, radius: 202 },
      { x: -2025, y: 135, radius: 223 },
      { x: -1215, y: -945, radius: 196 },
      { x: 135, y: -1687, radius: 250 },
      { x: 1485, y: -1485, radius: 202 },
      { x: 2362, y: -472, radius: 236 },
      { x: 2025, y: 742, radius: 189 },
      { x: 810, y: 1687, radius: 256 },
      { x: -945, y: 1822, radius: 229 },
    ],
  },
];

/**
 * Round a closed polygon: replace each vertex with an arc of its own radius, tangent to both of its
 * edges, and keep the edges themselves as straights. `radius` is clamped so neighbouring fillets on
 * one edge cannot overrun each other, which keeps every edge a real straight of non-negative length.
 */
export function filletPolygon(vertices) {
  const n = vertices.length;
  const segs = [];
  for (let i = 0; i < n; i += 1) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segs.push({ a, b, len, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len });
  }

  const out = [];
  for (let i = 0; i < n; i += 1) {
    const v = vertices[i];
    const incoming = segs[(i - 1 + n) % n]; // ends at v
    const outgoing = segs[i]; // starts at v
    const u1x = incoming.ux;
    const u1y = incoming.uy;
    const u2x = outgoing.ux;
    const u2y = outgoing.uy;

    // Signed turn from the incoming to the outgoing direction: positive is a left-hand corner.
    const cross = u1x * u2y - u1y * u2x;
    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const turn = Math.atan2(Math.abs(cross), dot); // 0..PI, how far the path bends here
    const sign = cross >= 0 ? 1 : -1;

    if (turn < 0.02) {
      out.push({ x: v.x, y: v.y });
      continue;
    }

    // Tangent offset from the vertex, and the room the two adjoining straights can spare.
    let tangent = v.radius * Math.tan(turn / 2);
    const room = Math.min(incoming.len * 0.46, outgoing.len * 0.46);
    const clamped = Math.min(tangent, room);
    // The radius that actually fits: recomputed so the arc stays tangent after clamping.
    const radius = clamped / Math.tan(turn / 2);

    const entryX = v.x - u1x * clamped;
    const entryY = v.y - u1y * clamped;
    const exitX = v.x + u2x * clamped;
    const exitY = v.y + u2y * clamped;

    // The centre sits one radius to the turn side of the entry point, along the incoming normal.
    const nx = -u1y * sign;
    const ny = u1x * sign;
    const cx = entryX + nx * radius;
    const cy = entryY + ny * radius;

    const startAngle = Math.atan2(entryY - cy, entryX - cx);
    const arcSteps = Math.max(6, Math.ceil((turn * radius) / 3));
    for (let k = 0; k <= arcSteps; k += 1) {
      const angle = startAngle + (sign * turn * k) / arcSteps;
      out.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
    }
  }
  return out;
}

/** Catmull-Rom through four points at t in [0, 1]. Used only to smooth the sampled polygon. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Resample a closed polygon into samples spaced evenly along its arc length. */
function resample(polygon, spacing) {
  const n = polygon.length;
  const out = [];
  let carry = 0;
  for (let i = 0; i < n; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen <= 1e-9) continue;
    let t = 0;
    while (carry + segLen >= spacing) {
      t += (spacing - carry) / segLen;
      if (t > 1) break;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      carry = 0;
    }
    carry = t >= 1 ? 0 : carry + segLen * (1 - t);
  }
  return out;
}

/** Build one track: samples, headings, curvature, checkpoints, starting grid, nearest-point query. */
export function buildTrack(def) {
  const points = resample(filletPolygon(def.corners), SPACING);
  const count = points.length;
  const samples = new Array(count);

  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    const heading = Math.atan2(next.y - prev.y, next.x - prev.x);
    samples[i] = {
      x: points[i].x,
      y: points[i].y,
      s: i / count,
      heading,
      tangent: { x: Math.cos(heading), y: Math.sin(heading) },
      normal: { x: -Math.sin(heading), y: Math.cos(heading) },
      curvature: 0,
      curveStrength: 0,
    };
  }

  // Signed curvature: heading change per world unit. A straight reads exactly zero.
  const look = Math.round(10 / SPACING);
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - look + count) % count].heading;
    const b = samples[(i + look) % count].heading;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    samples[i].curvature = d / (look * 2 * SPACING);
  }

  // A corner's severity, smeared over the arc a car actually brakes across. The demo car is 58 long,
  // so 60 units is roughly one braking zone.
  const reach = Math.round(60 / SPACING);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let k = -reach; k <= reach; k += 1) sum += Math.abs(samples[(i + k + count) % count].curvature);
    samples[i].curveStrength = sum / (reach * 2 + 1);
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.x);
    minY = Math.min(minY, sample.y);
    maxX = Math.max(maxX, sample.x);
    maxY = Math.max(maxY, sample.y);
  }
  const pad = def.width * 2;
  const bounds = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };

  // Start line: the straightest, longest run on the circuit, so the grid sits on a straight.
  let startIndex = 0;
  let best = -1;
  for (let i = 0; i < count; i += 2) {
    let clear = 0;
    for (let k = 0; k < 90; k += 1) {
      if (samples[(i + k) % count].curveStrength > 0.0009) break;
      clear += 1;
    }
    if (clear > best) {
      best = clear;
      startIndex = (i + Math.round(clear / 2)) % count;
    }
  }

  const start = samples[startIndex];
  const finish = { x: start.x, y: start.y, heading: start.heading, index: startIndex };

  // Grid: two columns, staggered behind the line.
  const grid = [];
  const lane = def.width * 0.21;
  for (let slot = 0; slot < 6; slot += 1) {
    const back = startIndex - Math.round((12 + Math.floor(slot / 2) * 9) / SPACING);
    const sample = samples[((back % count) + count) % count];
    const side = slot % 2 === 0 ? -1 : 1;
    grid.push({
      x: sample.x + sample.normal.x * lane * side,
      y: sample.y + sample.normal.y * lane * side,
      heading: sample.heading,
      index: ((back % count) + count) % count,
    });
  }

  // Eight gates, evenly spaced from just after the line, taken in order.
  const checkpoints = [];
  const gateCount = 8;
  for (let c = 1; c <= gateCount; c += 1) {
    const idx = (startIndex + Math.round((c * count) / (gateCount + 1))) % count;
    const sample = samples[idx];
    checkpoints.push({
      index: idx,
      s: sample.s,
      x: sample.x,
      y: sample.y,
      heading: sample.heading,
      normal: sample.normal,
    });
  }

  // Nearest centreline point: coarse pass over every eighth sample, then a local refine.
  function nearest(x, y) {
    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i += 8) {
      const sample = samples[i];
      const dist = (sample.x - x) ** 2 + (sample.y - y) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
    for (let k = -12; k <= 12; k += 1) {
      const i = (bestIndex + k + count) % count;
      const sample = samples[i];
      const dist = (sample.x - x) ** 2 + (sample.y - y) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
    const sample = samples[bestIndex];
    const lateral = (x - sample.x) * sample.normal.x + (y - sample.y) * sample.normal.y;
    return {
      index: bestIndex,
      s: sample.s,
      lateral,
      distance: Math.sqrt(bestDist),
      tangent: sample.tangent,
      normal: sample.normal,
      heading: sample.heading,
      curvature: sample.curvature,
      curveStrength: sample.curveStrength,
      onRoad: Math.abs(lateral) <= def.width * 0.5,
    };
  }

  return {
    def,
    id: def.id,
    name: def.name,
    subtitle: def.subtitle,
    samples,
    count,
    centerline: samples,
    length: count * SPACING,
    width: def.width,
    halfWidth: def.width * 0.5,
    laps: def.laps,
    par: def.par,
    environment: def.environment,
    bounds,
    startIndex,
    finish,
    grid,
    checkpoints,
    nearest,
    spacing: SPACING,
    /** The racing line's point `ahead` world units further on, offset `lateral` across the road. */
    pointAhead(index, ahead, lateral = 0) {
      const steps = Math.round(ahead / SPACING);
      const target = samples[((index + steps) % count + count) % count];
      return {
        x: target.x + target.normal.x * lateral,
        y: target.y + target.normal.y * lateral,
        heading: target.heading,
        index: ((index + steps) % count + count) % count,
      };
    },
  };
}
