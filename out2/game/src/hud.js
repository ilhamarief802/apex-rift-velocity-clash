// The HUD: speed gauge bottom-left, lap and position top-left, lap times top-right, nitro and drift
// bottom-right, minimap top-right under the times. Every panel is anchored to a corner so the middle
// of the screen — where the road is — stays clear.

import { HUD, PALETTE, VIEW, SPEED_SCALE } from './config.js';
import { formatTime, formatShort } from './race.js';
import { strokeOutline } from './renderer.js';

const FONT = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
const MONO = '"JetBrains Mono", "SF Mono", ui-monospace, monospace';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A translucent panel with a hairline edge: the game's one panel style. */
function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.save();
  ctx.fillStyle = `rgba(7,11,20,${alpha})`;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,170,220,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawHud(ctx, race, player, effects, viewW, viewH, options = {}) {
  const track = race.track;
  ctx.save();

  drawLapBlock(ctx, race, player);
  drawTower(ctx, race);
  drawSpeedGauge(ctx, player, viewW, viewH);
  drawNitro(ctx, player, viewW, viewH);
  drawDriftScore(ctx, player, effects, viewW, viewH);
  drawMinimap(ctx, race, track);
  drawMessages(ctx, race, viewW, viewH);
  if (race.state === 'countdown') drawCountdown(ctx, race, viewW, viewH);
  if (options.helper) drawHelper(ctx, viewW, viewH);

  ctx.restore();
}

/** Top-left: lap counter, position, race clock. The three numbers a driver checks mid-corner. */
function drawLapBlock(ctx, race, player) {
  const x = HUD.margin;
  const y = HUD.margin;
  const w = 268;
  const h = 104;
  panel(ctx, x, y, w, h, 0.66);

  // Position, as the biggest number on the HUD.
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 46px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText(`P${race.position}`, x + 16, y + 54);
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`OF ${race.fieldSize}`, x + 16, y + 76);
  ctx.restore();

  // Lap, and a vertical divider between the two blocks.
  ctx.save();
  ctx.strokeStyle = 'rgba(120,170,220,0.22)';
  ctx.beginPath();
  ctx.moveTo(x + 132, y + 16);
  ctx.lineTo(x + 132, y + h - 16);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('LAP', x + 150, y + 30);
  ctx.font = `800 32px ${FONT}`;
  ctx.fillStyle = race.lap === race.laps ? PALETTE.orange : PALETTE.white;
  ctx.fillText(`${Math.min(player.lap || 1, race.laps)}`, x + 150, y + 62);
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`/${race.laps}`, x + 150 + ctx.measureText(`${Math.min(player.lap || 1, race.laps)}`).width + 20, y + 62);

  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('RACE TIME', x + 150, y + 80);
  ctx.font = `600 15px ${MONO}`;
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(formatTime(race.clock), x + 150, y + 96);
  ctx.restore();

  // Checkpoint pips under the block: eight dots that fill as the gates are taken.
  const gates = track_gate_count(race);
  const pipY = y + h + 12;
  for (let i = 0; i < gates; i += 1) {
    const taken = (player.checkpoint % gates) > i;
    ctx.beginPath();
    ctx.arc(x + 8 + i * 16, pipY, 4, 0, Math.PI * 2);
    ctx.fillStyle = taken ? PALETTE.cyan : 'rgba(120,170,220,0.24)';
    ctx.fill();
  }
}

function track_gate_count(race) {
  return race.track.checkpoints.length;
}

