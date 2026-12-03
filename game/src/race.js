// The race itself: the countdown, the lap and checkpoint bookkeeping, the running order, the drift
// score, the finish, and the championship that ties the rounds together. Everything here is state
// plus pure updates, so the renderer only ever reads it.

import { RACE, DRIFT, NITRO, CHAMPIONSHIP, PHYSICS, MEDALS } from './config.js';
import { createCar, stepCar, resolveWall, resolveCarPair, clamp01 } from './physics.js';
import { baseSpec } from './physics.js';
import { createOpponent, driveOpponent } from './opponents.js';
import { findModel, RIVALS } from './vehicle.js';

const TAU = Math.PI * 2;

/** Build the field for one race: the player plus four rivals, on the grid, in order. */
export function createRace({ track, carId, upgrades, rivals = RIVALS, seedRandom }) {
  const model = findModel(carId);
  const player = createCar(baseSpec(model), { ...track.grid[3], x: track.grid[3].x, y: track.grid[3].y }, upgrades);
  player.inputSource = 'player';
  player.name = 'YOU';
  // The player is always white-and-gold, whatever car they drive, so their car is never the same
  // colour as a rival's in the standings or on the track.
  player.color = '#ffd24a';
  player.progress = 0;
  player.started = false;
  player.startClock = 0;
  player.lap = 0;
  player.checkpoint = 0;
  player.lastCheckpoint = 0;
  player.lapTimes = [];
  player.bestLap = null;
  player.lapStart = 0;
  player.driftScore = 0;
  player.driftChain = 0;
  player.driftTimer = 0;
  player.driftActive = false;
  player.driftBest = 0;
  player.totalDrift = 0;

  const cars = [player];
  const slots = [0, 1, 2, 4, 5];
  rivals.forEach((rival, i) => {
    const slot = slots[i % slots.length];
    const pose = track.grid[slot];
    const car = createOpponent(rival, { x: pose.x, y: pose.y, heading: pose.heading }, {}, seedRandom);
    car.progress = 0;
    car.started = false;
    car.startClock = 0;
    car.lap = 0;
    car.checkpoint = 0;
    car.lapTimes = [];
    car.lapStart = 0;
    car.bestLap = null;
    car.gridSlot = slot;
    cars.push(car);
  });

  return {
    track,
    cars,
    player,
    state: 'countdown', // countdown | racing | finished
    countdown: RACE.countdownFrom * RACE.countdownStep,
    countdownLabel: String(RACE.countdownFrom),
    clock: 0,
    lap: 1,
    laps: track.laps,
    position: 4,
    fieldSize: cars.length,
    leaderProgress: 0,
    messages: [],
    finishOrder: [],
    results: null,
    bestLap: null,
    driftPopup: 0,
    lastOvertake: 0,
    checkpointFlash: 0,
    lapFlash: 0,
    finalLapShown: false,
    finishedAt: 0,
    paused: false,
  };
}

/** Announce something in the middle of the screen; the renderer fades it out. */
export function pushMessage(race, text, tone = 'info', scale = 1) {
  race.messages.push({ text, tone, life: RACE.countdownStep * 2.1, maxLife: RACE.countdownStep * 2.1, scale });
  if (race.messages.length > 4) race.messages.shift();
}

/** Where a car is in the race, as a fraction of the total: laps plus how far round this lap. */
function progressOf(car, track, startIndex) {
  const nearest = car.nearestIndex ?? startIndex;
  let along = nearest - startIndex;
  if (along < 0) along += track.count;
  return car.lap + along / track.count;
}

