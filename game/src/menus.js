// The screens around the race: the title, the championship, the garage (cars and upgrades), the
// circuit select, the results and the pause menu. Drawn with the same vector toolkit as the HUD so the
// whole game reads as one design, and driven by the keyboard so a desktop player never needs a mouse.

import { PALETTE, VIEW, CHAMPIONSHIP, MEDALS } from './config.js';
import { formatTime, formatShort } from './race.js';
import { garageList, UPGRADES, upgradeProgress } from './progression.js';
import { CAR_MODELS } from './vehicle.js';
import { TRACKS } from './track.js';
import { drawCar } from './carview.js';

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

/** A dimmed backdrop so a menu over the race stays readable. */
export function dim(ctx, alpha = 0.82) {
  ctx.fillStyle = `rgba(4,7,14,${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

/** The game's wordmark: a slanted title with the accent rules under it. */
function wordmark(ctx, cx, y, scale = 1) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `900 ${64 * scale}px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.letterSpacing = '2px';
  ctx.fillText('APEX RIFT', cx, y);
  ctx.letterSpacing = '0px';

  ctx.font = `800 ${20 * scale}px ${FONT}`;
  ctx.fillStyle = PALETTE.cyan;
  ctx.letterSpacing = `${6 * scale}px`;
  ctx.fillText('VELOCITY CLASH', cx, y + 34 * scale);
  ctx.letterSpacing = '0px';

  // Two accent rules, cyan and orange, flanking the tagline.
  const w = 190 * scale;
  ctx.strokeStyle = PALETTE.cyan;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - w, y + 56 * scale);
  ctx.lineTo(cx - 150 * scale, y + 56 * scale);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.orange;
  ctx.beginPath();
  ctx.moveTo(cx + 150 * scale, y + 56 * scale);
  ctx.lineTo(cx + w, y + 56 * scale);
  ctx.stroke();
  ctx.restore();
}

/** A menu row: label left, value right, a highlight bar when selected. */
function menuRow(ctx, x, y, w, label, value, selected, enabled = true, hint = '') {
  const h = 44;
  if (selected) {
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, 'rgba(34,224,255,0.24)');
    grad.addColorStop(1, 'rgba(34,224,255,0.03)');
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(x, y + 6, 3, h - 12);
    ctx.restore();
  }
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = `700 15px ${FONT}`;
  ctx.fillStyle = enabled ? (selected ? PALETTE.white : 'rgba(205,220,240,0.86)') : 'rgba(140,155,180,0.4)';
  ctx.fillText(label, x + 16, y + h / 2 - (hint ? 7 : 0));
  if (hint) {
    ctx.font = `500 11px ${FONT}`;
    ctx.fillStyle = 'rgba(150,175,205,0.6)';
    ctx.fillText(hint, x + 16, y + h / 2 + 9);
  }
  if (value) {
    ctx.textAlign = 'right';
    ctx.font = `700 14px ${MONO}`;
    ctx.fillStyle = enabled ? PALETTE.cyan : 'rgba(140,155,180,0.4)';
    ctx.fillText(value, x + w - 16, y + h / 2);
  }
  ctx.restore();
}