/** Far right: the running order, so the player can see who is where without a full table. */
function drawTower(ctx, race) {
  if (!race.order) return;
  const w = 186;
  const rowH = 26;
  const x = VIEW.width - HUD.margin - w;
  const y = HUD.margin;
  const rows = race.order.slice(0, 6);
  panel(ctx, x, y, w, rows.length * rowH + 16, 0.5);
  ctx.save();
  ctx.textBaseline = 'middle';
  rows.forEach((car, i) => {
    const ry = y + 8 + i * rowH + rowH / 2;
    const isPlayer = car === race.player;
    if (isPlayer) {
      ctx.fillStyle = 'rgba(34,224,255,0.14)';
      roundRect(ctx, x + 5, ry - rowH / 2 + 1, w - 10, rowH - 2, 6);
      ctx.fill();
    }
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = isPlayer ? PALETTE.cyan : PALETTE.muted;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}`, x + 14, ry);
    ctx.fillStyle = car.color || PALETTE.white;
    ctx.fillRect(x + 30, ry - 5, 3, 10);
    ctx.fillStyle = isPlayer ? PALETTE.white : 'rgba(200,215,235,0.82)';
    ctx.font = `${isPlayer ? 800 : 600} 12px ${FONT}`;
    ctx.fillText(isPlayer ? 'YOU' : (car.name || 'RIVAL'), x + 40, ry);
    if (car.finished) {
      ctx.font = `600 11px ${MONO}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.textAlign = 'right';
      ctx.fillText('FIN', x + w - 12, ry);
    }
  });
  ctx.restore();
}

/** Bottom-left: the speedometer. A wide arc, a big number, and a speed bar that fills with throttle. */
function drawSpeedGauge(ctx, player, viewW, viewH) {
  const cx = HUD.margin + HUD.gaugeRadius;
  const cy = viewH - HUD.margin - HUD.gaugeRadius;
  const r = HUD.gaugeRadius;
  const speedKmh = Math.abs(player.speed) * SPEED_SCALE;
  const maxKmh = 420;
  const frac = Math.min(1, speedKmh / maxKmh);

  ctx.save();
  // Bezel.
  ctx.beginPath();
  ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(7,11,20,0.68)';
  ctx.fill();

  // Track arc, then the filled arc from the bottom-left, sweeping clockwise.
  const start = Math.PI * 0.75;
  const end = Math.PI * 2.25;
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.strokeStyle = 'rgba(120,170,220,0.16)';
  ctx.lineWidth = HUD.gaugeThickness;
  ctx.lineCap = 'round';
  ctx.stroke();

  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, PALETTE.cyan);
  grad.addColorStop(0.6, '#7ce8ff');
  grad.addColorStop(1, PALETTE.orange);
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, start + (end - start) * frac);
  ctx.strokeStyle = grad;
  ctx.shadowColor = frac > 0.85 ? PALETTE.orange : PALETTE.cyan;
  ctx.shadowBlur = 14;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Tick marks every tenth of the scale.
  for (let i = 0; i <= 10; i += 1) {
    const a = start + ((end - start) * i) / 10;
    const inner = r - HUD.gaugeThickness * 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (inner - 7), cy + Math.sin(a) * (inner - 7));
    ctx.strokeStyle = 'rgba(160,200,240,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // The number.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 44px ${MONO}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText(String(Math.round(speedKmh)).padStart(3, '0'), cx, cy + 12);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('KM/H', cx, cy + 32);

  // Gear, computed from speed like a real readout: 1 at rest, 6 at the top.
  const gear = Math.max(1, Math.min(6, Math.ceil(frac * 6)));
  ctx.font = `700 13px ${MONO}`;
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(`G${gear}`, cx, cy - 22);
  ctx.restore();
}

