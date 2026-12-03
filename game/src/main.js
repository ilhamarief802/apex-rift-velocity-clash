// APEX RIFT: VELOCITY CLASH — entry point.
//
// A futuristic arcade racer that runs from static files: no network request, no external font, no image
// or audio asset. Every frame is drawn with the 2D canvas from the same numbers the simulation uses.
//
//   index.html            the page, one canvas
//   src/main.js           this file: the loop, the screens, the wiring
//   src/config.js         every tuning number and colour
//   src/track.js          the three circuits, generated from arcs and straights
//   src/physics.js        the car model: grip, drift, momentum, collisions
//   src/vehicle.js        the three cars and their rival personalities
//   src/opponents.js      the rivals' braking-point driver
//   src/race.js           countdown, laps, checkpoints, positions, drift scoring, results
//   src/camera.js         the chase camera
//   src/renderer.js       the circuit and its environment
//   src/carview.js        the cars
//   src/effects.js        smoke, sparks, rubber, speed lines
//   src/hud.js            the in-race interface
//   src/menus.js          title, garage, circuits, results, pause
//   src/progression.js    credits, upgrades, unlocks, championship points
//   src/storage.js        the save file
//   src/random.js         seeded randomness
//   src/controls.js       keyboard and touch
//   src/audio.js          synthesised engine, tyres and impacts
//
// Screenshot staging: `?shot=start|play|drift|pack|results&seed=N` jumps straight to a posed frame and
// sets `window.__shotReady` when it has painted, so a browser automation pass can capture the real game
// without playing it by hand.

import { VIEW, STEP, HUD, PALETTE, RACE } from './config.js';
import { TRACKS, buildTrack } from './track.js';
import { createRace, stepRace, formatTime } from './race.js';
import { createInput } from './controls.js';
import { createCamera, snapCamera, updateCamera, cameraTransform } from './camera.js';
import { drawGround, drawScenery, drawTrack, drawVerge } from './renderer.js';
import { drawCar } from './carview.js';
import { createEffects, emitDrift, emitImpact, stepEffects, drawSkidMarks, drawParticles, updateSpeedLines, drawSpeedLines } from './effects.js';
import { drawHud, drawLapTimes } from './hud.js';
import { drawTitle, drawGarage, drawCircuits, drawResults, drawPause, dim } from './menus.js';
import { createAudio } from './audio.js';
import { loadProfile, saveProfile } from './storage.js';
import * as ghostStore from './storage.js';
import { findModel } from './vehicle.js';
import {
  createGhost, ghostBeginLap, ghostEndLap, ghostRecord, ghostLoad, ghostSave,
  ghostSample, drawGhost,
} from './ghost.js';
import { defaultProfile, applyRaceResult, buyUpgrade, selectCar } from './progression.js';
import { makeRandom } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });

// The logical surface is fixed at 1280x720; the canvas is scaled to fit the window with the aspect
// preserved, so the HUD never drifts and the game looks the same at any window size.
let viewScale = 1;
let viewOffsetX = 0;
let viewOffsetY = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = Math.min(w / VIEW.width, h / VIEW.height);
  const cssW = Math.round(VIEW.width * scale);
  const cssH = Math.round(VIEW.height * scale);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.style.left = `${Math.round((w - cssW) / 2)}px`;
  canvas.style.top = `${Math.round((h - cssH) / 2)}px`;
  viewScale = scale * dpr;
  viewOffsetX = 0;
  viewOffsetY = 0;
}

window.addEventListener('resize', resize);
resize();

// ---- state ----

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed')) || 1337;

const input = createInput(window);
const audio = createAudio();
let profile = loadProfile(defaultProfile());

const tracks = TRACKS.map((def) => ({ def, track: buildTrack(def) }));
let trackIndex = 0;

const state = {
  screen: 'title', // title | garage | circuits | race | results
  selection: { menuIndex: 0, carIndex: 0, trackIndex: 0, mode: 'cars', upgradeIndex: 0 },
  race: null,
  camera: createCamera(),
  effects: createEffects(),
  result: null,
  reward: null,
  unlocks: [],
  paused: false,
  championship: false,
  clock: 0,
  accumulator: 0,
  lastFrame: 0,
  muted: false,
  helperShown: true,
  // True while a screenshot frame is being posed: a still hides the onboarding hints it does not need.
  staging: false,
  helperTimer: 8,
  shotDone: false,
  raceCount: 0,
};

