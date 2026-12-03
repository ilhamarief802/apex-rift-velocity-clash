// Save data that survives a reload. Every read is defensive: a browser with storage disabled, a
// quota error or a half-written record must never break the game, so each call falls back to a
// default and every write is wrapped.

import { STORAGE_KEYS } from './config.js';

let memory = new Map();
let available = null;

function store() {
  if (available === null) {
    try {
      const probe = '__apexrift_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      available = true;
    } catch {
      available = false;
    }
  }
  return available ? window.localStorage : null;
}

export function readJson(key, fallback) {
  const shelf = store();
  if (!shelf) return memory.has(key) ? clone(memory.get(key)) : clone(fallback);
  try {
    const raw = shelf.getItem(key);
    if (raw === null) return clone(fallback);
    const value = JSON.parse(raw);
    return value === null || value === undefined ? clone(fallback) : value;
  } catch {
    return clone(fallback);
  }
}

export function writeJson(key, value) {
  const shelf = store();
  if (!shelf) {
    memory.set(key, clone(value));
    return true;
  }
  try {
    shelf.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    memory.set(key, clone(value));
    return false;
  }
}

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/** The player's saved career: credits, owned cars, installed upgrades, unlocked tracks, medals. */
export function loadProfile(defaults) {
  const saved = readJson(STORAGE_KEYS.profile, null);
  if (!saved || typeof saved !== 'object') return clone(defaults);
  return {
    ...clone(defaults),
    ...saved,
    upgrades: { ...defaults.upgrades, ...(saved.upgrades || {}) },
    cars: { ...defaults.cars, ...(saved.cars || {}) },
    tracks: { ...defaults.tracks, ...(saved.tracks || {}) },
    medals: { ...defaults.medals, ...(saved.medals || {}) },
    bestLaps: { ...defaults.bestLaps, ...(saved.bestLaps || {}) },
    championship: { ...defaults.championship, ...(saved.championship || {}) },
  };
}

export function saveProfile(profile) {
  return writeJson(STORAGE_KEYS.profile, profile);
}

export function clearAll() {
  const shelf = store();
  memory = new Map();
  if (!shelf) return;
  for (const key of Object.values(STORAGE_KEYS)) {
    try {
      shelf.removeItem(key);
    } catch {
      /* a locked store keeps what it has; the session still plays */
    }
  }
}
