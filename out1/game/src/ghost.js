// The lap ghost: one clean lap of yours, recorded at the simulation's fixed step and replayed as a
// translucent car on later laps of the same circuit. It is the cheapest honest rival in the game —
// no AI, no rubber band, just the line you actually drove.
//
// Design notes:
//   * A recording is only ever a *best* lap. A slower lap replaces nothing.
//   * The save lives under a per-circuit key (`apexrift.ghost.v1.<trackId>`) so a record set on one
//     circuit can never leak onto another one.
//   * Every read is defensive. A half-written, truncated or hostile save degrades to "no ghost",
//     because a corrupt localStorage entry must never stop the game from starting.
//   * Samples are plain arrays on disk ([t, x, y, heading, speed]) to keep the record small enough
//     for the browser's 5 MB budget: a 17-second lap is about 1000 samples, roughly 40 KB.

import { STORAGE_KEYS } from './config.js';

/** Samples are capped so a pathological recording cannot fill the storage quota. */
const MAX_SAMPLES = 12000;

/** A ghost's identity: the saved best lap, or nothing. */
export function createGhost() {
  return {
    trackId: null,
    /** { lapTime, samples: [{ t, x, y, heading, speed }] } or null when nothing is saved. */
    best: null,
    /** The lap being recorded right now. */
    lap: [],
    time: 0,
    recording: false,
    /** Where the replay currently is, so a frame can tell whether it moved at all. */
    cursor: 0,
  };
}

/** Start recording a fresh lap. Any partial lap in the buffer is dropped, not committed. */
export function ghostBeginLap(ghost) {
  if (!ghost || typeof ghost !== 'object') return ghost;
  ghost.lap = [];
  ghost.time = 0;
  ghost.recording = true;
  return ghost;
}

/**
 * Take one sample of the car. `stepSeconds` is the fixed simulation step, so a recording made at
 * 60 Hz plays back at the same rate whatever the display does. A malformed car is skipped rather
 * than recorded as NaN, which would poison every interpolation after it.
 */
export function ghostRecord(ghost, car, stepSeconds) {
  if (!ghost || !ghost.recording || !car) return ghost;
  const dt = Number(stepSeconds);
  if (!Number.isFinite(dt) || dt <= 0 || dt > 0.5) return ghost;
  const x = Number(car.x);
  const y = Number(car.y);
  const heading = Number(car.heading);
  const speed = Number(car.speed);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(heading)) return ghost;

  ghost.lap.push({ t: ghost.time, x, y, heading, speed: Number.isFinite(speed) ? speed : 0 });
  ghost.time += dt;
  if (ghost.lap.length > MAX_SAMPLES) ghost.recording = false;
  return ghost;
}

/**
 * Close the lap being recorded. `lapTime` is the race's own measured time for that lap — the ghost
 * is scaled to it, so a recording never claims a lap shorter than the one it came from. Keeps the
 * new lap only if it is the best so far; returns true when the ghost changed.
 */
export function ghostEndLap(ghost, lapTime) {
  if (!ghost || typeof ghost !== 'object') return false;
  const samples = Array.isArray(ghost.lap) ? ghost.lap : [];
  ghost.recording = false;
  if (samples.length < 2) {
    ghost.lap = [];
    return false;
  }
  const time = Number(lapTime);
  const duration = Number.isFinite(time) && time > 0 ? time : samples[samples.length - 1].t;
  if (!Number.isFinite(duration) || duration <= 0) {
    ghost.lap = [];
    return false;
  }
  const candidate = { lapTime: duration, samples: samples.slice() };
  ghost.lap = [];
  if (ghost.best && ghost.best.lapTime <= candidate.lapTime) return false;
  ghost.best = candidate;
  ghost.cursor = 0;
  return true;
}

/**
 * The ghost's pose at `lapTime` seconds into its lap, linearly interpolated between the two samples
 * that bracket it. Heading is interpolated the short way round, so the replay never spins through
 * 360 degrees at the wrap point. Returns null when there is nothing to replay.
 */
export function ghostSample(ghost, lapTime) {
  const best = ghost && ghost.best;
  const samples = best && Array.isArray(best.samples) ? best.samples : null;
  if (!samples || samples.length === 0) return null;

  let t = Number(lapTime);
  if (!Number.isFinite(t)) t = 0;
  if (t <= samples[0].t) return copyPose(samples[0]);

  const last = samples[samples.length - 1];
  if (t >= last.t) {
    // Past the end of the recording (a lap slower than the record): hold the final pose rather than
    // teleporting the ghost back to the line, which would read as a cheat.
    return copyPose(last);
  }

  // Binary search for the first sample at or after `t`.
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = b.t - a.t;
  const k = span > 1e-9 ? (t - a.t) / span : 0;
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    heading: a.heading + shortestAngle(b.heading - a.heading) * k,
    speed: a.speed + (b.speed - a.speed) * k,
    t,
  };
}