/** Bottom-right: the nitro tank, as a vertical bar with a segmented fill. */
function drawNitro(ctx, player, viewW, viewH) {
  const w = 66;
  const h = 132;
  const x = viewW - HUD.margin - w;
  const y = viewH - HUD.margin - h;
  panel(ctx, x, y, w, h, 0.6);

  ctx.save();
  ctx.font = `700 10px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = 'center';
  ctx.fillText('NITRO', x + w / 2, y + 16);

  const barX = x + 14;
  const barY = y + 24;
  const barW = w - 28;
  const barH = h - 40;
  ctx.fillStyle = 'rgba(120,170,220,0.14)';
  roundRect(ctx, barX, barY, barW, barH, 6);
  ctx.fill();

  const filled = Math.max(0, Math.min(1, player.nitro));
  const segs = 8;
  const segH = barH / segs;
  for (let i = 0; i < segs; i += 1) {
    const segBottom = barY + barH - i * segH;
    const level = (i + 1) / segs;
    if (filled + 0.001 < level - 1 / segs && filled < level) {
      // partial segment
    }
    const segFill = Math.max(0, Math.min(1, (filled - i / segs) * segs));
    if (segFill <= 0) continue;
    const sy = segBottom - segH + 2;
    ctx.fillStyle = player.nitroActive ? PALETTE.orange : PALETTE.cyan;
    if (player.nitroActive) {
      ctx.shadowColor = PALETTE.orange;
      ctx.shadowBlur = 12;
    }
    roundRect(ctx, barX + 3, sy, barW - 6, (segH - 3) * segFill, 3);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

/** Bottom-centre-right: the drift score and the live chain, so a slide pays visibly. */
function drawDriftScore(ctx, player, effects, viewW, viewH) {
  const chain = Math.round(player.driftChain || 0);
  const total = player.driftScore || 0;
  const x = viewW - HUD.margin - 66 - 20;
  const y = viewH - HUD.margin - 132;

  ctx.save();
  if (chain > 0) {
    const pop = Math.min(1, chain / 200);
    ctx.textAlign = 'right';
    ctx.font = `800 ${28 + pop * 14}px ${MONO}`;
    ctx.fillStyle = PALETTE.orange;
    ctx.shadowColor = PALETTE.orange;
    ctx.shadowBlur = 16;
    ctx.fillText(`+${chain}`, x - 8, y + 42);
    ctx.shadowBlur = 0;
    ctx.font = `700 11px ${FONT}`;
    ctx.fillStyle = PALETTE.white;
    ctx.fillText('DRIFT', x - 8, y + 58);
  }
  if (total > 0) {
    ctx.textAlign = 'right';
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('DRIFT TOTAL', x - 8, y + 82);
    ctx.font = `700 18px ${MONO}`;
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(String(total), x - 8, y + 102);
  }
  ctx.restore();
}

/** Top-right, under the tower: the minimap, with every car on it. */
function drawMinimap(ctx, race, track) {
  const size = 236;
  const x = VIEW.width - HUD.margin - size;
  const y = VIEW.height - HUD.margin - size - 300;
  const b = track.bounds;
  const spanX = b.maxX - b.minX;
  const spanY = b.maxY - b.minY;
  const scale = Math.min(size / spanX, size / spanY) * 0.86;
  const ox = x + size / 2 - ((b.minX + b.maxX) / 2) * scale;
  const oy = y + size / 2 - ((b.minY + b.maxY) / 2) * scale;

  panel(ctx, x, y, size, size, 0.5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, size, size);
  ctx.clip();

  // The circuit, in the game's own cyan, then the start line.
  strokeOutline(ctx, track, scale, ox, oy, 'rgba(120,170,220,0.34)', 3);
  strokeOutline(ctx, track, scale, ox, oy, 'rgba(34,224,255,0.55)', 1.4);

  const fx = ox + track.finish.x * scale;
  const fy = oy + track.finish.y * scale;
  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(fx - 2, fy - 2, 4, 4);

  // Cars: the player is a bright chevron, rivals are dots in their own colour.
  for (const car of race.cars) {
    const cx = ox + car.x * scale;
    const cy = oy + car.y * scale;
    if (car === race.player) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(car.heading);
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = car.color || PALETTE.muted;
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Centred announcements: overtakes, best laps, checkpoints, final lap. */
function drawMessages(ctx, race, viewW, viewH) {
  ctx.save();
  ctx.textAlign = 'center';
  // Messages stack downward with a fixed slot each, and only the newest three are drawn, so two
  // announcements can never land on top of each other the way they did when both used the centre.
  const live = race.messages.slice(-3);
  const slot = 42;
  live.forEach((message, i) => {
    const t = message.life / message.maxLife;
    const rise = (1 - t) * 18;
    const alpha = Math.min(1, t * 2.4);
    const y = viewH * 0.26 + i * slot - rise;
    ctx.globalAlpha = alpha;
    const color = message.tone === 'good' ? PALETTE.cyan : message.tone === 'warn' ? PALETTE.orange : message.tone === 'go' ? '#7dffa8' : PALETTE.white;
    ctx.font = `800 ${22 * (message.scale || 1)}px ${FONT}`;
    const w = ctx.measureText(message.text).width + 28;
    ctx.fillStyle = 'rgba(7,11,20,0.62)';
    roundRect(ctx, viewW / 2 - w / 2, y - 22, w, 30, 8);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fillText(message.text, viewW / 2, y);
    ctx.shadowBlur = 0;
  });
  ctx.restore();
}

/** The countdown: a large number, the circuit name, and a ring that closes as the lights go out. */
function drawCountdown(ctx, race, viewW, viewH) {
  const label = race.countdownLabel;
  const beatProgress = 1 - (race.countdown % 0.75) / 0.75;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Ring.
  const r = 96;
  ctx.beginPath();
  ctx.arc(viewW / 2, viewH / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * beatProgress);
  ctx.strokeStyle = label === 'GO' ? '#7dffa8' : PALETTE.cyan;
  ctx.lineWidth = 6;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 20;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.font = `900 120px ${FONT}`;
  ctx.fillStyle = label === 'GO' ? '#7dffa8' : PALETTE.white;
  ctx.shadowColor = label === 'GO' ? '#7dffa8' : PALETTE.cyan;
  ctx.shadowBlur = 30;
  ctx.fillText(label, viewW / 2, viewH / 2);
  ctx.shadowBlur = 0;

  // Circuit name and the tagline, so the start of a race feels like an event.
  ctx.font = `800 22px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText(race.track.name, viewW / 2, viewH / 2 + 106);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(race.track.subtitle.toUpperCase(), viewW / 2, viewH / 2 + 128);
  ctx.restore();
}

