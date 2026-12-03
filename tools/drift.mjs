// Headless drift check: does the handbrake actually produce a scored slide, at what speed, and does
// the drift score accrue? Runs the real physics with a steer+handbrake input, no browser needed.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';
import { cornerSpeedAt } from '../game/src/physics.js';

const track = buildTrack(TRACKS[0]);
const race = createRace({ track, carId: process.argv[2] || 'kestrel', upgrades: {}, seedRandom: makeRandom(1) });
const dt = 1 / 60;
const player = race.player;

function line() {
  const near = track.nearest(player.x, player.y);
  const speed = Math.max(0, player.speed);
  const scan = Math.ceil((150 + speed * 1.6) / track.spacing);
  let target = player.topSpeed;
  for (let k = 2; k <= scan; k += 2) {
    const limit = cornerSpeedAt(player, track.samples[(near.index + k) % track.count]);
    const reach = Math.sqrt(limit * limit + 2 * player.brakeForce * 0.86 * k * track.spacing);
    if (reach < target) target = reach;
  }
  target = Math.max(130, Math.min(player.topSpeed, target));
  const aim = track.pointAhead(near.index, 64 + speed * 0.24, -near.lateral * 0.32);
  let err = Math.atan2(aim.y - player.y, aim.x - player.x) - player.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  return { target, err, near };
}

// Phase 1: get up to speed on the line.
let steps = 0;
while (race.state !== 'racing' || player.speed < 600) {
  const l = line();
  stepRace(race, { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, l.err * 2.9)), handbrake: false, nitro: false }, dt);
  steps += 1;
  if (steps > 60 * 40) break;
}
const entrySpeed = player.speed;

// Phase 2: handbrake and full steering — what a player actually does to drift.
let peakSlip = 0;
let driftFrames = 0;
let scoreAtStart = player.driftScore;
let apexSpeed = 0;
for (let i = 0; i < 90; i += 1) {
  const l = line();
  stepRace(race, {
    throttle: 0.85,
    brake: 0,
    steer: 1,
    handbrake: true,
    nitro: false,
  }, dt);
  peakSlip = Math.max(peakSlip, player.slipAngle);
  apexSpeed = Math.max(apexSpeed, player.speed);
  if (player.driftActive) driftFrames += 1;
}
const gained = player.driftScore - scoreAtStart;

console.log(`kestrel  entry ${entrySpeed.toFixed(0)}  peakSlipAngle ${((peakSlip * 180) / Math.PI).toFixed(1)}deg  ` +
  `slipping ${player.slipping.toFixed(2)}  driftActiveFrames ${driftFrames}/90  scoreGained ${gained}  ` +
  `total ${player.driftScore}  nitro ${player.nitro.toFixed(2)}`);
console.log(peakSlip > 0.15 && driftFrames > 10 && gained > 0 ? 'DRIFT OK' : 'DRIFT NOT WORKING');
