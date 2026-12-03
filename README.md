# APEX RIFT: VELOCITY CLASH

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/ilhamarief802/apex-rift-velocity-clash/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/ilhamarief802/apex-rift-velocity-clash/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)


**OWN THE CORNERS. BREAK THE LIMITS.**

A futuristic arcade racing game that runs in a desktop browser from static files. No install, no build
step, no network request, no external font, image or audio asset — every pixel and every sound is
generated at runtime from the same numbers the simulation uses.

Built for [make.fun](https://make.fun)'s *Make the best racing game* bounty.

## Run it

```sh
node serve.ts
```

Then open <http://localhost:8080>. Node.js 22.18 or newer (the game is plain ES modules; the dev
server is TypeScript that Node runs directly).

To play without the dev server, serve `game/` with any static file server — it only needs to send
`text/javascript` for `.js`. Opening `game/index.html` directly from the filesystem will not work,
because browsers block ES module imports over `file://`.

## Controls

| Action | Key |
|---|---|
| Throttle | `W` or `↑` |
| Brake / reverse | `S` or `↓` |
| Steer | `A` `D` or `←` `→` |
| Handbrake (drift) | `Space` |
| Nitro | `Shift` |
| Restart race | `R` |
| Pause | `P` |
| Camera zoom | `C` |
| Mute | `M` |
| Menus | `↑` `↓` to move, `Enter` to confirm, `Esc` back |

## The three circuits

Each is a closed polygon whose corners are real arcs with real straights between them, so the lap has
genuine braking zones rather than a continuous curve. All three are verified free of self-intersection
and pinch by `tools/audit.mjs`.

| Circuit | Character | Width | Corners | Min radius |
|---|---|---|---|---|
| **HALCYON SPUR** | Three long straights into three hairpins. The fastest circuit and the one where a late brake costs most, because every corner is entered from top speed. | 150 | 3 | 270 |
| **MERIDIAN SPINE** | Eight corners with two fast sweepers and a tight chicane pair. A rhythm circuit: the exit of one corner sets up entry to the next. | 142 | 8 | 175 |
| **VELLUM ASCENT** | Nine corners, the tightest of the three. A technical circuit where a smooth line beats power. | 136 | 9 | 202 |

## The three cars

They are told apart by silhouette first — a long wedge, a blocky coupe, a low arrowhead — then by how
they behave.

| Car | Role | Top speed | Grip | What it rewards |
|---|---|---|---|---|
| **KESTREL VR-4** | Balanced | 940 | 7.4 | Consistency. The car the others are measured against. |
| **BULWARK GT** | Top speed | 1030 | 6.5 | Bravery on the straight, patience in the hairpin — it is the heaviest and turns slowest. |
| **PHANTOM IX** | Handling | 900 | 8.9 | An early, committed brake. Turns in earliest and drifts cleanest, gives away top speed. |

## Driving model

The car is simulated at a fixed 60 Hz on a 2D plane with a position, heading, velocity vector and a
steering angle. Three numbers make it feel like a car rather than a dot:

- **Cornering speed** comes from two physical ceilings, whichever is lower — the tyres' lateral
  capacity (`v² ≤ grip · 60 · R`) and the steering geometry (`v/R ≤ turnRate · (1 − 0.52·v/topSpeed)`).
  A hairpin caps a fast car near a third of its top speed; a long sweeper lets it run.
- **Lateral grip** decays the sideways component of velocity only, so a slide is a decision: the nose
  turns faster than the tyres can follow, and self-aligning torque settles the slide into an angle you
  can hold instead of a spin.
- **Momentum and drag** are real: rolling resistance plus aerodynamic drag, with a lower grip and a
  hard speed cap off the road.

A handbrake drops lateral grip to roughly a fifth, which is what produces a drift. Drift points accrue
from slide angle and speed while the car is on the road; a chain survives a short gap, so a linked set
of corners pays more than the same slides taken apart.

Measured over a full three-lap race (`tools/profile.mjs`), a clean line spends **9–16 %** of the race
on the brakes and slows to **29–38 %** of top speed in the tightest corners.

## The rivals

Five rivals drive the same physics as the player, through a braking-point driver rather than a scripted
path. Each one looks down the road, keeps the limit hardest to reach (discounting a limit `d` away by
the speed it can still shed, `v² = limit² + 2·a·d`), and brakes only when it must. They differ in
braking point, commitment, skill and the lane they prefer — so the field strings out the way a race
does. A rubber band of a few percent keeps the pack together without erasing a mistake.