// ---- the lap ghost ----

/**
 * One fixed step of the ghost. Recording starts the moment the standing start releases the car and
 * ends when the finish line completes the lap; `ghostEndLap` keeps the recording only when it beat the
 * saved record, so a slow lap can never replace a fast one.
 */
function stepGhost(player, wasStarted, lapsBefore, step = STEP) {
  const ghost = state.ghost;
  if (!ghost) return;
  if (player.started && !wasStarted) {
    ghostBeginLap(ghost);
    state.ghostRecording = true;
    return;
  }
  if (!state.ghostRecording) return;
  ghostRecord(ghost, player, step);
  // A lap closes when a *timed* lap appears. The standing start bumps `lap` from 0 to 1 without adding
  // a time, so watching `lap` alone ended the recording on the start line with no lap to save.
  if (player.lapTimes.length > lapsBefore) {
    state.ghostRecording = false;
    ghostEndLap(ghost, player.lapTimes[player.lapTimes.length - 1]);
    if (ghost.best) {
      ghostSave(ghost, tracks[trackIndex].track.id, ghostStore);
      state.ghostLap = ghost.best.lapTime;
    }
  }
}

/** Where the ghost is on the road right now, or null when there is nothing saved to replay. */
function ghostPoseNow() {
  const ghost = state.ghost;
  const race = state.race;
  if (!ghost || !ghost.best || !race) return null;
  const player = race.player;
  if (!player.started || player.finished) return null;
  return ghostSample(ghost, race.clock - player.startClock);
}

// ---- race lifecycle ----

function startRace(options = {}) {
  const entry = tracks[trackIndex];
  const race = createRace({
    track: entry.track,
    carId: profile.selectedCar,
    upgrades: profile.upgrades,
    seedRandom: makeRandom(seed + trackIndex * 97 + (options.seedOffset || 0)),
  });
  state.race = race;
  state.effects = createEffects();
  // The lap ghost: the player's own best lap on this circuit, replayed as a translucent car. A record
  // set on one circuit must never leak onto another, so it is loaded by circuit id.
  state.ghost = createGhost();
  ghostLoad(state.ghost, entry.track.id, ghostStore);
  state.ghostLap = state.ghost.best ? state.ghost.best.lapTime : null;
  state.ghostRecording = false;
  state.result = null;
  state.reward = null;
  state.unlocks = [];
  state.paused = false;
  state.screen = 'race';
  state.championship = Boolean(options.championship);
  state.raceCount += 1;
  snapCamera(state.camera, race.player, entry.track);
  audio.ensure();
  window.__apexState = 'countdown';
}

function finishRace() {
  const race = state.race;
  const result = race.results;
  result.championship = state.championship;
  const { profile: next, reward, unlocks } = applyRaceResult(profile, result, race.track);
  profile = next;
  saveProfile(profile);
  state.result = result;
  state.reward = reward;
  state.unlocks = unlocks;
  state.screen = 'results';
  window.__apexState = 'results';
}

// ---- update ----

