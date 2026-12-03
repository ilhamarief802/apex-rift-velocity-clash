// Vehicle physics: a simple, readable arcade model on a 2D plane. Each car carries a position, a
// heading, a velocity vector and a steering angle; grip decides how much of that velocity the tyres
// can turn. That single number is what separates the cars, makes a drift a decision, and lets a
// corner be lost by braking late.

import { PHYSICS } from './config.js';

const TAU = Math.PI * 2;

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/** A car's tuned performance envelope, before upgrades are applied. */
export function baseSpec(model) {
  return {
    id: model.id,
    name: model.name,
    accent: model.accent,
    accentDim: model.accentDim,
    body: model.body,
    silhouette: model.silhouette,
    topSpeed: model.topSpeed,
    accel: model.accel,
    brake: model.brake,
    grip: model.grip,
    driftGrip: model.driftGrip,
    turnRate: model.turnRate,
    mass: model.mass,
    length: model.length,
    width: model.width,
    nitroPower: model.nitroPower,
  };
}

/**
 * Make a live car from a spec and a starting pose. `upgrades` multiplies the envelope the garage
 * sells, so two cars on the same track with different builds feel different.
 */
export function createCar(spec, pose, upgrades = {}) {
  const power = 1 + (upgrades.accel || 0) * 0.06;
  const speed = 1 + (upgrades.speed || 0) * 0.05;
  const grip = 1 + (upgrades.handling || 0) * 0.07;
  const brake = 1 + (upgrades.brakes || 0) * 0.1;
  return {
    spec,
    mass: spec.mass,
    length: spec.length,
    width: spec.width,
    topSpeed: spec.topSpeed * speed,
    accel: spec.accel * power,
    brakeForce: spec.brake * brake,
    grip: spec.grip * grip,
    driftGrip: spec.driftGrip * grip,
    turnRate: spec.turnRate * (1 + (upgrades.handling || 0) * 0.03),
    nitroPower: spec.nitroPower,

    x: pose.x,
    y: pose.y,
    heading: pose.heading,
    vx: pose.vx ?? 0,
    vy: pose.vy ?? 0,
    steer: 0,
    throttle: 0,
    brakeInput: 0,
    throttleVisual: 0,
    brakeVisual: 0,
    nitro: 1,
    nitroActive: false,
    slipping: 0,
    driftAngle: 0,
    onRoad: true,
    speed: 0,
    forwardSpeed: 0,
    slipAngle: 0,
    wallHit: 0,
    lastImpact: 0,
    inputSource: 'player',
    finished: false,
    finishTime: 0,
    finishPosition: 0,
  };
}

/**
 * Advance one car by `dt` seconds. `control` holds what the driver asked for this step:
 * throttle 0..1, brake 0..1, steer -1..1 (left negative), handbrake boolean, nitro boolean.
 * `surface` says whether all four wheels are on the road.
 */
