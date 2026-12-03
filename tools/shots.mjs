// Captures the four required screenshots from the real game in Chromium. Each shot is a different
// state of an actual race, reached by running the simulation — never a mocked-up drawing.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';

const PORT = process.env.PORT || '8098';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'screenshots';

const SHOTS = [
  { name: '1-cover.jpg', query: '?shot=play&seed=11', label: 'cover gameplay' },
  { name: '2-drift.jpg', query: '?shot=drift&seed=23', label: 'drift action' },
  { name: '3-pack.jpg', query: '?shot=pack&seed=37', label: 'racing competition' },
  { name: '4-results.jpg', query: '?shot=results&seed=51', label: 'finish and results' },
];

function startServer() {
  const proc = spawn('node', ['serve.ts', '--port', PORT], { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'] });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 15000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes('is on')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
  });
}

mkdirSync(OUT, { recursive: true });
const server = await startServer();
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });

const problems = [];
page.on('pageerror', (err) => problems.push(String(err)));
page.on('console', (msg) => {
  if (msg.type() === 'error') problems.push(msg.text());
});

for (const shot of SHOTS) {
  await page.goto(BASE + shot.query, { waitUntil: 'networkidle' });
  // Wait for the game to finish posing the frame itself.
  await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 }).catch(() => {
    problems.push(`${shot.name}: __shotReady never set`);
  });
  await page.waitForTimeout(260);
  const file = `${OUT}/${shot.name}`;
  // The canvas is the game; screenshot the element so the page's letterboxing is not in the file.
  const canvas = await page.$('#game');
  // The dossier caps a screenshot at 256 KiB, so the encoder quality is chosen to land under it.
  // Resolution stays at 2x: sharpening a 1280x720 frame is what makes the HUD legible when the image
  // is shrunk, and it is quality — not resolution — that spends the byte budget.
  let quality = 92;
  for (; quality >= 55; quality -= 4) {
    await canvas.screenshot({ path: file, type: 'jpeg', quality });
    if (statSync(file).size <= 256 * 1024 - 4096) break;
  }
  const size = statSync(file).size;
  const state = await page.evaluate(() => window.__apexState);
  console.log(`${shot.name.padEnd(15)} ${String(Math.round(size / 1024)).padStart(4)} KiB  state ${state}  (${shot.label})`);
}

await browser.close();
server.kill();

if (problems.length) {
  console.log('\nPROBLEMS:');
  for (const p of problems) console.log('  -', p);
  process.exit(1);
}
console.log('\nfour screenshots written to screenshots/');
