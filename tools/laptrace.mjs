// Traces lap bookkeeping: how many times the line was crossed, what each crossing was credited with,
// and whether the total time equals the sum of the laps. Design-time tool.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';
import { cornerSpeedAt } from '../game/src/physics.js';

const track = buildTrack(TRACKS.find((t) => t.id === (process.argv[2] || 'halcyon')));
const race = createRace({ track, carId: 'kestrel', upgrades: {}, seedRandom: makeRandom(3) });
const dt = 1 / 60;
const player = race.player;
const crossings = [];
let lastLap = player.lap;
let lastCp = player.checkpoint;
let steps = 0;

function autopilot() {
  const car = race.player;
  const near = track.nearest(car.x, car.y);
  const speed = Math.max(0, car.speed);
  const scan = Math.ceil((140 + speed * 1.6) / track.spacing);
  let target = car.topSpeed;
  for (let k = 2; k <= scan; k += 2) {
    const limit = cornerSpeedAt(car, track.samples[(near.index + k) % track.count]);
    const reach = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * k * track.spacing);
    if (reach < target) target = reach;
  }
  target = Math.max(120, Math.min(car.topSpeed, target));
  const aim = track.pointAhead(near.index, 64 + speed * 0.24, -near.lateral * 0.32);
  let err = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  const over = speed - target;
  return { throttle: over < -6 ? 1 : 0, brake: over > 0 ? Math.min(1, over / 45) : 0, steer: Math.max(-1, Math.min(1, err * 2.9)), handbrake: false, nitro: false };
}

while (steps < 60 * 400 && !player.finished) {
  stepRace(race, autopilot(), dt);
  steps += 1;
  if (player.lap !== lastLap) {
    crossings.push({ t: (steps / 60).toFixed(2), lap: player.lap, cpBefore: lastCp, lapTimes: player.lapTimes.length });
    lastLap = player.lap;
  }
  lastCp = player.checkpoint;
}

console.log('crossings:', JSON.stringify(crossings, null, 0));
console.log('lapTimes:', player.lapTimes.map((l) => l.toFixed(3)).join(' '));
console.log('sum laps:', player.lapTimes.reduce((a, b) => a + b, 0).toFixed(3), 'finishTime:', player.finishTime.toFixed(3), 'clock:', race.clock.toFixed(3));
console.log('countdown spent:', (3 * 0.75).toFixed(2), 'race.laps:', race.laps);