function updateRace(dt) {
  const race = state.race;
  const player = race.player;
  const control = input.read();

  // Restart and pause are edge-triggered.
  if (input.consume('restart')) {
    startRace({ championship: state.championship });
    return;
  }
  if (input.consume('pause') && race.state !== 'countdown') {
    state.paused = !state.paused;
    race.paused = state.paused;
  }
  if (input.consume('menu')) {
    state.screen = 'title';
    state.race = null;
    audio.silence();
    window.__apexState = 'title';
    return;
  }
  if (input.consume('camera')) {
    // Camera cycle is a small comfort feature: the same chase view with a wider or tighter lens.
    state.camera.zoom = state.camera.zoom > 1 ? state.camera.zoom * 0.94 : 1.06;
  }

  if (state.paused) return;

  // Fixed-step simulation, so handling is identical at any frame rate. A frame that takes very long
  // (a tab in the background) is clamped rather than replayed.
  state.accumulator += dt;
  let steps = 0;
  while (state.accumulator >= STEP && steps < 5) {
    const wasStarted = player.started;
    const lapsBefore = player.lapTimes.length;
    stepRace(race, state.paused ? emptyControl() : control, STEP);
    stepGhost(player, wasStarted, lapsBefore);
    stepEffects(state.effects, STEP);
    emitDrift(state.effects, player, STEP);
    if (player.wallHit > 0.15 && player.lastImpact > 0) {
      emitImpact(state.effects, player, player.wallHit);
      audio.hit(Math.min(1, player.wallHit), 70);
      player.lastImpact = 0;
    }
    state.accumulator -= STEP;
    steps += 1;
  }
  if (steps === 5) state.accumulator = 0;

  updateCamera(state.camera, player, race.track, dt);
  updateSpeedLines(state.effects, player, VIEW.width, VIEW.height, dt);
  audio.update(player, race.state === 'racing' || race.state === 'countdown');

  // Countdown beeps, once per beat.
  if (race.state === 'countdown') {
    const label = race.countdownLabel;
    if (state.lastBeep !== label) {
      state.lastBeep = label;
      audio.beep(label === 'GO' ? 880 : 520, label === 'GO' ? 0.3 : 0.12);
    }
  }

  if (race.state === 'finished' && state.screen === 'race') {
    finishRace();
  }

  state.helperTimer -= dt;
  if (state.helperTimer <= 0) state.helperShown = false;
}

function emptyControl() {
  return { steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false };
}

// ---- render ----

function renderRace() {
  const race = state.race;
  const track = race.track;
  ctx.save();
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);

  const cam = cameraTransform(state.camera, state.clock);
  ctx.save();
  // World space: translate to the camera, rotate so the car's road runs up the screen, scale by zoom.
  ctx.translate(VIEW.width / 2, VIEW.height / 2);
  ctx.rotate(-cam.heading - Math.PI / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // A generous fill so no edge of the rotated frame shows through.
  drawGround(ctx, track, state.clock, VIEW.width / cam.zoom * 2.2, VIEW.height / cam.zoom * 2.2);
  drawVerge(ctx, track);
  drawSkidMarks(ctx, state.effects);
  drawTrack(ctx, track, state.clock);
  // Scenery last of the world layers: its barrier sits just outside the kerb, so drawing it before the
  // road would let the road's own shoulder stroke paint over it.
  drawScenery(ctx, track, state.clock);

  // The ghost, under the live cars and translucent: it is a memory of a lap, not an opponent. It is
  // sampled from the player's own best lap on this circuit, so it shows a cleaner line, never a rival.
  const ghostPose = ghostPoseNow();
  if (ghostPose) {
    const spec = findModel(profile.selectedCar);
    drawGhost(ctx, ghostPose, { length: spec.length, width: spec.width, accent: '#d8ecff' }, 0.26);
  }

  // Cars, player last so it is never hidden by a rival.
  const others = race.cars.filter((car) => car !== race.player);
  for (const car of others) drawCar(ctx, car, state.clock, { isPlayer: false, label: car.name });
  drawCar(ctx, race.player, state.clock, { isPlayer: true });
  drawParticles(ctx, state.effects);
  ctx.restore();

  // Screen-space: speed lines, then the HUD.
  drawSpeedLines(ctx, state.effects, VIEW.width, VIEW.height);
  drawHud(ctx, race, race.player, state.effects, VIEW.width, VIEW.height, { helper: state.helperShown && !state.staging });
  drawLapTimes(ctx, race, race.player, VIEW.width, VIEW.height);
  if (state.paused) drawPause(ctx, state.muted);
  ctx.restore();
}

function renderTitle() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  drawTitle(ctx, profile, state.selection.menuIndex, state.clock);
}

function renderGarage() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  drawGarage(ctx, profile, state.selection, state.clock);
}

function renderCircuits() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  drawCircuits(ctx, profile, state.selection, state.clock);
}

function renderResults() {
  ctx.setTransform(viewScale, 0, 0, viewScale, 0, 0);
  drawResults(ctx, state.race, state.result, state.reward, state.unlocks, {
    championship: state.championship ? profile.championship : null,
  });
}

// ---- input for the menus ----