/** Advance the whole race by one fixed step. `control` is the player's input for this step. */
export function stepRace(race, control, dt) {
  if (race.paused) return;
  const { track, player, cars } = race;

  // Messages age out whatever the state.
  for (const message of race.messages) message.life -= dt;
  race.messages = race.messages.filter((message) => message.life > 0);
  race.checkpointFlash = Math.max(0, race.checkpointFlash - dt * 1.6);
  race.lapFlash = Math.max(0, race.lapFlash - dt * 1.2);
  race.driftPopup = Math.max(0, race.driftPopup - dt * 1.4);

  // Countdown: three beats, then GO, and the field is released.
  if (race.state === 'countdown') {
    race.countdown -= dt;
    const beat = Math.ceil(race.countdown / RACE.countdownStep);
    const label = beat > 0 ? String(beat) : 'GO';
    if (label !== race.countdownLabel) {
      race.countdownLabel = label;
    }
    if (race.countdown <= 0) {
      race.state = 'racing';
      pushMessage(race, 'GO', 'go', 1.5);
    }
    // Cars hold still on the grid through the countdown, but the engine note rises.
    for (const car of cars) {
      car.throttleVisual = car === player ? (control.throttle ?? 0) * 0.7 : 0.4 + Math.sin(race.clock * 3) * 0.1;
      car.nearestIndex = track.nearest(car.x, car.y).index;
      car.progress = progressOf(car, track, track.startIndex);
    }
    race.clock += dt;
    return;
  }

  race.clock += dt;

  // Player: nitro is the only input that needs the tank's state.
  player.nitroActive = control.nitro && player.nitro > NITRO.minToFire;
  const playerNearest = track.nearest(player.x, player.y);
  const playerSurface = { offRoad: !playerNearest.onRoad };
  stepCar(player, control, dt, playerSurface);

  // Rivals.
  for (const car of cars) {
    if (car === player) continue;
    car.nearestIndex = track.nearest(car.x, car.y).index;
    car.progress = progressOf(car, track, track.startIndex);
  }
  const leaderProgress = Math.max(...cars.map((car) => car.progress));
  race.leaderProgress = leaderProgress;
  for (const car of cars) {
    if (car === player) continue;
    driveOpponent(car, track, { cars, leaderProgress }, dt);
  }

  // Walls, then car-to-car, then walls again so a push cannot leave a car outside the barrier.
  for (const car of cars) {
    const nearest = track.nearest(car.x, car.y);
    car.nearestIndex = nearest.index;
    car.onRoad = nearest.onRoad;
    if (resolveWall(car, nearest, track)) {
      const impact = car.wallHit;
      if (impact > 0.12) {
        race.playerImpact = car === player ? Math.max(race.playerImpact || 0, impact) : race.playerImpact || 0;
        if (car === player) race.shake = Math.min(1, (race.shake || 0) + impact * 0.7);
        car.driftActive = false;
        if (car === player && player.driftChain > 40) {
          pushMessage(race, `DRIFT LOST  +${Math.round(player.driftChain)}`, 'warn', 0.9);
          player.driftChain = 0;
        }
      }
    }
  }

  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const impact = resolveCarPair(cars[i], cars[j]);
      if (impact > 0.3) {
        race.shake = Math.min(1, (race.shake || 0) + impact * 0.32);
      }
    }
  }

  // Progress and running order.
  for (const car of cars) {
    const nearest = track.nearest(car.x, car.y);
    car.nearestIndex = nearest.index;
    car.lateral = nearest.lateral;
    car.progress = progressOf(car, track, track.startIndex);
  }

  const previousPosition = race.position;
  const order = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  race.order = order;
  race.position = order.indexOf(player) + 1;
  if (race.position < previousPosition && race.state === 'racing') {
    race.lastOvertake = 1;
    pushMessage(race, `OVERTAKE  P${race.position}`, 'good', 1.1);
  }
  race.lastOvertake = Math.max(0, race.lastOvertake - dt * 1.2);

  // Checkpoints and laps, for every car. A gate counts only in order, which is what stops a driver
  // cutting the infield and being credited with a lap.
  const gates = track.checkpoints;
  for (const car of cars) {
    if (car.finished) continue;
    const nextGate = gates[car.checkpoint % gates.length];
    const dx = car.x - nextGate.x;
    const dy = car.y - nextGate.y;
    const along = dx * Math.cos(nextGate.heading) + dy * Math.sin(nextGate.heading);
    const across = dx * nextGate.normal.x + dy * nextGate.normal.y;
    if (Math.abs(along) < track.width * 0.62 && Math.abs(across) < track.halfWidth * 1.25) {
      car.checkpoint += 1;
      if (car === player) {
        race.checkpointFlash = 1;
        player.nitro = Math.min(1, player.nitro + NITRO.checkpointGain);
        pushMessage(race, `CHECKPOINT ${car.checkpoint % gates.length || gates.length}/${gates.length}`, 'info', 0.85);
      }
    }

    // The finish line is a gate too. A car's first crossing of it starts its clock — that is the
    // standing start — and every crossing after it completes a lap, credited only with all the
    // checkpoint gates behind it. Without the first-crossing rule the run from the grid to the line
    // would be an untimed out-lap, and the laps would no longer sum to the race time.
    const dxf = car.x - track.finish.x;
    const dyf = car.y - track.finish.y;
    const alongF = dxf * Math.cos(track.finish.heading) + dyf * Math.sin(track.finish.heading);
    const acrossF = dxf * -Math.sin(track.finish.heading) + dyf * Math.cos(track.finish.heading);
    const onLine = Math.abs(alongF) < 14 && Math.abs(acrossF) < track.halfWidth * 1.3;
    if (onLine && !car.started) {
      car.started = true;
      car.startClock = race.clock;
      car.lapStart = race.clock;
      car.lap = 1;
      car.checkpoint = 0;
    } else if (onLine && car.checkpoint >= gates.length) {
      car.checkpoint = 0;
      car.lap += 1;
      const lapTime = race.clock - car.lapStart;
      // The starting crossing began the clock; every crossing after it is a timed lap.
      car.lapTimes.push(lapTime);
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      if (car === player) {
        race.lapFlash = 1;
        if (race.bestLap === null || lapTime < race.bestLap) {
          race.bestLap = lapTime;
          pushMessage(race, `BEST LAP  ${formatTime(lapTime)}`, 'good', 1.05);
        }
      }
      car.lapStart = race.clock;

      if (car === player) {
        if (car.lap > race.laps) {
          finishCar(race, car);
        } else if (car.lap === race.laps) {
          pushMessage(race, 'FINAL LAP', 'warn', 1.35);
          race.finalLapShown = true;
        }
        // The lap counter in the corner already says the lap: a second, centred copy only clutters
        // the racing line, so the middle is reserved for things the corner cannot show.
      } else if (car.lap > race.laps) {
        finishCar(race, car);
      }
    }
  }

  // Drift scoring, player only: points accrue while the car is sideways under power, and a chain
  // survives a short gap so a linked set of corners pays more than three separate slides.
  scoreDrift(race, player, dt);

  if (player.finished && race.state === 'racing') {
    race.state = 'finished';
    race.finishedAt = race.clock;
    race.results = buildResults(race);
  }
}

