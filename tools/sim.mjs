// Headless race simulation: runs the real physics and AI with no browser, so braking points, lap
// times and field spread can be measured before anything is drawn.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace, formatTime } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';
import { RACE } from '../game/src/config.js';

const dt = 1 / 60;
const trackId = process.argv[2] || 'halcyon';
const carId = process.argv[3] || 'kestrel';
const track = buildTrack(TRACKS.find((t) => t.id === trackId));
const race = createRace({ track, carId, upgrades: {}, seedRandom: makeRandom(12345) });

// A simple autopilot for the player, so the simulation measures the field, not an idle car.
function autopilot(race) {
  const car = race.player;
  const nearest = track.nearest(car.x, car.y);
  let limit = Infinity;
  const steps = Math.ceil((140 + car.speed * 0.45) / track.spacing);
  for (let k = 2; k <= steps; k += 2) {
    const s = track.samples[(nearest.index + k) % track.count];
    const allowed = Math.sqrt((car.grip * 26) / Math.max(1e-5, s.curveStrength)) * 4.6;
    if (allowed < limit) limit = allowed;
  }
  const target = Math.min(car.topSpeed, Math.max(170, limit * 1.02));
  const aim = track.pointAhead(nearest.index, 60 + car.speed * 0.2, 0);
  let err = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  return {
    throttle: car.speed < target ? 1 : 0,
    brake: car.speed > target * 1.04 ? 1 : 0,
    steer: Math.max(-1, Math.min(1, err * 2.6)),
    handbrake: false,
    nitro: false,
  };
}

let steps = 0;
const maxSteps = 60 * 260;
// Run until every car has finished, not just the player. Stopping at the player's flag made rivals
  // read as "DNF" and their lap times look a lap down, which is a lie about the race: they are still
  // driving. A tool whose output misstates the simulation is worse than no tool.
  while (steps < maxSteps && !race.cars.every((c) => c.finished)) {
  stepRace(race, autopilot(race), dt);
  steps += 1;
}

console.log(`track ${trackId}  car ${carId}  sim ${(steps / 60).toFixed(1)}s  state ${race.state}`);
// Classify from the cars themselves, not from `race.results`: that snapshot was built when the player
// crossed the line, so reading it after the field has finished reports every rival as a non-finisher.
const classified = [...race.cars].sort((a, b) => {
  if (a.finished && b.finished) return a.finishTime - b.finishTime;
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.progress - a.progress;
});
for (const [index, car] of classified.entries()) {
  const row = {
    position: index + 1,
    name: car === race.player ? 'YOU' : car.name,
    finished: car.finished,
    time: car.finishTime,
    laps: car.lapTimes,
    bestLap: car.bestLap,
    drift: car === race.player ? car.driftScore : 0,
  };
  console.log(
    `  P${row.position} ${String(row.name).padEnd(8)} ${row.finished ? formatTime(row.time) : 'DNF     '} ` +
    `laps ${row.laps.map((l) => l.toFixed(2)).join(' ')}  best ${row.bestLap ? formatTime(row.bestLap) : '--'}  drift ${row.drift}`,
  );
}
console.log('  track length', track.length, 'par', track.par, 'laps', race.laps);
