// Verifies the lap ghost end to end in a real browser: record a lap, confirm it saved, reload, and
// confirm the ghost replays on the next race and never crosses circuits.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const PORT = '8099';
const BASE = `http://127.0.0.1:${PORT}`;
const proc = spawn('node', ['serve.ts', '--port', PORT], { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('no server')), 15000);
  proc.stdout.on('data', (d) => { if (String(d).includes('is on')) { clearTimeout(t); res(); } });
});

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  ok ? pass++ : fail++;
};

// A lap recorded by real driving: hold throttle, and steer with a simple line follower driven from
// the page itself so the lap is a genuine completed lap, not a teleport.
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.evaluate(() => { window.__apex.startRace({}); });
// startRace assigns the live race, so read it only after the call has run.
await page.waitForFunction(() => Boolean(window.__apex.race), { timeout: 5000 });

const lapTime = await page.evaluate(async () => {
  const apex = window.__apex;
  const race = apex.race;
  const track = apex.tracks[apex.trackIndex].track;
  const STEP = 1 / 60;
  let guard = 0;
  while (guard < 60 * 200 && !race.cars.every((c) => c.finished)) {
    const car = race.player;
    const near = track.nearest(car.x, car.y);
    const speed = Math.max(0, car.speed);
    const scan = Math.ceil((150 + speed * 1.6) / track.spacing);
    let target = car.topSpeed;
    for (let k = 2; k <= scan; k += 2) {
      const s = track.samples[(near.index + k) % track.count];
      const r = 1 / Math.max(1e-9, s.curveStrength);
      const limit = Math.min(Math.sqrt(car.grip * 60 * Math.max(120, r)), car.topSpeed);
      const reachable = Math.sqrt(limit * limit + 2 * car.brakeForce * 0.86 * k * track.spacing);
      if (reachable < target) target = reachable;
    }
    const aim = track.pointAhead(near.index, 64 + speed * 0.24, -near.lateral * 0.32);
    let err = Math.atan2(aim.y - car.y, aim.x - car.x) - car.heading;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const over = speed - Math.max(110, target);
    apex.step({ throttle: over < -6 ? 1 : 0, brake: over > 0 ? Math.min(1, over / 45) : 0, steer: Math.max(-1, Math.min(1, err * 2.9)), handbrake: false, nitro: false }, STEP);
    guard += 1;
  }
  return { best: race.player.bestLap, done: race.player.finished };
});

check('a full lap was driven', Number.isFinite(lapTime.best) && lapTime.best > 0, `best lap ${lapTime.best?.toFixed(2)}s`);

const saved = await page.evaluate(() => {
  const key = 'apexrift.ghost.v1.' + window.__apex.tracks[window.__apex.trackIndex].track.id;
  const raw = localStorage.getItem(key);
  if (!raw) return { ok: false };
  const parsed = JSON.parse(raw);
  return { ok: true, samples: parsed.samples.length, lapTime: parsed.lapTime, key };
});
check('the best lap was saved as a ghost', saved.ok && saved.samples > 100, `${saved.samples} samples under ${saved.key}`);

// Reload: a saved ghost must survive, and must be loaded for its own circuit only.
await page.reload({ waitUntil: 'networkidle' });
const afterReload = await page.evaluate(() => {
  const apex = window.__apex;
  apex.startRace({});
  const g = apex.live.ghost;
  return { has: Boolean(g && g.best), lapTime: g?.best?.lapTime ?? null };
});
check('the ghost loads after a reload', afterReload.has, `records ${afterReload.lapTime?.toFixed(2)}s`);

const replayed = await page.evaluate(() => {
  const apex = window.__apex;
  // Advance into the lap so the ghost must be somewhere on the road.
  for (let i = 0; i < 60 * 4; i += 1) {
    apex.step({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false }, 1 / 60);
  }
  const pose = apex.ghostPoseNow();
  return { pose: pose ? { x: Math.round(pose.x), y: Math.round(pose.y) } : null, ghost: Boolean(apex.live.ghost?.best) };
});
check('the ghost replays at a real position on the road', Boolean(replayed.pose), replayed.pose ? `at ${replayed.pose.x},${replayed.pose.y}` : 'no pose');

// A ghost recorded on one circuit must not appear on another.
const cross = await page.evaluate(() => {
  const apex = window.__apex;
  apex.trackIndex = (apex.trackIndex + 1) % apex.tracks.length;
  apex.startRace({});
  return { has: Boolean(apex.live.ghost?.best), id: apex.tracks[apex.trackIndex].track.id };
});
check('a ghost never leaks onto another circuit', !cross.has, `circuit ${cross.id}`);

check('no page or console errors', errors.length === 0, errors.slice(0, 2).join(' | '));

console.log(`\n${pass}/${pass + fail} ghost checks passed`);
await browser.close();
proc.kill();
process.exit(fail === 0 ? 0 : 1);
