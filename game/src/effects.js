// Particles and skid marks: tyre smoke while a car slides, sparks when it scrapes a barrier, speed
// lines that stretch with velocity, and the rubber it leaves on the road. Everything is pooled, so a
// long race never allocates its way into a stutter.

import { PHYSICS } from './config.js';

/** A fixed-size pool of smoke and spark particles. */
export function createEffects() {
  return {
    particles: [],
    skidMarks: [],
    speedLines: [],
    driftFlash: 0,
    impactFlash: 0,
    lapFlash: 0,
    time: 0,
  };
}

function spawn(effects, particle) {
  if (effects.particles.length >= PHYSICS.particleBudget) effects.particles.shift();
  effects.particles.push(particle);
}

/** Emit smoke and rubber from a car's rear tyres while it slides. */
export function emitDrift(effects, car, dt) {
  const intensity = car.slipping;
  if (intensity < 0.12) return;
  const rate = 90 * intensity;
  effects.driftAccum = (effects.driftAccum || 0) + rate * dt;
  while (effects.driftAccum >= 1) {
    effects.driftAccum -= 1;
    const back = -car.length * 0.31;
    const side = (Math.random() < 0.5 ? -1 : 1) * car.width * 0.42;
    const cos = Math.cos(car.heading);
    const sin = Math.sin(car.heading);
    const x = car.x + cos * back - sin * side;
    const y = car.y + sin * back + cos * side;
    spawn(effects, {
      kind: 'smoke',
      x, y,
      vx: car.vx * 0.12 + (Math.random() - 0.5) * 40,
      vy: car.vy * 0.12 + (Math.random() - 0.5) * 40,
      life: 0.55 + Math.random() * 0.5,
      maxLife: 1.05,
      size: 5 + Math.random() * 9 + intensity * 8,
      grow: 26,
      color: car.color || '#cfe0f5',
    });
  }
  // Rubber on the road.
  const markStep = 1 / 60;
  effects.skidAccum = (effects.skidAccum || 0) + dt;
  if (effects.skidAccum >= markStep * 2) {
    effects.skidAccum = 0;
    for (const side of [-1, 1]) {
      const back = -car.length * 0.31;
      const lat = car.width * 0.42 * side;
      const cos = Math.cos(car.heading);
      const sin = Math.sin(car.heading);
      effects.skidMarks.push({
        x: car.x + cos * back - sin * lat,
        y: car.y + sin * back + cos * lat,
        life: PHYSICS.skidMarkLifeSec,
        width: car.width * 0.17,
        alpha: 0.16 + intensity * 0.3,
      });
    }
    while (effects.skidMarks.length > PHYSICS.maxSkidMarks) effects.skidMarks.shift();
  }
}

/** Sparks and dust when a car hits something. */
export function emitImpact(effects, car, strength) {
  const count = Math.round(6 + strength * 22);
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 240 * strength;
    spawn(effects, {
      kind: 'spark',
      x: car.x + (Math.random() - 0.5) * car.length * 0.5,
      y: car.y + (Math.random() - 0.5) * car.width * 0.7,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.18 + Math.random() * 0.35,
      maxLife: 0.53,
      size: 1.6 + Math.random() * 2.4,
      color: Math.random() < 0.5 ? '#ffd24a' : '#ff7a1a',
    });
  }
  effects.impactFlash = Math.min(1, effects.impactFlash + strength * 0.8);
}

/** Speed lines: streaks around the edges of the frame that lengthen as the car goes faster. */
export function updateSpeedLines(effects, car, viewW, viewH, dt) {
  const speedFrac = Math.min(1, car.speed / Math.max(1, car.topSpeed));
  const wanted = Math.round(speedFrac * speedFrac * 34);
  while (effects.speedLines.length < wanted) {
    effects.speedLines.push({
      angle: Math.random() * Math.PI * 2,
      radius: 0.55 + Math.random() * 0.5,
      len: 0.06 + Math.random() * 0.22,
      width: 1 + Math.random() * 2,
      alpha: 0.1 + Math.random() * 0.26,
    });
  }
  while (effects.speedLines.length > wanted) effects.speedLines.pop();
  effects.speedFrac = speedFrac;
}

/** Draw the skid marks, then the particles. Called inside the camera transform. */
export function drawSkidMarks(ctx, effects) {
  ctx.save();
  for (const mark of effects.skidMarks) {
    ctx.globalAlpha = (mark.life / PHYSICS.skidMarkLifeSec) * mark.alpha;
    ctx.fillStyle = '#04070e';
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, mark.width * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawParticles(ctx, effects) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of effects.particles) {
    const t = p.life / p.maxLife;
    if (p.kind === 'smoke') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.24 * t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size + (1 - t) * p.grow, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
    } else {
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * t + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Draw the speed lines in screen space, after the world, so they read as camera motion. */
export function drawSpeedLines(ctx, effects, viewW, viewH) {
  if (!effects.speedLines.length) return;
  const cx = viewW / 2;
  const cy = viewH / 2;
  const reach = Math.hypot(cx, cy);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#bff4ff';
  ctx.lineCap = 'round';
  for (const line of effects.speedLines) {
    const a = line.angle;
    const r0 = reach * line.radius;
    const r1 = r0 + reach * line.len;
    ctx.globalAlpha = line.alpha;
    ctx.lineWidth = line.width;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/** Advance every effect by one fixed step. */
export function stepEffects(effects, dt) {
  effects.time += dt;
  for (const p of effects.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - dt * 1.6;
    p.vy *= 1 - dt * 1.6;
    if (p.kind === 'spark') p.vy += 120 * dt;
  }
  effects.particles = effects.particles.filter((p) => p.life > 0);

  for (const mark of effects.skidMarks) mark.life -= dt;
  if (effects.skidMarks.length && effects.skidMarks[0].life <= 0) {
    effects.skidMarks = effects.skidMarks.filter((m) => m.life > 0);
  }

  effects.driftFlash = Math.max(0, effects.driftFlash - dt * 2);
  effects.impactFlash = Math.max(0, effects.impactFlash - dt * 3);
  effects.lapFlash = Math.max(0, effects.lapFlash - dt * 1.2);
}