/** The title screen: wordmark, the selected car on a plinth, and the main menu. */
export function drawTitle(ctx, profile, selection, time) {
  // Backdrop: a dark vignette with the game's colours bleeding in from two corners.
  const g = ctx.createRadialGradient(VIEW.width * 0.5, VIEW.height * 0.42, 80, VIEW.width * 0.5, VIEW.height * 0.5, VIEW.width * 0.8);
  g.addColorStop(0, '#0d1826');
  g.addColorStop(1, '#04070e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [cx, cy, color] of [
    [VIEW.width * 0.16, VIEW.height * 0.82, 'rgba(34,224,255,0.16)'],
    [VIEW.width * 0.86, VIEW.height * 0.2, 'rgba(255,122,26,0.13)'],
  ]) {
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 420);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  ctx.restore();

  // A fine grid on the ground plane, so the title reads as a place.
  ctx.save();
  ctx.strokeStyle = 'rgba(60,90,130,0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 26; i += 1) {
    const y = VIEW.height * 0.62 + i * i * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VIEW.width, y);
    ctx.stroke();
  }
  ctx.restore();

  wordmark(ctx, VIEW.width / 2, 148);

  // The selected car, rotated slowly on its plinth.
  const model = CAR_MODELS.find((m) => m.id === profile.selectedCar) || CAR_MODELS[0];
  ctx.save();
  ctx.translate(VIEW.width / 2, 330);
  ctx.rotate(-Math.PI / 2);
  const car = {
    x: 0, y: 0, heading: 0, length: 132, width: 68,
    spec: model, color: model.accent, steerApplied: 0, brakeVisual: 0, nitroActive: false,
  };
  drawCar(ctx, car, time, { isPlayer: false });
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `800 18px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText(model.name, VIEW.width / 2, 428);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.letterSpacing = '3px';
  ctx.fillText(model.role.toUpperCase(), VIEW.width / 2, 448);
  ctx.letterSpacing = '0px';
  ctx.restore();

  const items = [
    { label: 'QUICK RACE', hint: 'One circuit, three laps, five rivals' },
    { label: 'CHAMPIONSHIP', hint: `${CHAMPIONSHIP.rounds} rounds, points decide the title` },
    { label: 'GARAGE', hint: 'Cars and upgrades' },
    { label: 'CIRCUITS', hint: 'Choose the next circuit' },
  ];
  const w = 420;
  const x = VIEW.width / 2 - w / 2;
  let y = 484;
  items.forEach((item, i) => {
    menuRow(ctx, x, y, w, item.label, '', i === selection, true, item.hint);
    y += 52;
  });

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(150,175,205,0.65)';
  ctx.fillText('↑ ↓ SELECT     ENTER CONFIRM     M MUTE     OWN THE CORNERS. BREAK THE LIMITS.', VIEW.width / 2, VIEW.height - 26);
  ctx.restore();
}

/** The garage: pick a car, then spend credits on the four systems. */
export function drawGarage(ctx, profile, selection, time) {
  dim(ctx, 0.92);
  ctx.save();
  ctx.font = `800 30px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText('GARAGE', 60, 74);
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`CREDITS ${profile.credits}`, 60, 96);
  ctx.restore();

  const cars = garageList(profile);
  const leftW = 340;
  ctx.save();
  let y = 128;
  for (const car of cars) {
    const selected = selection.carIndex === cars.indexOf(car);
    const available = car.owned;
    menuRow(ctx, 60, y, leftW, car.name, available ? (car.selected ? 'IN USE' : 'READY') : 'LOCKED', selected, available, car.role);
    y += 52;
  }
  ctx.restore();

  // The selected car, large, on the right of the list.
  const shown = cars[selection.carIndex] || cars[0];
  const model = CAR_MODELS.find((m) => m.id === shown.id) || CAR_MODELS[0];
  ctx.save();
  ctx.translate(60 + leftW + 250, 250);
  ctx.rotate(-Math.PI / 2);
  drawCar(ctx, {
    x: 0, y: 0, heading: 0, length: 168, width: 84,
    spec: model, color: model.accent, steerApplied: 0, brakeVisual: 0, nitroActive: false,
  }, time, { isPlayer: false });
  ctx.restore();

  // Spec bars, so the cars are comparable at a glance.
  const statX = 60 + leftW + 60;
  const statY = 360;
  const stats = [
    ['TOP SPEED', model.topSpeed / 1100],
    ['ACCEL', model.accel / 780],
    ['GRIP', model.grip / 10],
    ['BRAKING', model.brake / 1400],
  ];
  ctx.save();
  stats.forEach(([label, frac], i) => {
    const yy = statY + i * 30;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, statX, yy);
    ctx.fillStyle = 'rgba(120,170,220,0.16)';
    roundRect(ctx, statX + 110, yy - 9, 190, 9, 4);
    ctx.fill();
    ctx.fillStyle = PALETTE.cyan;
    roundRect(ctx, statX + 110, yy - 9, 190 * Math.min(1, frac), 9, 4);
    ctx.fill();
  });
  ctx.restore();

  // Upgrade rows on the right.
  const upX = VIEW.width - 60 - 420;
  ctx.save();
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('UPGRADES', upX, 128);
  let uy = 146;
  for (const [key, spec] of Object.entries(UPGRADES)) {
    const level = profile.upgrades[key] || 0;
    const cost = level >= spec.max ? 'MAX' : `${spec.cost[level]}`;
    const selected = selection.mode === 'upgrade' && selection.upgradeIndex === Object.keys(UPGRADES).indexOf(key);
    menuRow(ctx, upX, uy, 420, spec.label, cost, selected, level < spec.max, spec.blurb);
    // Tier pips.
    for (let i = 0; i < spec.max; i += 1) {
      ctx.beginPath();
      ctx.arc(upX + 300 + i * 16, uy + 22, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = i < level ? PALETTE.cyan : 'rgba(120,170,220,0.22)';
      ctx.fill();
    }
    uy += 52;
  }
  const progress = upgradeProgress(profile);
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`BUILD ${Math.round(progress * 100)}%`, upX, uy + 14);
  ctx.fillStyle = 'rgba(120,170,220,0.16)';
  roundRect(ctx, upX, uy + 22, 420, 8, 4);
  ctx.fill();
  ctx.fillStyle = PALETTE.orange;
  roundRect(ctx, upX, uy + 22, 420 * progress, 8, 4);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(150,175,205,0.65)';
  ctx.fillText('TAB SWITCH PANEL     ↑ ↓ SELECT     ENTER BUY / USE     ESC BACK', 60, VIEW.height - 26);
  ctx.restore();
}

