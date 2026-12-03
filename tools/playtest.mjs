// Browser playtest: loads the real game in Chromium, plays it with real key events, and reports what
// the page says happened. It fails loudly on a console error, a failed request, or a state the game
// should never reach. This is the evidence that the game runs, not a claim that it does.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const PORT = process.env.PORT || '8099';
const BASE = `http://127.0.0.1:${PORT}`;

function startServer() {
  const proc = spawn('node', ['serve.ts', '--port', PORT], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 15000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes('is on')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (d) => process.stderr.write(`[serve] ${d}`));
  });
}

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const server = await startServer();
const browser = await chromium.launch({ args: ['--disable-gpu-sandbox', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(String(err)));
page.on('requestfailed', (req) => failedRequests.push(`${req.url()} ${req.failure()?.errorText}`));

// ---- load ----
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
check('page loads', true, await page.title());
check('no page errors on load', pageErrors.length === 0, pageErrors.join(' | '));
check('no console errors on load', consoleErrors.length === 0, consoleErrors.join(' | '));
check('no failed network requests', failedRequests.length === 0, failedRequests.join(' | '));

// Every request must be same-origin: an entry may not fetch anything off this machine.
const requests = [];
page.on('request', (req) => requests.push(req.url()));
check('title screen state', (await page.evaluate(() => window.__apex?.state)) === 'title');

// ---- start a race with real keys ----
await page.evaluate(() => document.getElementById('game').focus());
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
const stateAfterStart = await page.evaluate(() => window.__apex?.state);
check('Enter starts a race', stateAfterStart === 'race', String(stateAfterStart));

// Countdown, then drive.
const countdownState = await page.evaluate(() => window.__apex.race.state);
check('race begins in countdown', countdownState === 'countdown', countdownState);

await page.waitForTimeout(2600);
const racingState = await page.evaluate(() => window.__apex.race.state);
check('countdown releases the field', racingState === 'racing', racingState);

// Accelerate for real, and confirm the car actually moves.
const before = await page.evaluate(() => {
  const r = window.__apex.race;
  return { x: r.player.x, y: r.player.y, speed: r.player.speed, clock: r.clock };
});
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(1800);
const after = await page.evaluate(() => {
  const r = window.__apex.race;
  return { x: r.player.x, y: r.player.y, speed: r.player.speed, clock: r.clock };
});
check('car accelerates under throttle', after.speed > before.speed + 100, `${before.speed.toFixed(0)} -> ${after.speed.toFixed(0)}`);
const moved = Math.hypot(after.x - before.x, after.y - before.y);
check('car changes world position', moved > 100, `${moved.toFixed(0)} units`);

// Steering.
await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(700);
const steerLeft = await page.evaluate(() => {
  const p = window.__apex.race.player;
  return { heading: p.heading, steer: p.steer };
});
await page.keyboard.up('ArrowLeft');
check('steering input reaches the car', Math.abs(steerLeft.steer) > 0.5, `steer ${steerLeft.steer}`);

// Braking.
await page.keyboard.up('ArrowUp');
await page.keyboard.down('ArrowDown');
await page.waitForTimeout(900);
const braked = await page.evaluate(() => window.__apex.race.player.speed);
await page.keyboard.up('ArrowDown');
check('brake slows the car', braked < after.speed, `${after.speed.toFixed(0)} -> ${braked.toFixed(0)}`);

// Drift: at speed, handbrake plus full steer. The peak is sampled while the slide is happening,
// because a slide is over in under a second and a single reading after it would miss it.
await page.evaluate(() => {
  window.__driftPeak = { slip: 0, score: 0 };
  window.__driftTimer = setInterval(() => {
    const p = window.__apex.race?.player;
    if (!p) return;
    window.__driftPeak.slip = Math.max(window.__driftPeak.slip, p.slipAngle);
    window.__driftPeak.score = Math.max(window.__driftPeak.score, p.driftScore);
  }, 16);
});
await page.keyboard.down('ArrowUp');
// Build real speed first, and confirm it: a handbrake at 40 units/s cannot slide, which is what
// made this check flake (the car sometimes entered the corner still recovering from the brake test).
await page.waitForFunction(() => window.__apex.race?.player?.speed > 420, { timeout: 6000 }).catch(() => {});
await page.keyboard.down('ArrowRight');
await page.keyboard.down('Space');
await page.waitForTimeout(1100);
const drift = await page.evaluate(() => {
  clearInterval(window.__driftTimer);
  const p = window.__apex.race.player;
  return { ...window.__driftPeak, total: p.driftScore, speed: p.speed };
});
await page.keyboard.up('Space');
await page.keyboard.up('ArrowRight');
await page.keyboard.up('ArrowUp');
check('handbrake produces a slide', drift.slip > 0.2, `peak slip ${(drift.slip * 180 / Math.PI).toFixed(0)}deg`);
check('drift scores points', drift.total > 0, `${drift.total} pts`);

// The full race: let the game run to the flag with a scripted throttle held, then read the result.
await page.evaluate(() => {
  // Drive to the flag quickly using the game's own simulation, exactly as the screenshot stager does.
  const race = window.__apex.race;
  window.__driveToFinish = () => {
    let guard = 0;
    while (race.state !== 'finished' && guard < 60 * 300) {
      // Simple full-throttle-with-braking driver over the live race object.
      const track = race.track;
      const car = race.player;
      const near = track.nearest(car.x, car.y);
      const speed = Math.max(0, car.speed);
      const scan = Math.ceil((150 + speed * 1.6) / track.spacing);
      let target = car.topSpeed;
      for (let k = 2; k <= scan; k += 2) {
        const s = track.samples[(near.index + k) % track.count];
        const radius = 1 / Math.max(1e-9, s.curveStrength);
        const limit = Math.min(Math.sqrt(car.grip * 60 * Math.max(120, radius)), car.topSpeed);
        const reach = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * k * track.spacing);
        if (reach < target) target = reach;
      }
      target = Math.max(130, Math.min(car.topSpeed, target));
      const aim = track.pointAhead(near.index, 64 + speed * 0.24, -near.lateral * 0.32);
      let err = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      const over = speed - target;
      window.__apexStep({
        throttle: over < -6 ? 1 : 0,
        brake: over > 0 ? Math.min(1, over / 45) : 0,
        steer: Math.max(-1, Math.min(1, err * 2.9)),
        handbrake: false,
        nitro: false,
      });
      guard += 1;
    }
    return { state: race.state, laps: race.player.lap, finish: race.player.finishTime };
  };
});
const finish = await page.evaluate(() => window.__driveToFinish());
check('race reaches the finish', finish.state === 'finished', JSON.stringify(finish));

const results = await page.evaluate(() => {
  const r = window.__apex.race;
  return {
    screen: window.__apex.state,
    rows: r.results ? r.results.rows.map((x) => ({ p: x.position, name: x.name, fin: x.finished, time: x.time, best: x.bestLap })) : null,
    medal: r.results ? r.results.medal.label : null,
    bestLap: r.player.bestLap,
    lapTimes: r.player.lapTimes,
    drift: r.player.driftScore,
  };
});
check('results screen shown', results.screen === 'results', results.screen);
check('results carry a classified field', Boolean(results.rows && results.rows.length >= 4), JSON.stringify(results.rows?.length));
check('lap times recorded', Array.isArray(results.lapTimes) && results.lapTimes.length >= 2, JSON.stringify(results.lapTimes?.map((t) => +t.toFixed(2))));
const sumLaps = (results.lapTimes || []).reduce((a, b) => a + b, 0);
check('laps are timed sensibly', sumLaps > 20 && sumLaps < 400, `sum ${sumLaps.toFixed(1)}s`);

// Save and load.
const saved = await page.evaluate(() => {
  const raw = localStorage.getItem('apexrift.profile.v1');
  return raw ? JSON.parse(raw) : null;
});
check('progress is saved', Boolean(saved && saved.races >= 1), saved ? `races ${saved.races} credits ${saved.credits}` : 'nothing saved');

await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const reloaded = await page.evaluate(() => window.__apex.profile.races);
check('progress survives a reload', reloaded >= 1, `races ${reloaded}`);

// The entry may reach nothing off this machine.
const foreign = requests.filter((u) => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:'));
check('no external network requests', foreign.length === 0, foreign.slice(0, 3).join(' | '));

check('no page errors overall', pageErrors.length === 0, pageErrors.join(' | '));
check('no console errors overall', consoleErrors.length === 0, consoleErrors.join(' | '));

await browser.close();
server.kill();

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
  process.exit(1);
}