Measured field spread over three laps: **4–6 seconds** across six cars.

### Your ghost

Your best lap on a circuit is recorded at the simulation's own fixed step and replayed on later laps as
a translucent car. It is the cheapest honest rival in the game: no AI, no rubber band, just the line you
actually drove. A slower lap never replaces a faster one, the save is keyed per circuit so a record set
on one track cannot appear on another, and a corrupt or half-written save degrades to "no ghost" instead
of stopping the game. `tools/test-ghost-live.mjs` records a real lap in Chromium, reloads the page and
checks the ghost replays at a real position on its own circuit.

## Source layout

`main.ts` is the entrypoint the grader runs: it copies `game/` and `screenshots/` to the output
directory and writes `dossier.json` with the vendored make.fun library. `vendor/makefun-game.ts` is the
kit's file, unmodified. All game logic lives in plain ES modules under `game/src/`:

| Module | Its one job |
|---|---|
| `config.js` | Every tuning number and colour in the game, in one place. |
| `random.js` | Seeded pseudo-random numbers, so a staged screenshot is reproducible frame for frame. |
| `track.js` | The three circuits: polygon corners filleted into arcs, resampled into one centreline with curvature, checkpoints, grid and a nearest-point query. |
| `physics.js` | The car model: drive, brake, yaw, grip, drift, self-aligning torque, wall and car-to-car collision. |
| `vehicle.js` | The three cars' performance envelopes and the five rivals' personalities. |
| `opponents.js` | The rivals' driver: braking point, lane choice, overtaking, recovery when stuck. |
| `race.js` | The race itself: countdown, checkpoints and laps, running order, drift scoring, results. |
| `camera.js` | The chase camera: look-ahead, eased heading, speed zoom, impact shake. |
| `renderer.js` | The circuit: ground, verge, asphalt, kerbs, barriers, start gantry, trackside furniture. |
| `carview.js` | The cars: three silhouettes, wheels that steer, brake lights, nitro flame, shadows. |
| `effects.js` | Pooled particles and skid marks: tyre smoke, sparks, rubber, speed lines. |
| `hud.js` | The in-race interface: speed gauge, lap and position, running order, minimap, nitro, drift. |
| `menus.js` | The screens around the race: title, garage, circuits, results, pause. |
| `progression.js` | Credits, upgrades, unlocks, medals and championship points. |
| `storage.js` | The save file, defensive against a locked or corrupt store. |
| `controls.js` | Keyboard and touch, normalised into one control object. |
| `audio.js` | Synthesised engine, tyre squeal, impacts and UI tones through the Web Audio API. |
| `main.js` | The loop, the screens, the wiring, and the screenshot staging hooks. |

## Tests

Every tool here prints measurements, not opinions. Run from the repository root.

```sh
node tools/check-tracks.mjs      # the tightest pinch of each circuit, against its road width
node tools/audit.mjs             # segment-level self-intersection and clearance
node tools/par.mjs               # the reference lap each circuit's par is set from
node tools/profile.mjs all all   # a full race per car per circuit: braking share, corner speed, spread
node tools/drift.mjs kestrel     # proves the handbrake produces a scored slide
node tools/laptrace.mjs halcyon  # proves lap times sum to the race time
node tools/pace.mjs halcyon      # each car's own lap times, so a slow rival is a number
node tools/playtest.mjs          # 24 browser checks in real Chromium, with real key events
node tools/shots.mjs             # captures the four screenshots from the running game
```

`tools/playtest.mjs` and `tools/shots.mjs` need Playwright and a Chromium build. The simulation tools
need nothing but Node.

## Screenshots

Four, all captured from the running game in Chromium at 1280×720 scaled 2× — never drawn or edited:

| File | Shows |
|---|---|
| `screenshots/1-cover.jpg` | The cover: the circuit, the player and a rival, the full HUD. |
| `screenshots/2-drift.jpg` | A live drift: the car sideways, tyre smoke, the drift counter scoring. |
| `screenshots/3-pack.jpg` | The pack: several cars close together, running order and minimap live. |
| `screenshots/4-results.jpg` | The results: finishing position, medal, race time, best lap, drift, credits. |

## Licence

MIT. See [LICENSE](LICENSE).

APEX RIFT: VELOCITY CLASH is an original work: its circuits, cars, names, interface, colours and code
were written for this entry. It copies no model, track, logo, name, music or interface from any
commercial racing game, and it ships no third-party asset.
