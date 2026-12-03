// Per-car pace report: each car's own lap times and average speed, so a slow rival is visible as a
// number rather than a hunch. Design-time tool.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';
import { cornerSpeedAt } from '../game/src/physics.js';

const track = buildTrack(TRACKS.find((t) => t.id === (process.argv[2] || 'halcyon')));
const race = createRace({ track, carId: 'kestrel', upgrades: {}, seedRandom: makeRandom(20261203) });
const dt = 1 / 60;

function autopilot() {
  const car = race.player;
  const nearest = track.nearest(car.x, car.y);
  const speed = Math.max(0, car.speed);
  const steps = Math.ceil((140 + speed * 1.6) / track.spacing);
  let target = car.topSpeed;
  for (let k = 2; k <= steps; k += 2) {
    const limit = cornerSpeedAt(car, track.samples[(nearest.index + k) % track.count]);
    const reachable = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * k * track.spacing);
    if (reachable < target) target = reachable;
  }
  target = Math.max(120, Math.min(car.topSpeed, target));
  const aim = track.pointAhead(nearest.index, 64 + speed * 0.24, -nearest.lateral * 0.32);
  let error = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;
  const over = speed - target;
  return {
    throttle: over < -6 ? 1 : 0,
    brake: over > 0 ? Math.min(1, over / 45) : 0,
    steer: Math.max(-1, Math.min(1, error * 2.9)),
    handbrake: false,
    nitro: false,
  };
}

const travel = new Map();
const frames = new Map();
let steps = 0;
while (steps < 60 * 400 && !race.cars.every((c) => c.finished)) {
  const before = new Map(race.cars.map((c) => [c, { x: c.x, y: c.y }]));
  stepRace(race, autopilot(), dt);
  for (const c of race.cars) {
    if (c.finished) continue;
    const b = before.get(c);
    travel.set(c, (travel.get(c) || 0) + Math.hypot(c.x - b.x, c.y - b.y));
    frames.set(c, (frames.get(c) || 0) + dt);
  }
  steps += 1;
}

for (const c of race.cars) {
  const t = travel.get(c) || 0;
  const f = frames.get(c) || 1;
  const laps = c.lapTimes.length ? c.lapTimes.map((l) => l.toFixed(2)).join('/') : '-';
  console.log(
    `${(c === race.player ? 'YOU' : c.name).padEnd(8)} ${c.finished ? 'FIN ' + c.finishTime.toFixed(2) : 'DNF'} ` +
    `laps ${laps.padEnd(20)} avgSpd ${(t / f).toFixed(0).padStart(4)} skill ${c.skill ?? '-'} bp ${c.brakePoint ?? '-'} ` +
    `prog ${c.progress.toFixed(2)}`,
  );
}