/** A bottom hint strip: the controls, shown only on the first race of a session. */
function drawHelper(ctx, viewW, viewH) {
  const text = 'W / ↑ THROTTLE     S / ↓ BRAKE     A D / ← → STEER     SPACE DRIFT     SHIFT NITRO     R RESTART';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `600 11px ${FONT}`;
  const w = ctx.measureText(text).width + 40;
  ctx.fillStyle = 'rgba(7,11,20,0.55)';
  roundRect(ctx, viewW / 2 - w / 2, viewH - 34, w, 24, 8);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,205,235,0.8)';
  ctx.fillText(text, viewW / 2, viewH - 17);
  ctx.restore();
}

/** Best-lap and last-lap panel, drawn over the road only during a pause or at the finish. */
export function drawLapTimes(ctx, race, player, viewW, viewH) {
  const laps = player.lapTimes;
  if (!laps.length) return;
  const w = 150;
  const x = VIEW.width - HUD.margin - w;
  const y = HUD.margin + 8 + 6 * 26 + 20;
  const rows = Math.min(3, laps.length);
  panel(ctx, x, y, w, 24 + rows * 20, 0.5);
  ctx.save();
  ctx.textAlign = 'right';
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('LAP TIMES', x + w - 10, y + 16);
  for (let i = 0; i < rows; i += 1) {
    const lap = laps[laps.length - rows + i];
    const isBest = lap === Math.min(...laps);
    ctx.font = `600 12px ${MONO}`;
    ctx.fillStyle = isBest ? PALETTE.gold : 'rgba(200,215,235,0.85)';
    ctx.fillText(formatShort(lap), x + w - 10, y + 34 + i * 20);
  }
  ctx.restore();
}
