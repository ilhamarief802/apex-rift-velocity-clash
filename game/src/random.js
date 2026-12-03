// Deterministic pseudo-random numbers: the same seed always draws the same sequence, so a screenshot
// staged with ?seed=N is reproducible frame for frame, and the opponents' personality spread never
// changes between two runs of the same race.

/** mulberry32: a small, fast, well-distributed 32-bit generator. Returns floats in [0, 1). */
export function makeRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random float in [min, max). */
export function between(random, min, max) {
  return min + (max - min) * random();
}

/** A random integer in [min, max]. */
export function betweenInt(random, min, max) {
  return Math.floor(min + (max - min + 1) * random()) | 0;
}

/** Pick one element of a list. */
export function pick(random, list) {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** A stable 32-bit hash of a string, so a track name can seed its own decoration pattern. */
export function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