export function stepCar(car, control, dt, surface) {
  const spec = car.spec;
  car.throttle = clamp01(control.throttle);
  car.brakeInput = clamp01(control.brake);
  car.steer = clamp(control.steer, -1, 1);

  // Smooth the pedal readouts so the HUD bars and the brake lights move like hardware, not a bitmask.
  car.throttleVisual += (car.throttle - car.throttleVisual) * Math.min(1, dt * 14);
  car.brakeVisual += (car.brakeInput - car.brakeVisual) * Math.min(1, dt * 18);

  const gripScale = surface.offRoad ? PHYSICS.offRoadGripScale : 1;
  const topSpeed = car.topSpeed * (surface.offRoad ? PHYSICS.offRoadSpeedCap : 1);

  // Steering angle: full lock at rest, tightened as the speed rises so the car is stable flat out.
  const speedFrac = Math.min(1, Math.abs(car.forwardSpeed) / Math.max(1, car.topSpeed));
  const lock = spec.turnRate * (1 - 0.52 * speedFrac);
  const handbrake = control.handbrake && car.forwardSpeed > 40;
  car.steerApplied = car.steer * lock * (handbrake ? 1.28 : 1);

  const cosH = Math.cos(car.heading);
  const sinH = Math.sin(car.heading);
  let forward = car.vx * cosH + car.vy * sinH;
  let lateral = -car.vx * sinH + car.vy * cosH;

  // Drive: an engine pull that fades as the car nears its top speed.
  const headroom = Math.max(0, 1 - forward / topSpeed);
  forward += car.throttle * car.accel * headroom * (car.nitroActive ? car.nitroPower : 1) * dt;

  // Brake: a decelerating force, and reverse only once the car has actually stopped.
  if (car.brakeInput > 0) {
    if (forward > 1) forward = Math.max(0, forward - car.brakeForce * car.brakeInput * dt);
    else forward = Math.max(-topSpeed * 0.28, forward - car.brakeForce * 0.45 * car.brakeInput * dt);
  }

  // Coasting losses: rolling resistance and aerodynamic drag, in that order of importance.
  const drag = PHYSICS.rollingResist * (surface.offRoad ? PHYSICS.offRoadDragScale : 1) + PHYSICS.airDrag * forward * forward;
  if (Math.abs(forward) > 0.5) forward -= Math.sign(forward) * Math.min(Math.abs(forward), drag * dt);

  // Yaw: the front wheels turn the car only as fast as the speed allows, and the slide angle is
  // what the tyres cannot hold. A handbrake drops lateral grip; the car keeps moving along its
  // old vector while the nose comes round, which is exactly what a drift looks like from above.
  const yawAuthority = Math.min(1, Math.abs(forward) / 170);
  const yaw = car.steerApplied * yawAuthority * Math.sign(forward || 1);
  const turn = yaw * dt;

  // The frame that matters is the one the car had *before* the nose moved. In it, the car's own
  // forward speed stays its forward speed; only the lateral part is what the tyres failed to hold,
  // so only that part is reduced. Rotating first and then decaying would decay the forward speed
  // too, which is why a handbrake would produce almost no slide at all.
  const grip = (handbrake ? car.driftGrip : car.grip) * gripScale;
  lateral *= Math.exp(-grip * dt);

  // Rotate the tyre frame under the unchanged world velocity: the nose turned by `turn`, so relative
  // to the new heading part of the old forward speed is now sideways. That is the slide.
  const cosT = Math.cos(turn);
  const sinT = Math.sin(turn);
  const newForward = forward * cosT + lateral * sinT;
  const newLateral = lateral * cosT - forward * sinT;
  car.heading = wrapAngle(car.heading + turn);
  forward = newForward;
  lateral = newLateral;

  // Self-aligning torque: real tyres pull the car back toward the direction it is actually travelling,
  // which is what turns a spin into a drift. Without it the car keeps rotating until it is sideways
  // and has lost all its speed; with it, a slide settles into an angle you can hold and steer.
  if (Math.abs(forward) > 40) {
    const align = Math.atan2(lateral, Math.abs(forward));
    const over = Math.max(0, Math.abs(align) - 0.32);
    const restoring = Math.min(1, over * 2.2) * 5.4 * Math.sign(align);
    // Applied against the slide, scaled by speed so a slow car is not yanked around.
    const authority = Math.min(1, Math.abs(forward) / 320);
    car.heading = wrapAngle(car.heading - restoring * authority * dt * Math.sign(forward || 1));
  }

  car.vx = forward * Math.cos(car.heading) - lateral * Math.sin(car.heading);
  car.vy = forward * Math.sin(car.heading) + lateral * Math.cos(car.heading);

  car.speed = Math.hypot(car.vx, car.vy);
  car.forwardSpeed = forward;
  car.slipAngle = Math.abs(forward) > 30 ? Math.atan2(Math.abs(lateral), Math.abs(forward)) : 0;
  car.slipping = clamp01((car.slipAngle - 0.1) / 0.5);

  // Nitro drains while held and refills slowly, so it is a resource, not a toggle.
  if (car.nitroActive) car.nitro = Math.max(0, car.nitro - 0.34 * dt);

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.wallHit = Math.max(0, car.wallHit - dt * 4);
  car.lastImpact = Math.max(0, car.lastImpact - dt * 2);
  return car;
}