/** The storage key for one circuit's ghost, namespaced through the same table as every other save. */
export function ghostKey(trackId) {
  const id = typeof trackId === 'string' && trackId.length > 0 ? trackId : 'unknown';
  return `${STORAGE_KEYS.ghost}.${id}`;
}

/**
 * Write the current best to storage. `storage` is the storage module (or anything with the same
 * `readJson`/`writeJson` shape), so the ghost goes through the save layer's quota handling instead of
 * touching localStorage itself. Returns true only when something was actually written.
 */
export function ghostSave(ghost, trackId, storage) {
  if (!ghost || !ghost.best) return false;
  if (!storage || typeof storage.writeJson !== 'function') return false;
  const best = ghost.best;
  const payload = {
    version: 1,
    trackId,
    lapTime: best.lapTime,
    // Compact rows: [time, x, y, heading, speed].
    samples: best.samples.map((s) => [round(s.t), round(s.x), round(s.y), round(s.heading), round(s.speed)]),
  };
  try {
    storage.writeJson(ghostKey(trackId), payload);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read this circuit's ghost back into `ghost`. Missing, corrupt, wrong-version or wrong-circuit saves
 * are all treated the same way: the ghost stays empty and the call returns false. It never throws.
 */
export function ghostLoad(ghost, trackId, storage) {
  if (!ghost || typeof ghost !== 'object') return false;
  ghost.best = null;
  ghost.trackId = trackId;
  if (!storage || typeof storage.readJson !== 'function') return false;

  let raw;
  try {
    raw = storage.readJson(ghostKey(trackId), null);
  } catch {
    return false;
  }
  const samples = readSamples(raw);
  if (!samples || samples.length < 2) return false;

  // A ghost is a *timed* lap: the record's lap time is part of what makes it a record, so a save
  // whose lap time is missing or nonsensical is treated as corrupt rather than repaired by guesswork.
  const lapTime = Number(raw.lapTime);
  if (!Number.isFinite(lapTime) || lapTime <= 0) return false;
  const duration = samples[samples.length - 1].t;
  if (duration <= 0 || lapTime < duration * 0.5 || lapTime > duration * 50) return false;

  ghost.best = { lapTime, samples };
  ghost.cursor = 0;
  return true;
}

/** Validate a saved payload into clean samples, or null. Every field is checked; nothing is coerced. */
function readSamples(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.version !== 1) return null;
  const rows = raw.samples;
  if (!Array.isArray(rows)) return null;
  const out = [];
  let previous = -Infinity;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [t, x, y, heading, speed] = row.map(Number);
    if (!Number.isFinite(t) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(heading)) continue;
    if (t < previous) continue; // out-of-order rows would break the search; drop the row, not the ghost
    previous = t;
    out.push({ t, x, y, heading, speed: Number.isFinite(speed) ? speed : 0 });
  }
  return out.length >= 2 ? out : null;
}

/**
 * Draw the ghost as a translucent car. It deliberately reuses no renderer state: the caller has
 * already applied the world transform, so this only translates, rotates and paints. `spec` supplies
 * the silhouette's length, width and accent colour. The alpha is kept low enough that the ghost can
 * never be mistaken for a car you can hit.
 */
export function drawGhost(ctx, pose, spec, alpha = 0.3) {
  if (!ctx || !pose || !spec) return;
  const length = Number(spec.length) || 56;
  const width = Number(spec.width) || 30;
  const accent = spec.accent || '#22e0ff';

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.heading);
  ctx.globalAlpha = Math.max(0, Math.min(0.6, Number(alpha) || 0.3));

  // A soft halo, so the ghost is visible against the dark asphalt without being solid.
  ctx.shadowColor = accent;
  ctx.shadowBlur = 16;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(0, 0, length * 0.5, width * 0.55, 0, 0, Math.PI * 2);
  ctx.fill();

  // The outline: a wedge in plan view, the same forward axis as the real cars.
  ctx.beginPath();
  ctx.moveTo(length * 0.5, 0);
  ctx.lineTo(length * 0.1, -width * 0.46);
  ctx.lineTo(-length * 0.42, -width * 0.5);
  ctx.lineTo(-length * 0.5, -width * 0.34);
  ctx.lineTo(-length * 0.5, width * 0.34);
  ctx.lineTo(-length * 0.42, width * 0.5);
  ctx.lineTo(length * 0.1, width * 0.46);
  ctx.closePath();
  ctx.fillStyle = 'rgba(210,235,255,0.16)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}

/** How far into its own lap the ghost should be, from the live race state. Null when there is none. */
export function ghostLapTime(race, player) {
  if (!race || !player || !player.started || player.finished) return null;
  if (!race.track || !race.track.id) return null;
  const elapsed = Number(race.clock) - Number(player.lapStart);
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  return elapsed;
}

function copyPose(sample) {
  return { x: sample.x, y: sample.y, heading: sample.heading, speed: sample.speed, t: sample.t };
}

function shortestAngle(delta) {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Ten-thousandth precision: far finer than a world unit and small enough to keep the save compact. */
function round(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}
