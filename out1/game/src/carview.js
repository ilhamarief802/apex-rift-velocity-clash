// Draws the cars. Each model has its own silhouette — a long wedge, a blocky coupe, a low arrow — so
// the field is readable at a glance even before the colours are seen. Wheels turn with the steering,
// brake lights come on with the pedal, and the whole body leans with the slide.

import { GLOW } from './config.js';

/** The body outline of each model, in local car space: +x is forward, +y is right. */
function bodyPath(ctx, model, length, width) {
  const L = length / 2;
  const W = width / 2;
  ctx.beginPath();
  if (model.silhouette === 'wedge') {
    // A long nose, a wide rear: the balanced car.
    ctx.moveTo(L, 0);
    ctx.lineTo(L * 0.34, -W * 0.82);
    ctx.lineTo(-L * 0.42, -W);
    ctx.lineTo(-L, -W * 0.74);
    ctx.lineTo(-L, W * 0.74);
    ctx.lineTo(-L * 0.42, W);
    ctx.lineTo(L * 0.34, W * 0.82);
  } else if (model.silhouette === 'coupe') {
    // Blunt, boxy, wide-shouldered: the heavy top-speed car.
    ctx.moveTo(L * 0.92, -W * 0.34);
    ctx.lineTo(L * 0.86, -W * 0.86);
    ctx.lineTo(-L * 0.5, -W);
    ctx.lineTo(-L, -W * 0.9);
    ctx.lineTo(-L, W * 0.9);
    ctx.lineTo(-L * 0.5, W);
    ctx.lineTo(L * 0.86, W * 0.86);
    ctx.lineTo(L * 0.92, W * 0.34);
  } else {
    // A narrow arrowhead: the handling car.
    ctx.moveTo(L, 0);
    ctx.lineTo(L * 0.1, -W * 0.62);
    ctx.lineTo(-L * 0.7, -W * 0.92);
    ctx.lineTo(-L, -W * 0.5);
    ctx.lineTo(-L, W * 0.5);
    ctx.lineTo(-L * 0.7, W * 0.92);
    ctx.lineTo(L * 0.1, W * 0.62);
  }
  ctx.closePath();
}

/**
 * One car, at its world position and heading. `car.accent` is the identity colour; the body is a light
 * shell with the accent on the nose, the wing and the cockpit, so a car reads as itself in any light.
 */
export function drawCar(ctx, car, time, options = {}) {
  const { length, width } = car;
  const model = car.spec;
  const accent = car.color || model.accent;
  const dim = model.accentDim;
  const isPlayer = options.isPlayer;

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);

  // Shadow: a soft ellipse under the car, offset away from the light.
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = '#02040a';
  ctx.beginPath();
  ctx.ellipse(-3, 4, length * 0.56, width * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Under-car glow: the accent colour, which is what makes the field pop on the dark road.
  ctx.save();
  ctx.globalAlpha = isPlayer ? 0.55 : 0.32;
  ctx.shadowColor = accent;
  ctx.shadowBlur = GLOW.car;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(0, 0, length * 0.46, width * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Wheels: drawn first so the body covers their inner edge. Steering angle turns the front pair.
  const steer = (car.steerApplied || 0) * 0.5;
  const wheelLen = length * 0.24;
  const wheelWid = width * 0.19;
  for (const [wx, wy, turn] of [
    [length * 0.29, -width * 0.42, steer],
    [length * 0.29, width * 0.42, steer],
    [-length * 0.3, -width * 0.42, 0],
    [-length * 0.3, width * 0.42, 0],
  ]) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(turn);
    ctx.fillStyle = '#0b0f16';
    ctx.fillRect(-wheelLen / 2, -wheelWid / 2, wheelLen, wheelWid);
    ctx.fillStyle = '#1b2432';
    ctx.fillRect(-wheelLen / 2, -wheelWid / 2, wheelLen, wheelWid * 0.3);
    ctx.restore();
  }

  // Body shell.
  bodyPath(ctx, model, length, width);
  const bodyGradient = ctx.createLinearGradient(0, -width * 0.6, 0, width * 0.6);
  bodyGradient.addColorStop(0, '#ffffff');
  bodyGradient.addColorStop(0.45, model.body || '#dbe8f5');
  bodyGradient.addColorStop(1, '#8fa4bb');
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Accent stripes down the spine, and a nose block in the identity colour.
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = accent;
  ctx.fillRect(-length * 0.34, -width * 0.055, length * 0.6, width * 0.11);
  ctx.restore();

  // Cockpit: a dark glass wedge with a highlight.
  ctx.beginPath();
  ctx.moveTo(length * 0.12, -width * 0.3);
  ctx.lineTo(-length * 0.16, -width * 0.36);
  ctx.lineTo(-length * 0.2, width * 0.36);
  ctx.lineTo(length * 0.12, width * 0.3);
  ctx.closePath();
  ctx.fillStyle = '#0a1220';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,190,255,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Rear wing.
  ctx.fillStyle = dim;
  ctx.fillRect(-length * 0.5, -width * 0.52, length * 0.09, width * 1.04);
  ctx.fillStyle = accent;
  ctx.fillRect(-length * 0.5, -width * 0.52, length * 0.09, width * 0.2);
  ctx.fillRect(-length * 0.5, width * 0.32, length * 0.09, width * 0.2);

  // Brake lights: bright red when the pedal is down.
  const brakeGlow = car.brakeVisual || 0;
  if (brakeGlow > 0.08) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, brakeGlow * 1.4);
    ctx.shadowColor = '#ff2d3f';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ff2d3f';
    ctx.fillRect(-length * 0.51, -width * 0.36, length * 0.05, width * 0.2);
    ctx.fillRect(-length * 0.51, width * 0.16, length * 0.05, width * 0.2);
    ctx.restore();
  }

  // Nitro flame: a flickering cone out of the back when the tank is firing.
  if (car.nitroActive) {
    ctx.save();
    const flick = 0.7 + Math.random() * 0.3;
    ctx.globalAlpha = flick;
    ctx.shadowColor = '#22e0ff';
    ctx.shadowBlur = 18;
    const grad = ctx.createLinearGradient(-length * 0.5, 0, -length * 0.5 - 30 * flick, 0);
    grad.addColorStop(0, 'rgba(34,224,255,0.95)');
    grad.addColorStop(0.5, 'rgba(120,240,255,0.6)');
    grad.addColorStop(1, 'rgba(34,224,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-length * 0.5, -width * 0.16);
    ctx.lineTo(-length * 0.5 - 30 * flick, 0);
    ctx.lineTo(-length * 0.5, width * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Player marker: a thin chevron above the car, so "you" is never ambiguous in a pack.
  if (isPlayer) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#f2f6ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(length * 0.52, 0);
    ctx.lineTo(length * 0.66, -7);
    ctx.lineTo(length * 0.66, 7);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  // Name plate for rivals, drawn upright in screen space so it never reads sideways.
  if (options.label) {
    ctx.save();
    ctx.translate(car.x, car.y - width * 1.5);
    ctx.font = '600 13px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(7,10,20,0.72)';
    const textWidth = ctx.measureText(options.label).width;
    ctx.fillRect(-textWidth / 2 - 6, -12, textWidth + 12, 17);
    ctx.fillStyle = car.color || model.accent;
    ctx.fillText(options.label, 0, 0);
    ctx.restore();
  }
}