/** Push a car back onto the road after it has crossed a wall, losing speed in the process. */
export function resolveWall(car, nearest, track) {
  const limit = track.halfWidth - car.width * 0.34;
  const lateral = nearest.lateral;
  if (Math.abs(lateral) <= limit) return false;

  const over = Math.abs(lateral) - limit;
  const sign = Math.sign(lateral);
  // Put the car back inside, along the road's normal.
  car.x -= nearest.normal.x * over * sign;
  car.y -= nearest.normal.y * over * sign;

  // Reflect the velocity about the wall's surface and scrub the rest.
  const toWall = { x: nearest.normal.x * sign, y: nearest.normal.y * sign };
  const into = car.vx * toWall.x + car.vy * toWall.y;
  if (into > 0) {
    const impact = Math.min(1, into / 420);
    car.vx -= toWall.x * into * (1 + PHYSICS.wallRestitution);
    car.vy -= toWall.y * into * (1 + PHYSICS.wallRestitution);
    const scrub = 1 - PHYSICS.wallScrapeSpeedLoss * impact;
    car.vx *= scrub;
    car.vy *= scrub;
    car.wallHit = Math.max(car.wallHit, impact);
    car.lastImpact = 0.6 * impact;
    // A scrape knocks the nose off line, which is what makes a barrier costly.
    car.heading += nearest.normal.x * -sign * 0 * impact;
    return impact > 0.06;
  }
  return false;
}

/** Two cars pushing each other apart, with a little momentum exchanged. */
export function resolveCarPair(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = (a.length + b.length) * 0.31;
  if (dist <= 0.0001 || dist >= minDist) return 0;

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;
  const totalMass = a.mass + b.mass;

  a.x -= nx * overlap * (b.mass / totalMass);
  a.y -= ny * overlap * (b.mass / totalMass);
  b.x += nx * overlap * (a.mass / totalMass);
  b.y += ny * overlap * (a.mass / totalMass);

  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relative < 0) {
    const impulse = (-(1 + PHYSICS.carRestitution) * relative) / (1 / a.mass + 1 / b.mass);
    a.vx -= (impulse / a.mass) * nx;
    a.vy -= (impulse / a.mass) * ny;
    b.vx += (impulse / b.mass) * nx;
    b.vy += (impulse / b.mass) * ny;
    return Math.min(1, Math.abs(relative) / 300);
  }
  return 0;
}

/**
 * The fastest a car can hold a corner of `radius` world units, and the reason a brake pedal is
 * needed at all. Two ceilings, whichever is lower:
 *
 *   grip      the tyres' lateral capacity: v^2 / R <= grip * GRIP_TO_ACCEL
 *   steering  the geometry: a car turns at `turnRate` rad/s at rest, tightening as v rises, so
 *             v / R <= turnRate * (1 - LOCK_FADE * v / topSpeed), solved for v
 *
 * A hairpin (R 200) caps a fast car near a third of its top speed; a long sweeper (R 1200) lets it
 * run. That difference is what makes corner entry a decision rather than decoration.
 */
export function corneringSpeed(car, radius) {
  const r = Math.max(120, radius);
  const gripLimited = Math.sqrt(car.grip * GRIP_TO_ACCEL * r);
  const fade = (LOCK_FADE * car.turnRate) / car.topSpeed;
  const steeringLimited = car.turnRate / (1 / r + fade);
  return Math.min(gripLimited, steeringLimited);
}

/** Grip expressed as lateral acceleration, in world units a second squared. */
export const GRIP_TO_ACCEL = 60;

/** How much of full steering lock a car gives up at top speed. */
export const LOCK_FADE = 0.52;

/** The cornering speed at a sample of the track, from its smoothed curvature. */
export function cornerSpeedAt(car, sample) {
  const curvature = Math.max(1e-9, sample.curveStrength);
  return corneringSpeed(car, 1 / curvature);
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

export { wrapAngle, clamp, clamp01 };
