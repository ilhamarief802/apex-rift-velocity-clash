// The rivals. Each one drives the same physics as the player: it looks a braking distance down the
// racing line, picks a target speed from the corner it is about to enter, and steers toward a point
// ahead. Their differences are real — braking point, how hard they commit, how much room they give —
// so the field strings out the way a race does, and a careful player can pass and be passed.

import { createCar, stepCar, baseSpec, cornerSpeedAt } from './physics.js';
import { findModel } from './vehicle.js';
import { between } from './random.js';

/**
 * How fast this car may be going at the sample `index`, from the corner's radius. The same function
 * the player's physics uses, so a rival's braking is a real limit, not a scripted slowdown.
 */
function cornerLimit(car, track, index) {
  return cornerSpeedAt(car, track.samples[index]);
}

export function createOpponent(rival, pose, upgrades, seedRandom) {
  const model = findModel(rival.car);
  const car = createCar(baseSpec(model), pose, upgrades);
  car.inputSource = 'ai';
  car.rival = rival;
  car.name = rival.name;
  car.color = rival.color;
  car.skill = rival.skill;
  car.aggression = rival.aggression;
  car.brakePoint = rival.brakePoint;
  car.laneBias = rival.laneBias;
  car.random = seedRandom;
  car.rubber = 0;
  car.stuckFor = 0;
  car.recoverFor = 0;
  car.reverseFor = 0;
  return car;
}

/**
 * One AI step. `race` supplies the live field (for blocking and drafting), `progress` is the
 * fraction of a lap the car has covered, and `leaderProgress` the race leader's.
 */
export function driveOpponent(car, track, race, dt) {
  const nearest = track.nearest(car.x, car.y);
  let index = nearest.index;

  // Recover: a car that has slid off or been spun around reverses out and rejoins, rather than
  // grinding against a barrier forever. This is the only place the AI is allowed to be slow.
  if (car.recoverFor > 0) {
    car.recoverFor -= dt;
    stepCar(car, { throttle: -0.6, brake: 0, steer: -0.5, handbrake: false, nitro: false }, dt, { offRoad: true });
    return nearest;
  }
  if (car.reverseFor > 0) {
    car.reverseFor -= dt;
    stepCar(car, { throttle: -1, brake: 0, steer: 0.4, handbrake: false, nitro: false }, dt, { offRoad: !nearest.onRoad });
    return nearest;
  }

  // A car pinned against geometry for a moment is pushed toward the road centre next step.
  if (Math.abs(car.forwardSpeed) < 24 && !car.finished) {
    car.stuckFor += dt;
    if (car.stuckFor > 1.1) {
      car.stuckFor = 0;
      car.recoverFor = 1.0;
      return nearest;
    }
  } else {
    car.stuckFor = 0;
  }

  // Braking point: walk the road ahead and keep the limit hardest to reach. A limit `d` away is
  // discounted by the speed the car can still shed before it gets there (v^2 = limit^2 + 2*a*d), so
  // the rival brakes exactly when it must and not a moment sooner. `brakePoint` scales the horizon:
  // a late braker sees less road and enters hotter, which is where its mistakes come from.
  const speed = Math.max(60, car.speed);
  const horizon = (150 + speed * 1.5) * car.brakePoint;
  const scanSteps = Math.ceil(horizon / track.spacing);
  const decel = car.brakeForce * 0.88 * car.skill;
  let targetSpeed = car.topSpeed;
  for (let k = 2; k <= scanSteps; k += 2) {
    const probe = (index + k) % track.count;
    const limit = cornerLimit(car, track, probe) * car.skill;
    const reachable = Math.sqrt(limit * limit + 2 * decel * k * track.spacing);
    if (reachable < targetSpeed) targetSpeed = reachable;
  }
  const tightest = track.samples[(index + Math.round(90 / track.spacing)) % track.count].curveStrength;
  targetSpeed = Math.max(110, Math.min(car.topSpeed, targetSpeed));

  // Rubber band: a car behind the leader is allowed a little more, the leader a little less, so the
  // field keeps its shape instead of dissolving into a time trial.
  const gap = race.leaderProgress - car.progress;
  const band = gap > 0.02 ? Math.min(0.05, gap * 0.18) : -Math.min(0.022, -gap * 0.07);
  car.rubber += (band - car.rubber) * Math.min(1, dt * 1.2);
  const speedTarget = targetSpeed * (1 + car.rubber);

  // Proportional pedals: squeeze the brake to the size of the overshoot, feed the throttle back in
  // as it closes. A digital on/off pair wastes the tyre and makes a rival look like a robot.
  const over = car.speed - speedTarget;
  const brake = over > 0 ? Math.min(1, over / 40) : 0;
  const throttle = over < -8 ? 1 : 0;

  // Steering: aim at a point a short distance ahead, on the line, adjusted to take a corner tighter
  // or wider and to slip past the car in front.
  const lane = laneChoice(car, track, race, nearest);
  const aimDistance = 46 + Math.abs(car.speed) * 0.22;
  const aim = track.pointAhead(index, aimDistance, lane + nearest.lateral * 0.12);
  const desiredHeading = Math.atan2(aim.y - car.y, aim.x - car.x);
  let error = desiredHeading - car.heading;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;

  // Prevent oversteer oscillation: the steer input saturates before the error does.
  const steer = Math.max(-1, Math.min(1, error * 2.6));

  // A rival pushes the handbrake in the tightest corners, using its own grip budget as the signal.
  const tight = track.samples[(index + Math.round(70 / track.spacing)) % track.count].curveStrength;
  const handbrake = tight > 0.0075 && car.speed > 320 && car.skill > 0.9 && car.aggression > 0.7;

  // Nitro: spent on the longest straight, never in a corner, and only when it has enough left.
  const straightAhead = track.samples[(index + Math.round(260 / track.spacing)) % track.count].curveStrength < 0.0016;
  const nitro = car.nitro > 0.2 && straightAhead && car.speed > 420 && car.aggression > 0.85;
  car.nitroActive = nitro;

  const surface = { offRoad: !nearest.onRoad };
  stepCar(car, { throttle, brake: brake ? 1 : 0, steer, handbrake, nitro }, dt, surface);
  return nearest;
}

/** Where across the road this car wants to be, in the road's half-widths (-1 is the left kerb). */
function laneChoice(car, track, race, nearest) {
  let lane = car.laneBias;

  // Overtake: if a slower car is close ahead in this line, move to the side with more room.
  for (const other of race.cars) {
    if (other === car || other.finished) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * nearest.tangent.x + dy * nearest.tangent.y;
    if (ahead < 6 || ahead > 150) continue;
    const side = dx * nearest.normal.x + dy * nearest.normal.y;
    if (Math.abs(side) > track.halfWidth * 0.9) continue;
    const relativeSpeed = car.forwardSpeed - other.forwardSpeed;
    if (relativeSpeed < -10) continue;
    lane = side < 0 ? 0.62 : -0.62;
    break;
  }

  // Return to the line once the way is clear, and honour the track's tightest point.
  const cornerAhead = track.samples[(nearest.index + Math.round(120 / track.spacing)) % track.count].curveStrength;
  lane *= cornerAhead > 0.004 ? 0.45 : 1;
  return lane * track.halfWidth * 0.72;
}

export { cornerLimit, between };