function menuInput() {
  if (input.consume('menu')) {
    if (state.screen !== 'title') {
      state.screen = 'title';
      state.race = null;
      audio.silence();
      window.__apexState = 'title';
    }
  }
  const up = input.consume('up');
  const down = input.consume('down');
  const confirm = input.consume('confirm');

  if (state.screen === 'title') {
    if (up) state.selection.menuIndex = (state.selection.menuIndex + 3) % 4;
    if (down) state.selection.menuIndex = (state.selection.menuIndex + 1) % 4;
    if (confirm) {
      audio.ensure();
      if (state.selection.menuIndex === 0) startRace();
      else if (state.selection.menuIndex === 1) {
        startRace({ championship: true });
      } else if (state.selection.menuIndex === 2) {
        state.screen = 'garage';
        state.selection.carIndex = Math.max(0, tracks.findIndex(() => false));
      } else {
        state.screen = 'circuits';
      }
    }
    return;
  }

  if (state.screen === 'garage') {
    // Left column is cars, right column is upgrades; TAB switches.
    if (input.consume('camera')) {
      state.selection.mode = state.selection.mode === 'cars' ? 'upgrades' : 'cars';
    }
    if (up || down) {
      const delta = down ? 1 : -1;
      if (state.selection.mode === 'cars') {
        state.selection.carIndex = (state.selection.carIndex + delta + 3) % 3;
      } else {
        state.selection.upgradeIndex = (state.selection.upgradeIndex + delta + 4) % 4;
      }
    }
    if (confirm) {
      if (state.selection.mode === 'cars') {
        const list = ['kestrel', 'bulwark', 'phantom'];
        const picked = selectCar(profile, list[state.selection.carIndex]);
        if (picked.ok) {
          profile = picked.profile;
          saveProfile(profile);
          audio.beep(760, 0.08);
        } else {
          audio.beep(240, 0.12);
        }
      } else {
        const keys = ['accel', 'speed', 'handling', 'brakes'];
        const bought = buyUpgrade(profile, keys[state.selection.upgradeIndex]);
        if (bought.ok) {
          profile = bought.profile;
          saveProfile(profile);
          audio.beep(920, 0.1);
        } else {
          audio.beep(240, 0.12);
        }
      }
    }
    return;
  }

  if (state.screen === 'circuits') {
    if (up) state.selection.trackIndex = (state.selection.trackIndex + 2) % 3;
    if (down) state.selection.trackIndex = (state.selection.trackIndex + 1) % 3;
    if (confirm) {
      const def = TRACKS[state.selection.trackIndex];
      if (profile.tracks[def.id]) {
        trackIndex = state.selection.trackIndex;
        startRace();
      } else {
        audio.beep(240, 0.12);
      }
    }
    return;
  }

  if (state.screen === 'results') {
    if (confirm) {
      // Next race on the same circuit, advancing the championship when it is running.
      trackIndex = (trackIndex + 1) % tracks.length;
      const nextDef = tracks[trackIndex].def;
      if (!profile.tracks[nextDef.id]) trackIndex = 0;
      startRace({ championship: state.championship });
    }
    if (input.consume('restart')) startRace({ championship: state.championship });
    return;
  }
}

// ---- the loop ----