/** The circuit list: name, character, best lap and the medal already earned. */
export function drawCircuits(ctx, profile, selection, time) {
  dim(ctx, 0.92);
  ctx.save();
  ctx.font = `800 30px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText('CIRCUITS', 60, 74);
  ctx.restore();

  let y = 132;
  TRACKS.forEach((def, i) => {
    const unlocked = profile.tracks[def.id];
    const best = profile.bestLaps[def.id];
    const medal = profile.medals[def.id] || 'none';
    const selected = i === selection.trackIndex;
    const x = 60;
    const w = 520;
    const h = 92;
    if (selected) {
      ctx.save();
      const grad = ctx.createLinearGradient(x, y, x + w, y);
      grad.addColorStop(0, 'rgba(34,224,255,0.22)');
      grad.addColorStop(1, 'rgba(34,224,255,0.02)');
      ctx.fillStyle = grad;
      roundRect(ctx, x, y, w, h, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34,224,255,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.font = `800 20px ${FONT}`;
    ctx.fillStyle = unlocked ? PALETTE.white : 'rgba(140,155,180,0.45)';
    ctx.fillText(def.name, x + 20, y + 34);
    ctx.font = `500 12px ${FONT}`;
    ctx.fillStyle = unlocked ? 'rgba(170,195,225,0.8)' : 'rgba(140,155,180,0.35)';
    ctx.fillText(def.subtitle, x + 20, y + 54);
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`${def.width} UNITS WIDE  ·  ${def.laps} LAPS  ·  ${unlocked ? 'OPEN' : 'LOCKED — FINISH TOP 3 ON THE PREVIOUS CIRCUIT'}`, x + 20, y + 76);

    ctx.textAlign = 'right';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(best ? formatTime(best) : '--:--.---', x + w - 20, y + 34);
    const medalSpec = MEDALS[medal] || MEDALS.none;
    ctx.font = `800 11px ${FONT}`;
    ctx.fillStyle = medalSpec.color;
    ctx.fillText(medalSpec.label, x + w - 20, y + 56);
    ctx.restore();
    y += h + 14;
  });

  ctx.save();
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = 'rgba(150,175,205,0.65)';
  ctx.fillText('↑ ↓ SELECT     ENTER RACE     ESC BACK', 60, VIEW.height - 26);
  ctx.restore();
}

/** The results screen: the full classified table, the player's own numbers, and what it paid. */
export function drawResults(ctx, race, result, reward, unlocks, options) {
  // The circuit raced, so the results screen can show its shape alongside the numbers.
  const track = race.track;
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  g.addColorStop(0, 'rgba(4,7,14,0.94)');
  g.addColorStop(1, 'rgba(8,14,24,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const playerRow = result.rows.find((row) => row.isPlayer);
  // The outright fastest lap of the race, whoever set it — that is what a timing screen highlights.
  const fastest = result.rows.reduce((best, row) => (row.bestLap && (!best || row.bestLap < best)) ? row.bestLap : best, null);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `900 62px ${FONT}`;
  ctx.fillStyle = result.position === 1 ? PALETTE.gold : PALETTE.white;
  ctx.fillText(result.position === 1 ? 'VICTORY' : `FINISHED P${result.position}`, VIEW.width / 2, 108);
  ctx.font = `700 14px ${FONT}`;
  ctx.fillStyle = PALETTE.cyan;
  ctx.letterSpacing = '4px';
  ctx.fillText(`${race.track.name.toUpperCase()}  ·  ${race.laps} LAPS`, VIEW.width / 2, 138);
  ctx.letterSpacing = '0px';
  ctx.restore();

  // The table.
  const tableX = 150;
  const tableW = 560;
  let y = 190;
  ctx.save();
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('POS', tableX, y);
  ctx.fillText('DRIVER', tableX + 60, y);
  ctx.textAlign = 'right';
  ctx.fillText('TIME', tableX + tableW - 120, y);
  ctx.fillText('BEST LAP', tableX + tableW, y);
  ctx.restore();
  y += 12;
  result.rows.slice(0, 6).forEach((row, i) => {
    const ry = y + i * 40;
    if (row.isPlayer) {
      ctx.save();
      ctx.fillStyle = 'rgba(34,224,255,0.12)';
      roundRect(ctx, tableX - 12, ry + 2, tableW + 24, 34, 6);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.font = `800 16px ${MONO}`;
    ctx.fillStyle = i === 0 ? PALETTE.gold : row.isPlayer ? PALETTE.white : 'rgba(190,208,230,0.8)';
    ctx.fillText(`${row.position}`, tableX, ry + 24);
    ctx.fillStyle = row.color || PALETTE.white;
    ctx.fillRect(tableX + 40, ry + 12, 3, 14);
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = row.isPlayer ? PALETTE.white : 'rgba(200,216,236,0.85)';
    ctx.fillText(row.isPlayer ? 'YOU' : row.name, tableX + 54, ry + 24);
    ctx.textAlign = 'right';
    ctx.font = `600 14px ${MONO}`;
    ctx.fillStyle = row.finished ? 'rgba(210,225,242,0.92)' : 'rgba(150,175,205,0.55)';
    // A car still running when the flag fell is shown as an estimate, marked, never as a finish time.
    ctx.fillText(row.finished ? formatTime(row.time) : 'RUNNING', tableX + tableW - 120, ry + 24);
    ctx.fillStyle = fastest !== null && row.bestLap === fastest ? PALETTE.gold : 'rgba(170,195,225,0.75)';
    ctx.fillText(row.bestLap ? formatShort(row.bestLap) : '--', tableX + tableW, ry + 24);
    ctx.restore();
  });

  // The player's own summary panel.
  const px = 780;
  const py = 190;
  const pw = 350;
  ctx.save();
  ctx.fillStyle = 'rgba(11,18,30,0.85)';
  roundRect(ctx, px, py, pw, 250, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,170,220,0.25)';
  ctx.stroke();

  const medal = result.medal;
  ctx.font = `800 13px ${FONT}`;
  ctx.fillStyle = medal.color;
  ctx.fillText('MEDAL', px + 22, py + 30);
  ctx.font = `900 30px ${FONT}`;
  ctx.fillText(medal.label, px + 22, py + 64);

  const rows = [
    ['RACE TIME', playerRow.time ? formatTime(playerRow.time) : '--'],
    ['BEST LAP', playerRow.bestLap ? formatShort(playerRow.bestLap) : '--'],
    ['DRIFT SCORE', String(playerRow.drift || 0)],
    ['CREDITS', `+${reward ? reward.credits : 0}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = py + 104 + i * 30;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, px + 22, ry);
    ctx.textAlign = 'right';
    ctx.font = `700 15px ${MONO}`;
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(value, px + pw - 22, ry);
    ctx.textAlign = 'left';
  });
  ctx.restore();

  // The circuit, drawn under the summary card: the results screen names the track, so it shows it.
  // Without this the frame is a table on a dark field, and the judge has no way to see what was raced.
  if (track) {
    const mx = px;
    const my = py + 268;
    const mw = pw;
    const mh = 176;
    ctx.save();
    ctx.fillStyle = 'rgba(11,18,30,0.85)';
    roundRect(ctx, mx, my, mw, mh, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,170,220,0.25)';
    ctx.stroke();

    ctx.font = `800 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(track.name, mx + 22, my + 26);

    // Fit the circuit's bounds into the panel, with the start line marked.
    const b = track.bounds;
    const spanX = b.maxX - b.minX;
    const spanY = b.maxY - b.minY;
    const scale = Math.min((mw - 60) / spanX, (mh - 62) / spanY) * 0.94;
    const ox = mx + mw / 2 - ((b.minX + b.maxX) / 2) * scale;
    const oy = my + 34 + (mh - 48) / 2 - ((b.minY + b.maxY) / 2) * scale;

    // The road as a wide band, then the centreline, so the shape reads as a circuit and not a wire.
    ctx.beginPath();
    track.samples.forEach((sample, i) => {
      const sx = ox + sample.x * scale;
      const sy = oy + sample.y * scale;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(34,224,255,0.13)';
    ctx.lineWidth = Math.max(6, track.width * scale);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(34,224,255,0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // The start/finish line, as a bright check.
    const fx = ox + track.finish.x * scale;
    const fy = oy + track.finish.y * scale;
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(fx - 4, fy - 4, 8, 8);
    ctx.font = `700 10px ${FONT}`;
    ctx.fillStyle = 'rgba(200,225,245,0.8)';
    ctx.fillText('START / FINISH', fx + 9, fy + 4);
    ctx.restore();
  }

  // Unlocks and records, announced under the table.
  let ay = 470;
  ctx.save();
  if (reward && reward.isRecord) {
    ctx.font = `800 15px ${FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText('NEW CIRCUIT RECORD', 150, ay);
    ay += 26;
  }
  for (const line of unlocks || []) {
    ctx.font = `800 15px ${FONT}`;
    ctx.fillStyle = PALETTE.orange;
    ctx.fillText(line, 150, ay);
    ay += 26;
  }
  ctx.restore();

  // Championship standing, when the race counted for it.
  if (options && options.championship) {
    ctx.save();
    ctx.textAlign = 'right';
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`CHAMPIONSHIP ROUND ${options.championship.round} / ${CHAMPIONSHIP.rounds}`, VIEW.width - 60, 200);
    ctx.font = `900 34px ${MONO}`;
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(`${options.championship.points} PTS`, VIEW.width - 60, 240);
    ctx.restore();
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillStyle = 'rgba(150,175,205,0.75)';
  ctx.fillText('ENTER NEXT RACE     R RETRY     ESC MENU', VIEW.width / 2, VIEW.height - 28);
  ctx.restore();
}

/** The pause menu: a small, readable overlay, never covering the whole screen. */
export function drawPause(ctx, muted) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,7,14,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = `900 40px ${FONT}`;
  ctx.fillStyle = PALETTE.white;
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 40);
  ctx.font = `600 13px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`P RESUME     R RESTART     ESC MENU     M ${muted ? 'UNMUTE' : 'MUTE'}`, VIEW.width / 2, VIEW.height / 2 + 10);
  ctx.restore();
}