/** Award drift points, keep the chain alive across a short gap, and bank it cleanly. */
function scoreDrift(race, car, dt) {
  const sliding = car.slipping > DRIFT.minAngle * 0.8 && car.speed > 150 && car.onRoad;
  const angle = clamp01((car.slipAngle - DRIFT.minAngle) / (DRIFT.fullAngle - DRIFT.minAngle));
  if (sliding) {
    car.driftActive = true;
    car.driftTimer = DRIFT.chainWindowSec;
    const speedFactor = clamp01(car.speed / car.topSpeed);
    const gain = DRIFT.pointsPerSec * angle * (0.55 + speedFactor * 0.9) * dt;
    car.driftChain += gain;
    car.totalDrift += gain;
    car.driftScore = Math.round(car.totalDrift);
    car.nitro = Math.min(1, car.nitro + gain * NITRO.driftGainPerPoint);
    race.driftPopup = 1;
  } else if (car.driftActive) {
    car.driftTimer -= dt;
    if (car.driftTimer <= 0) {
      // The chain ends: a long clean slide is worth a bonus over the same points in pieces.
      const bonus = car.driftChain > 120 ? car.driftChain * (DRIFT.cleanBonus - 1) : 0;
      if (bonus > 0) {
        car.totalDrift += bonus;
        car.driftScore = Math.round(car.totalDrift);
        pushMessage(race, `CLEAN DRIFT  +${Math.round(car.driftChain + bonus)}`, 'good', 0.95);
      }
      car.driftBest = Math.max(car.driftBest, car.driftChain);
      car.driftChain = 0;
      car.driftActive = false;
    }
  }
}

function finishCar(race, car) {
  if (car.finished) return;
  car.finished = true;
  car.finishTime = race.clock;
  car.finishPosition = race.finishOrder.length + 1;
  race.finishOrder.push(car);
}

/** The results table: position, name, total time, best lap, and the drift score that pays. */
export function buildResults(race) {
  // Cars are classified on the road as well as at the flag: a race ends when the player crosses the
  // line, and a rival still running is placed by the ground it has covered, not called a non-finisher.
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  const leader = order[0];
  const rows = order.map((car, index) => {
    // A car still on the road when the flag falls gets an estimate: its elapsed time plus the time
    // the ground left to cover would take at its own average pace. It is labelled as running, never
    // as a finisher, so the table never claims a time a car did not set.
    let projected = null;
    if (!car.finished && car.progress > 0 && race.clock > 0) {
      const covered = Math.max(0.02, car.progress);
      const pace = race.clock / covered;
      projected = pace * race.laps;
    }
    return {
      position: index + 1,
      name: car === race.player ? 'YOU' : car.name,
      color: car === race.player ? race.player.color : car.color,
      isPlayer: car === race.player,
      finished: car.finished,
      running: !car.finished,
      time: car.finished ? car.finishTime : projected,
      gap: car.finished ? car.finishTime - (leader.finished ? leader.finishTime : 0) : null,
      laps: car.lapTimes.slice(),
      bestLap: car.bestLap,
      drift: car === race.player ? car.driftScore : 0,
      progress: car.progress,
    };
  });
  const playerRow = rows.find((row) => row.isPlayer);
  const medal = medalFor(race, playerRow);
  return { rows, medal, position: playerRow.position, fieldSize: rows.length, finished: playerRow.finished };
}

/** Gold, silver or bronze against the circuit's par time, and nothing if the race was slow. */
function medalFor(race, row) {
  if (!row || !row.finished) return MEDALS.none;
  const par = race.track.par * RACE.laps;
  const ratio = row.time / par;
  if (ratio <= RACE.medalGold) return MEDALS.gold;
  if (ratio <= RACE.medalSilver) return MEDALS.silver;
  if (ratio <= RACE.medalBronze) return MEDALS.bronze;
  return MEDALS.none;
}

/** Points for a finishing position in the championship. */
export function championshipPoints(position) {
  const table = CHAMPIONSHIP.pointsByPosition;
  return table[Math.min(position, table.length) - 1] ?? 0;
}

/** Format seconds as m:ss.mmm, the way a lap time is read on a timing screen. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  const secs = Math.floor(rest);
  const millis = Math.floor((rest - secs) * 1000);
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** mm:ss.mmm without the leading minutes digit, for a short readout. */
export function formatShort(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--.---'
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes > 0 ? `${minutes}:` : ''}${rest.toFixed(3).padStart(minutes > 0 ? 6 : 3, '0')}`;
}

export { TAU, PHYSICS };