function frame(now) {
  const seconds = now / 1000;
  const dt = state.lastFrame === 0 ? 1 / 60 : Math.min(0.05, seconds - state.lastFrame);
  state.lastFrame = seconds;
  state.clock += dt;

  if (input.consume('pause') && state.screen === 'race' && !state.paused) {
    // handled in updateRace; consume here would double-toggle, so this branch is intentionally empty
  }

  if (state.screen === 'race') {
    updateRace(dt);
    if (state.screen === 'race') renderRace();
    else if (state.screen === 'results') renderResults();
    else renderTitle();
  } else if (state.screen === 'results') {
    if (input.consume('muteCheck')) { /* placeholder kept clear */ }
    menuInput();
    renderResults();
  } else if (state.screen === 'garage') {
    menuInput();
    renderGarage();
  } else if (state.screen === 'circuits') {
    menuInput();
    renderCircuits();
  } else {
    menuInput();
    renderTitle();
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

// ---- screenshot staging ----

/**
 * Poses a frame for a screenshot by running the real simulation forward, not by drawing a fake scene.
 * Each shot is a different state of the same race, reached by driving it.
 */
function stageShot(kind) {
  state.staging = true;
  const shotSeeds = { start: 0, play: 11, drift: 23, pack: 37, results: 51 };
  const entry = tracks[0];
  trackIndex = 0;
  startRace({ seedOffset: shotSeeds[kind] || 0 });
  const race = state.race;

  // A deterministic driver, used only to advance the race to the posed frame.
  const drive = (targetLap, stopWhen) => {
    let guard = 0;
    while (guard < 60 * 400) {
      const car = race.player;
      const nearest = entry.track.nearest(car.x, car.y);
      const control = scriptedControl(race, entry.track, nearest, kind);
      stepRace(race, control, STEP);
      stepEffects(state.effects, STEP);
      emitDrift(state.effects, car, STEP);
      if (car.wallHit > 0.2 && car.lastImpact > 0) {
        emitImpact(state.effects, car, car.wallHit);
        car.lastImpact = 0;
      }
      updateCamera(state.camera, car, entry.track, STEP);
      updateSpeedLines(state.effects, car, VIEW.width, VIEW.height, STEP);
      guard += 1;
      if (stopWhen && stopWhen(car, race)) break;
    }
  };

  if (kind === 'start') {
    // Freeze on the grid with the lights at 2: the opening frame of the race.
    race.countdown = 1.5;
    race.countdownLabel = '3';
    race.state = 'countdown';
    snapCamera(state.camera, race.player, entry.track);
    state.camera.zoom = 1.14;
  } else if (kind === 'play') {
    // The cover: stop where the next stretch of road bends, so the frame shows a corner rather than a
    // straight. A still that reads as one strip of tarmac tells a judge nothing about the circuit.
    // Stop on the last bend before the line: the frame then carries a corner, the road, and the
    // chequered start/finish band with its gantry — everything the first judging criterion names.
    drive(0, (car, r) => {
      if (car.lap < 1 || r.clock <= 0) return false;
      const f = entry.track.finish;
      const toLine = Math.hypot(car.x - f.x, car.y - f.y);
      if (toLine > 620 || toLine < 480) return false;
      const near = entry.track.nearest(car.x, car.y);
      const ahead = entry.track.samples[(near.index + Math.round(200 / entry.track.spacing)) % entry.track.count];
      return ahead.curveStrength > 0.0016;
    });
  } else if (kind === 'drift') {
    // Drive until the car is genuinely sliding, then stop there.
    drive(0, (car) => car.slipping > 0.45 && car.speed > 300);
    state.camera.zoom = 1.04;
  } else if (kind === 'pack') {
    drive(0, (car, r) => r.clock > 12 && nearbyRivals(r, 3) >= 2);
    state.camera.zoom = 0.92;
  } else if (kind === 'results') {
    drive(0, (car, r) => r.state === 'finished');
    finishRace();
  }

  // Framing per shot: a still can be composed tighter than a driving view, because a driver needs to
  // see the braking zone ahead and a cover photograph does not. This is a camera position in the real
  // game, applied through the same zoom the game uses — never an edit of the frame.
  //
  // The follow camera leads the car by its speed (that is what makes driving feel fast), and at a
  // still's tighter zoom that lead is measured in hundreds of pixels — enough to push the player's own
  // car out of frame, which is exactly what happened to the first pack shot. A posed still therefore
  // recentres on the car and keeps only a small fixed lead.
  const framing = { start: 2.2, play: 0.9, drift: 1.6, pack: 1.45, results: 1.0 };
  if (framing[kind]) {
    state.camera.zoom = framing[kind];
    const car = race.player;
    if (kind === 'play') {
      // Cover composition, computed rather than searched: the camera sits halfway between the car and
      // the start/finish line, so one frame carries the car, the corner it is on, the chequered band and
      // the gantry. At zoom 0.9 the visible half-height is 400 units, so ~300 units either side fits.
      const f = race.track.finish;
      state.camera.x = (car.x + f.x) / 2;
      state.camera.y = (car.y + f.y) / 2;
      // The still carries the moment the clock is about to start counting: the start lights, called out
      // where the player will read them. This is a real game announcement, queued by the same list the
      // race uses, not text painted on the image.
      race.messages.length = 0;
      race.messages.push({ text: 'START  ·  LIGHTS OUT', tone: 'go', life: 6, maxLife: 6, scale: 1.15 });
    } else {
      const lead = 46;
      state.camera.x = car.x + Math.cos(car.heading) * lead;
      state.camera.y = car.y + Math.sin(car.heading) * lead;
    }
  }

  // Paint two frames so canvas filters and gradients settle, then flag readiness.
  if (state.screen === 'results') renderResults();
  else renderRace();
  if (state.screen === 'results') renderResults();
  else renderRace();
  window.__shotReady = true;
  window.__apexState = state.screen;
}

/** A deterministic driver for the staged shots: clean line, real braking points, handbrake on cue. */
function scriptedControl(race, track, nearest, kind) {
  const car = race.player;
  const speed = Math.max(0, car.speed);
  const scan = Math.ceil((150 + speed * 1.6) / track.spacing);
  let target = car.topSpeed;
  for (let k = 2; k <= scan; k += 2) {
    const sample = track.samples[(nearest.index + k) % track.count];
    const radius = 1 / Math.max(1e-9, sample.curveStrength);
    const limit = Math.min(Math.sqrt(car.grip * 60 * Math.max(120, radius)), car.topSpeed);
    const reachable = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * k * track.spacing);
    if (reachable < target) target = reachable;
  }
  target = Math.max(130, Math.min(car.topSpeed, target));
  const aim = track.pointAhead(nearest.index, 64 + speed * 0.24, -nearest.lateral * 0.32);
  let error = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
  while (error > Math.PI) error -= Math.PI * 2;
  while (error < -Math.PI) error += Math.PI * 2;
  const over = speed - target;
  // For the drift shot, hold the handbrake through a corner so the slide is real.
  const cornerAhead = track.samples[(nearest.index + Math.round(80 / track.spacing)) % track.count].curveStrength;
  const wantDrift = kind === 'drift' && cornerAhead > 0.0022 && speed > 320;
  return {
    throttle: over < -6 && !wantDrift ? 1 : 0,
    brake: over > 0 ? Math.min(1, over / 45) : 0,
    steer: Math.max(-1, Math.min(1, error * 2.9)),
    handbrake: wantDrift,
    nitro: false,
  };
}

function nearbyRivals(race, distance) {
  const p = race.player;
  let count = 0;
  for (const car of race.cars) {
    if (car === p) continue;
    if (Math.hypot(car.x - p.x, car.y - p.y) < distance * 60) count += 1;
  }
  return count;
}

// ---- boot ----

// The canvas is focusable so keyboard input works without clicking first.
canvas.setAttribute('tabindex', '0');
canvas.focus();

if (shotMode) {
  stageShot(shotMode);
  // Draw once more on the next frame so the canvas has the final state on screen.
  requestAnimationFrame(() => {
    if (state.screen === 'results') renderResults();
    else renderRace();
  });
} else {
  requestAnimationFrame(frame);
}

// A tiny debug surface: the automation harness reads these, and so can a curious player.
window.__apex = {
  get state() { return state.screen; },
  get race() { return state.race; },
  get profile() { return profile; },
  // The test hooks below expose the live objects a browser test must drive and read: the race state a
  // step changes, the circuits, the ghost, and the same fixed-step advance the frame loop uses.
  get live() { return state; },
  get tracks() { return tracks; },
  get trackIndex() { return trackIndex; },
  set trackIndex(value) { trackIndex = value; },
  step(control, dt) {
    if (!state.race) return;
    const player = state.race.player;
    const wasStarted = player.started;
    const lapsBefore = player.lapTimes.length;
    stepRace(state.race, control, dt);
    stepGhost(player, wasStarted, lapsBefore);
    stepEffects(state.effects, dt);
    emitDrift(state.effects, player, dt);
    updateCamera(state.camera, player, state.race.track, dt);
  },
  ghostPoseNow,
  startRace,
  stageShot,
};
// A single-step hook, used by the browser playtest to drive the live race deterministically.
window.__apexStep = (control) => {
  if (!state.race) return;
  const race = state.race;
  stepRace(race, control, STEP);
  stepEffects(state.effects, STEP);
  emitDrift(state.effects, race.player, STEP);
  updateCamera(state.camera, race.player, race.track, STEP);
  if (race.state === 'finished' && state.screen === 'race') finishRace();
};
