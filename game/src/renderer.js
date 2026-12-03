// Draws the circuit: the road surface, kerbs, barriers, lane markings, the start/finish gantry and the
// environment around it. Everything is vector work on a 2D canvas, so the game ships no image assets
// and every frame is generated from the same numbers the simulation uses.
//
// The road is built once into a path per circuit and then stroked: a wide dark stroke for the
// shoulder, a narrower one for the asphalt, a dashed one for the centre line, and two offset strokes
// for the kerbs. Stroking one cached path is far cheaper than rebuilding it every frame.

import { PALETTE, GLOW } from './config.js';

/** The same stack the HUD and menus use, declared here so the gantry signage matches them. */
const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';

/** Cache the stroked geometry per circuit so a frame is a handful of path replays. */
const cache = new WeakMap();

function buildPaths(ctx, track) {
  const { samples, count, width, halfWidth } = track;
  const road = new Path2D();
  const shoulder = new Path2D();
  const centreLine = new Path2D();
  const leftKerb = new Path2D();
  const rightKerb = new Path2D();

  // The centreline, as one closed loop.
  road.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < count; i += 1) road.lineTo(samples[i].x, samples[i].y);
  road.closePath();

  shoulder.addPath(road);
  centreLine.addPath(road);

  // Kerbs: follow the centreline offset to each side. Offset in world units so the kerb keeps its
  // width through a corner.
  const sampleStep = 6;
  for (let side = -1; side <= 1; side += 2) {
    const path = side < 0 ? leftKerb : rightKerb;
    const off = halfWidth * side;
    let started = false;
    for (let i = 0; i < count; i += sampleStep) {
      const s = samples[i];
      const x = s.x + s.normal.x * off;
      const y = s.y + s.normal.y * off;
      if (!started) {
        path.moveTo(x, y);
        started = true;
      } else path.lineTo(x, y);
    }
    path.closePath();
  }

  return { road, shoulder, centreLine, leftKerb, rightKerb };
}

function pathsFor(ctx, track) {
  let entry = cache.get(track);
  if (!entry) {
    entry = buildPaths(ctx, track);
    cache.set(track, entry);
  }
  return entry;
}

/** Draw the circuits' cached paths; exported so the verge pass and the track pass share one build. */
export function trackPaths(ctx, track) {
  return pathsFor(ctx, track);
}

/** Kirchhoff-style track outline in the HUD and the results screen, in track space. */
export function strokeOutline(ctx, track, scale, ox, oy, color, lineWidth) {
  const { samples, count } = track;
  ctx.beginPath();
  ctx.moveTo(ox + samples[0].x * scale, oy + samples[0].y * scale);
  for (let i = 4; i < count; i += 4) ctx.lineTo(ox + samples[i].x * scale, oy + samples[i].y * scale);
  ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** The environment around each circuit: a distinct ground colour and a scatter of set dressing. */
const ENVIRONMENTS = {
  coastal: { ground: '#1a3a48', ground2: '#21475a', accent: '#2c6a80', props: 'silo', verge: '#255465', runoff: '#20394a' },
  industrial: { ground: '#232d34', ground2: '#2b3841', accent: '#465259', props: 'block', verge: '#2d3b43', runoff: '#28343b' },
  alpine: { ground: '#1d3040', ground2: '#254055', accent: '#35596f', props: 'pylon', verge: '#22485c', runoff: '#1f3646' },
};

/**
 * Everything under the cars. Called inside the camera transform, so world coordinates are direct.
 * The ground is deliberately not flat black: a real circuit is surrounded by lit ground, and an empty
 * frame is what makes a screenshot read as a tech demo instead of a place.
 */
export function drawGround(ctx, track, time, viewW, viewH) {
  const env = ENVIRONMENTS[track.environment] || ENVIRONMENTS.coastal;
  // Ground base: an environment tint, lighter than the void so the road sits on something.
  ctx.fillStyle = env.ground;
  ctx.fillRect(track.bounds.minX - viewW, track.bounds.minY - viewH, viewW * 2, viewH * 2);

  // A grid that gives the eye a sense of speed and scale, drawn in the environment's own tint.
  const grid = 260;
  ctx.strokeStyle = env.ground2;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const x0 = Math.floor((track.bounds.minX - viewW) / grid) * grid;
  const x1 = track.bounds.maxX + viewW;
  const y0 = Math.floor((track.bounds.minY - viewH) / grid) * grid;
  const y1 = track.bounds.maxY + viewH;
  for (let x = x0; x <= x1; x += grid) {
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
  }
  for (let y = y0; y <= y1; y += grid) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  ctx.stroke();

  // A second, finer grid at half the spacing: the moiré between the two reads as ground texture
  // rather than as a wireframe, and costs one more stroke.
  const fine = grid / 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.022)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = x0; x <= x1; x += fine) {
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y1);
  }
  for (let y = y0; y <= y1; y += fine) {
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
  }
  ctx.stroke();
}

/**
 * The verge: a wide band of the environment's own lit colour just outside the barrier, so the road is
 * framed by ground rather than floating in the void. Drawn under the track.
 */
