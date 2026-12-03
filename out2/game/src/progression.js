// Progression: what the player has unlocked, what their upgrades cost, and how points are awarded.
// Pure data and pure functions, so the menus, the saves and the simulation all agree on one source.

import { CHAMPIONSHIP, MEDALS } from './config.js';
import { CAR_MODELS } from './vehicle.js';

/** A new player's save: the balanced car, no upgrades, nothing unlocked beyond the first circuit. */
export function defaultProfile() {
  return {
    version: 1,
    credits: 0,
    score: 0,
    races: 0,
    wins: 0,
    cars: { kestrel: true, bulwark: true, phantom: false },
    selectedCar: 'kestrel',
    upgrades: { accel: 0, speed: 0, handling: 0, brakes: 0 },
    tracks: { halcyon: true, meridian: false, vellum: false },
    medals: {},
    bestLaps: {},
    championship: { round: 0, points: 0, complete: false, history: [] },
  };
}

/** Upgrade tiers, their cost and what each tier is worth. Four tiers, four systems. */
export const UPGRADES = {
  accel: { label: 'ACCELERATION', max: 4, cost: [120, 200, 320, 480], blurb: '+6% launch and corner-exit pull per tier' },
  speed: { label: 'TOP SPEED', max: 4, cost: [120, 200, 320, 480], blurb: '+5% top speed per tier' },
  handling: { label: 'HANDLING', max: 4, cost: [140, 230, 360, 520], blurb: '+7% grip, +3% steering lock per tier' },
  brakes: { label: 'BRAKING', max: 4, cost: [100, 170, 280, 420], blurb: '+10% brake force per tier' },
};

/** What a single race pays: credits by finishing position, a bonus for a medal and for the best lap. */
export function raceReward(result, track, profile) {
  const position = result.position;
  const base = [0, 260, 180, 140, 110, 90, 70, 60][Math.min(position, 7)] ?? 50;
  const medal = result.medal;
  const medalBonus = medal === MEDALS.gold ? 220 : medal === MEDALS.silver ? 140 : medal === MEDALS.bronze ? 80 : 0;
  const bestLap = result.rows.find((row) => row.isPlayer)?.bestLap ?? null;
  const previousBest = profile.bestLaps[track.id];
  // A record is beating a lap you already had. A first-ever lap on a circuit sets the benchmark, it
  // does not break a record, so it earns no record bonus and says nothing about one.
  const isRecord = bestLap !== null && previousBest !== undefined && bestLap < previousBest;
  const recordBonus = isRecord ? 100 : 0;
  const driftBonus = Math.min(120, Math.round((result.rows.find((r) => r.isPlayer)?.drift || 0) / 40));
  return {
    credits: base + medalBonus + recordBonus + driftBonus,
    base,
    medalBonus,
    recordBonus,
    driftBonus,
    bestLap,
    isRecord,
  };
}

/**
 * Fold a finished race into the save: credits, records, medals, the championship, and whatever the
 * medal unlocks. Returns what changed, so the results screen can announce it.
 */
export function applyRaceResult(profile, result, track) {
  const reward = raceReward(result, track, profile);
  const next = {
    ...profile,
    credits: profile.credits + reward.credits,
    score: profile.score + reward.credits,
    races: profile.races + 1,
    wins: profile.wins + (result.position === 1 ? 1 : 0),
    medals: { ...profile.medals },
    bestLaps: { ...profile.bestLaps },
    tracks: { ...profile.tracks },
    cars: { ...profile.cars },
    championship: { ...profile.championship, history: [...profile.championship.history] },
  };

  // Best lap, kept only if it is actually better.
  if (reward.bestLap !== null && (next.bestLaps[track.id] === undefined || reward.bestLap < next.bestLaps[track.id])) {
    next.bestLaps[track.id] = reward.bestLap;
  }

  // Medal, kept only if it is better than what the circuit already earned.
  const order = { none: 0, bronze: 1, silver: 2, gold: 3 };
  const previous = profile.medals[track.id] || 'none';
  const earned = result.medal === MEDALS.gold ? 'gold' : result.medal === MEDALS.silver ? 'silver' : result.medal === MEDALS.bronze ? 'bronze' : 'none';
  const improved = order[earned] > order[previous];
  if (improved) next.medals[track.id] = earned;

  // Unlocks: a circuit opens the next one, a gold medal opens the handling car.
  const unlocks = [];
  const trackOrder = ['halcyon', 'meridian', 'vellum'];
  const index = trackOrder.indexOf(track.id);
  if (index >= 0 && index + 1 < trackOrder.length) {
    const nextTrack = trackOrder[index + 1];
    if (!next.tracks[nextTrack] && result.position <= 3) {
      next.tracks[nextTrack] = true;
      unlocks.push(`TRACK UNLOCKED: ${nextTrack.toUpperCase()}`);
    }
  }
  if (earned === 'gold' && !next.cars.phantom) {
    next.cars.phantom = true;
    unlocks.push('CAR UNLOCKED: PHANTOM IX');
  }

  // Championship points, when the race is part of the championship.
  if (result.championship) {
    const points = championshipPoints(result.position);
    next.championship = {
      ...next.championship,
      round: Math.min(CHAMPIONSHIP.rounds, next.championship.round + 1),
      points: next.championship.points + points,
      history: [...next.championship.history, { track: track.id, position: result.position, points }],
      complete: next.championship.round + 1 >= CHAMPIONSHIP.rounds,
    };
  }

  return { profile: next, reward, unlocks, medalImproved: improved };
}

/** Points for a finishing position in the championship. */
export function championshipPoints(position) {
  const table = CHAMPIONSHIP.pointsByPosition;
  return table[Math.min(position, table.length) - 1] ?? 0;
}

/** Buy one tier of an upgrade, if it is affordable and not already at the cap. */
export function buyUpgrade(profile, key) {
  const spec = UPGRADES[key];
  if (!spec) return { ok: false, reason: 'unknown upgrade' };
  const level = profile.upgrades[key] || 0;
  if (level >= spec.max) return { ok: false, reason: 'already at maximum' };
  const cost = spec.cost[level];
  if (profile.credits < cost) return { ok: false, reason: `needs ${cost - profile.credits} more credits` };
  return {
    ok: true,
    profile: {
      ...profile,
      credits: profile.credits - cost,
      upgrades: { ...profile.upgrades, [key]: level + 1 },
    },
    cost,
  };
}

/** Select a car, if it is owned. */
export function selectCar(profile, carId) {
  if (!profile.cars[carId]) return { ok: false, profile };
  return { ok: true, profile: { ...profile, selectedCar: carId } };
}

/** The models the player can choose, with their owned state and role. */
export function garageList(profile) {
  return CAR_MODELS.map((model) => ({
    ...model,
    owned: Boolean(profile.cars[model.id]),
    selected: profile.selectedCar === model.id,
  }));
}

/** Total upgrades as a percentage of the maximum, for the menu's progress bar. */
export function upgradeProgress(profile) {
  let have = 0;
  let max = 0;
  for (const key of Object.keys(UPGRADES)) {
    have += profile.upgrades[key] || 0;
    max += UPGRADES[key].max;
  }
  return max === 0 ? 0 : have / max;
}
