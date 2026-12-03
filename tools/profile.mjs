// Measures what makes a corner matter: how much speed a car actually sheds, how much of the race is
// spent on the brake, and how tight the tightest corner is relative to the car. Every number here is
// measured from a full simulated race, never estimated. Design-time tool, not shipped.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';
import { cornerSpeedAt } from '../game/src/physics.js';

// Arguments: <track-id|all> <car-id|all>
const trackArg = process.argv[2] || 'all';
const carArg = process.argv[3] || 'all';
const CAR_IDS = ['kestrel', 'bulwark', 'phantom'];

/**
 * A clean-line autopilot: the player's stand-in, so the profile measures the circuit, not an idle car.
 * It brakes on a real braking point — it looks down the road, finds the slowest limit ahead, and only
 * puts the brake on when the distance left is no more than the distance needed to shed the speed —
 * which is exactly the skill the circuit is meant to reward.
 */
function autopilot(race, track) {
  const car = race.player;
  const nearest = track.nearest(car.x, car.y);
  const speed = Math.max(0, car.speed);

  // Walk the road ahead and keep the limit that is hardest to reach: a limit far away is discounted
  // by how much speed the car can still lose before it gets there.
  const horizon = 140 + speed * 1.6;
  const steps = Math.ceil(horizon / track.spacing);
  let target = car.topSpeed;
  for (let k = 2; k <= steps; k += 2) {
    const distance = k * track.spacing;
    const sample = track.samples[(nearest.index + k) % track.count];
    const limit = cornerSpeedAt(car, sample);
    // The fastest the car may be *here* and still make that limit: v^2 = limit^2 + 2*a*d.
    const reachable = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * distance);
    if (reachable < target) target = reachable;
  }
  target = Math.max(120, Math.min(car.topSpeed, target));

  const ahead = 64 + speed * 0.24;
  const aim = track.pointAhead(nearest.index, ahead, -nearest.lateral * 0.32);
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

function run(trackId, carId) {
  const track = buildTrack(TRACKS.find((t) => t.id === trackId));
  const race = createRace({ track, carId, upgrades: {}, seedRandom: makeRandom(20261203) });
  const dt = 1 / 60;
  let steps = 0;
  let peak = 0;
  let brakeSeconds = 0;
  let raceSeconds = 0;
  let minCornerSpeed = Infinity;
  let offRoadSeconds = 0;
  let wallHits = 0;
  let spins = 0;
  const speeds = [];
  let lastSpeed = null;

  while (steps < 60 * 420 && !race.cars.every((c) => c.finished)) {
    const control = autopilot(race, track);
    if (race.state === 'racing' || race.state === 'finished') {
      const car = race.player;
      const nearest = track.nearest(car.x, car.y);
      if (!car.finished) {
        peak = Math.max(peak, car.speed);
        speeds.push(car.speed);
        raceSeconds += dt;
        // Braking is measured as real deceleration under a brake input, not as a pedal being held:
        // a driver who lifts off a straight is not braking, and only shedding speed counts.
        if (control.brake > 0.02 && lastSpeed !== null && car.speed < lastSpeed - 0.25) brakeSeconds += dt;
        lastSpeed = car.speed;
        if (!nearest.onRoad) offRoadSeconds += dt;
        if (nearest.curveStrength > 0.0012) minCornerSpeed = Math.min(minCornerSpeed, car.speed);
        if (car.wallHit > 0.1) wallHits += 1;
        if (Math.abs(car.slipAngle) > 1.0) spins += 1;
      }
    }
    stepRace(race, control, dt);
    steps += 1;
  }

  const car = race.player;
  const minRadius = 1 / Math.max(...track.samples.map((s) => Math.max(1e-9, s.curveStrength)));
  // Classify the whole field from the cars themselves, so a rival still on the road is measured, not
  // assumed to have retired.
  const classified = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  const rows = classified.map((c, i) => ({
    position: i + 1,
    name: c === car ? 'YOU' : c.name,
    finished: c.finished,
    time: c.finished ? c.finishTime : null,
    bestLap: c.bestLap,
    progress: c.progress,
  }));
  const spread = rows.length >= 2 && rows.every((r) => r.finished)
    ? rows[rows.length - 1].time - rows[0].time
    : null;

  return {
    trackId, carId,
    finished: race.state === 'finished',
    raceSeconds,
    peak,
    brakeSeconds,
    brakeShare: raceSeconds > 0 ? brakeSeconds / raceSeconds : 0,
    avgSpeed: speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0,
    p10: speeds.length ? [...speeds].sort((a, b) => a - b)[Math.floor(speeds.length * 0.1)] : 0,
    minCornerSpeed: minCornerSpeed === Infinity ? null : minCornerSpeed,
    cornerShare: minCornerSpeed === null ? 0 : minCornerSpeed / car.topSpeed,
    minRadius,
    len: track.length,
    offRoadShare: raceSeconds > 0 ? offRoadSeconds / raceSeconds : 0,
    wallHits,
    spins,
    rows,
    spread,
    position: race.results ? race.results.position : null,
  };
}

const tracks = trackArg === 'all' ? TRACKS.map((t) => t.id) : [trackArg];
const cars = carArg === 'all' ? CAR_IDS : [carArg];

for (const trackId of tracks) {
  console.log(`\n=== ${trackId.toUpperCase()} ===`);
  for (const carId of cars) {
    const r = run(trackId, carId);
    const ok = r.brakeShare >= 0.08 && r.brakeShare <= 0.15 ? 'BRAKE-OK' : 'BRAKE-MISS';
    const tight = r.cornerShare > 0 && r.cornerShare < 0.65 ? 'CORNER-OK' : 'CORNER-MISS';
    console.log(
      `${carId.padEnd(8)} ${r.finished ? 'FIN' : 'DNF'} ${r.raceSeconds.toFixed(1).padStart(6)}s ` +
      `brake ${(r.brakeShare * 100).toFixed(1).padStart(5)}% ${ok}  ` +
      `peak ${r.peak.toFixed(0).padStart(4)} avg ${r.avgSpeed.toFixed(0).padStart(4)} p10 ${r.p10.toFixed(0).padStart(4)}  ` +
      `corner ${r.minCornerSpeed ? r.minCornerSpeed.toFixed(0) : '-'} (${(r.cornerShare * 100).toFixed(0)}%) ${tight}  ` +
      `minR ${r.minRadius.toFixed(0)} len ${r.len}  ` +
      `offroad ${(r.offRoadShare * 100).toFixed(1)}% walls ${r.wallHits} spins ${r.spins}`,
    );
    if (r.rows.length) {
      console.log(
        '         order ' + r.rows.map((row) => `${row.position}.${row.name}${row.finished ? '' : '(DNF)'}`).join(' ') +
        (r.spread !== null ? `  spread ${r.spread.toFixed(2)}s` : ''),
      );
    }
  }
}