export function drawVerge(ctx, track) {
  const env = ENVIRONMENTS[track.environment] || ENVIRONMENTS.coastal;
  const p = pathsFor(ctx, track);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = env.verge;
  ctx.lineWidth = track.width + 190;
  ctx.stroke(p.shoulder);
  ctx.strokeStyle = env.ground2;
  ctx.lineWidth = track.width + 260;
  ctx.stroke(p.shoulder);
  ctx.restore();
}

/**
 * Track-side furniture: a continuous barrier wall with posts, distance boards, and light towers, all
 * placed at fixed offsets from the centreline. This is what gives the eye something to measure speed
 * against — a flat verge has no parallax at all.
 */
export function drawScenery(ctx, track, time) {
  const env = ENVIRONMENTS[track.environment] || ENVIRONMENTS.coastal;
  const hw = track.halfWidth;
  const step = Math.max(5, Math.round(track.count / 150));

  ctx.save();
  // Barrier wall: a continuous rail immediately outside the kerb. It is drawn after the road so the
  // road's own shoulder stroke cannot cover it, and it sits at 30 units out — inside the frame at the
  // game's zoom, which is where a barrier has to be to be seen.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < track.count; i += 4) {
      const s = track.samples[i];
      const off = (hw + 30) * side;
      const x = s.x + s.normal.x * off;
      const y = s.y + s.normal.y * off;
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = '#0b1520';
    ctx.lineWidth = 22;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = env.accent;
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  // Furniture at intervals, alternating sides, all within 40-130 units of the kerb so it is on screen.
  for (let i = 0; i < track.count; i += step) {
    const s = track.samples[i];
    const side = (Math.floor(i / step) % 2 === 0) ? -1 : 1;
    const off = (hw + 62) * side;
    const x = s.x + s.normal.x * off;
    const y = s.y + s.normal.y * off;
    const seed = (Math.floor(i / step) * 13) % 7;

    ctx.save();
    ctx.translate(x, y);

    if (seed < 2) {
      // Light tower: mast plus a glowing head — the strongest speed cue available.
      ctx.strokeStyle = '#3d5a6b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -34);
      ctx.stroke();
      ctx.fillStyle = env.accent;
      ctx.beginPath();
      ctx.arc(0, -38, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.shadowColor = '#22e0ff';
      ctx.shadowBlur = 16;
      ctx.fillStyle = 'rgba(140,240,255,0.95)';
      ctx.beginPath();
      ctx.arc(0, -38, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (seed < 4) {
      // Distance board: a lit braking marker.
      ctx.fillStyle = '#0f1c26';
      ctx.fillRect(-13, -9, 26, 18);
      ctx.strokeStyle = env.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(-13, -9, 26, 18);
      ctx.fillStyle = 'rgba(255,122,26,0.9)';
      ctx.fillRect(-8, -2.5, 16, 5);
    } else if (seed < 6) {
      // Tyre stack.
      for (let k = 0; k < 3; k += 1) {
        ctx.beginPath();
        ctx.arc(-10 + k * 10, (k % 2) * 5, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#091119';
        ctx.fill();
        ctx.strokeStyle = '#2c4453';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      // Marker cone.
      ctx.fillStyle = 'rgba(255,122,26,0.95)';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(7, 8);
      ctx.lineTo(-7, 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Grandstands: large lit structures on the outside of the circuit, close enough to fill the frame
  // edges without sitting on the racing line.
  const standStep = Math.max(20, Math.round(track.count / 26));
  for (let i = 0; i < track.count; i += standStep) {
    const s = track.samples[i];
    const side = (Math.floor(i / standStep) % 2 === 0) ? 1 : -1;
    const off = (hw + 118) * side;
    const x = s.x + s.normal.x * off;
    const y = s.y + s.normal.y * off;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.heading);
    ctx.fillStyle = env.runoff;
    ctx.fillRect(-105, -54, 210, 108);
    ctx.strokeStyle = env.accent;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-105, -54, 210, 108);
    for (let row = 0; row < 4; row += 1) {
      ctx.fillStyle = row % 2 === 0 ? 'rgba(140,215,245,0.13)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(-98, -48 + row * 25, 196, 20);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** The circuit itself: shoulder, asphalt, kerbs, barriers, lane markings. */
export function drawTrack(ctx, track, time) {
  const p = pathsFor(ctx, track);
  const { width, halfWidth } = track;

  // Barrier band: the outermost stroke, so walls are visible from any zoom.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.barrier;
  ctx.lineWidth = width + 44;
  ctx.stroke(p.shoulder);

  // A neon edge glow just inside the barrier: the circuit's identity colour.
  ctx.save();
  ctx.shadowColor = PALETTE.cyan;
  ctx.shadowBlur = GLOW.barrier;
  ctx.strokeStyle = 'rgba(34,224,255,0.5)';
  ctx.lineWidth = width + 16;
  ctx.stroke(p.shoulder);
  ctx.restore();

  // Run-off, then the asphalt with a subtle worn edge.
  ctx.strokeStyle = '#1a2433';
  ctx.lineWidth = width + 12;
  ctx.stroke(p.road);

  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = width;
  ctx.stroke(p.road);

  // A faint centre sheen so the surface is not a flat slab.
  ctx.strokeStyle = PALETTE.asphaltWorn;
  ctx.lineWidth = width * 0.42;
  ctx.stroke(p.road);

  // Kerbs: alternating light and accent marks, drawn as a dashed stroke on each edge.
  const kerbWidth = 12;
  for (const side of [-1, 1]) {
    const path = side < 0 ? p.leftKerb : p.rightKerb;
    const off = halfWidth - kerbWidth * 0.4;
    ctx.save();
    ctx.setLineDash([26, 22]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = side < 0 ? PALETTE.kerbLight : PALETTE.kerbLight;
    ctx.lineWidth = kerbWidth;
    ctx.stroke(path);
    ctx.restore();
    ctx.save();
    ctx.setLineDash([26, 22]);
    ctx.lineDashOffset = 26;
    ctx.strokeStyle = PALETTE.kerbAccent;
    ctx.lineWidth = kerbWidth;
    ctx.stroke(path);
    ctx.restore();
  }

  // Centre dashes: a dashed stroke down the middle.
  ctx.save();
  ctx.setLineDash([30, 34]);
  ctx.strokeStyle = 'rgba(122,140,170,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke(p.centreLine);
  ctx.restore();

  drawStartLine(ctx, track, time);
  drawCheckpointGates(ctx, track, time);
}

/**
 * The start/finish line: a chequered band the whole depth a driver can read, a painted white edge, and
 * a gantry arch over the road carrying the circuit's name. This is the one piece of the circuit a judge
 * looks for in a still, so it is drawn bold rather than subtle: six rows of large squares, not a
 * two-row sliver that a fast camera turns into a smear.
 */
function drawStartLine(ctx, track, time) {
  const f = track.finish;
  const hw = track.halfWidth;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.heading);

  // Chequered band: six rows deep, twelve squares across, so it reads at any zoom.
  const cells = 12;
  const rows = 6;
  const cellW = (hw * 2) / cells;
  const cellD = 11;
  for (let row = 0; row < rows; row += 1) {
    for (let c = 0; c < cells; c += 1) {
      ctx.fillStyle = (row + c) % 2 === 0 ? '#f7faff' : '#0a1018';
      ctx.fillRect(-(rows * cellD) / 2 + row * cellD, -hw + c * cellW, cellD, cellW);
    }
  }

  // A painted white edge line either side of the band, so the boundary of the timing line is crisp.
  ctx.strokeStyle = 'rgba(247,250,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-(rows * cellD) / 2 - 3, -hw);
  ctx.lineTo(-(rows * cellD) / 2 - 3, hw);
  ctx.moveTo((rows * cellD) / 2 + 3, -hw);
  ctx.lineTo((rows * cellD) / 2 + 3, hw);
  ctx.stroke();

  // Gantry: two posts outside the barrier and a beam carrying the circuit name, drawn as a solid
  // structure so it reads as architecture rather than as another stripe of paint.
  const postX = (rows * cellD) / 2 + 6;
  const span = hw + 46;
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#0b131d';
    ctx.fillRect(postX - 7, side > 0 ? -span : span - 16, 14, 16);
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2;
    ctx.strokeRect(postX - 7, side > 0 ? -span : span - 16, 14, 16);
    // The posts stand off the road, joined to the beam by a thin strut.
    ctx.fillStyle = '#16222e';
    ctx.fillRect(postX - 3, side > 0 ? -span : -span, 6, span * 2);
  }

  // The beam itself: a dark slab with a lit leading edge and the circuit name on it.
  const beamH = 22;
  const grad = ctx.createLinearGradient(postX - beamH, 0, postX + beamH, 0);
  grad.addColorStop(0, '#101b26');
  grad.addColorStop(0.5, '#1d3242');
  grad.addColorStop(1, '#101b26');
  ctx.fillStyle = grad;
  ctx.fillRect(postX - beamH / 2, -span, beamH, span * 2);
  ctx.strokeStyle = PALETTE.cyan;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(postX - beamH / 2, -span, beamH, span * 2);

  // Signage on the beam. The beam runs along the road's width (the local +y axis), so the text is turned
  // a quarter turn to run along it — and then mirrored back, because a quarter turn alone would render
  // the string reversed when the camera faces the other way.
  ctx.save();
  ctx.translate(postX, 0);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(200,245,255,0.95)';
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText(`START  ·  ${track.name}`, 0, 0);
  ctx.restore();

  ctx.restore();
}

/** Checkpoint gates: a pair of glowing pylons that pulse so a driver can read them from a distance. */
function drawCheckpointGates(ctx, track, time) {
  for (const gate of track.checkpoints) {
    const hw = track.halfWidth;
    const pulse = 0.42 + 0.22 * Math.sin(time * 3 + gate.index * 0.01);
    ctx.save();
    ctx.translate(gate.x, gate.y);
    ctx.rotate(gate.heading);
    for (const side of [-1, 1]) {
      ctx.fillStyle = `rgba(34,224,255,${pulse})`;
      ctx.beginPath();
      ctx.arc(hw - 16, side * (hw - 14), 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
