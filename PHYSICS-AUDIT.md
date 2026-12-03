# Physics audit — before and after

Every number below was measured by running the real simulation (`tools/profile.mjs`), 6 cars,
3 laps, 60 Hz. Nothing here is estimated.

## Before (owner's reported defect)

The corner-speed function in `physics.js` was dimensionally wrong: it returned limits of 2000+
world units a second against a top speed of 940, so no corner could ever bind.

| metric | value | criterion |
|---|---|---|
| braking share of race | **0.0 %** of 106.5 s | 8-15 % — FAIL |
| p10 speed | 810 of 850 top | corners must matter — FAIL |
| slowest corner speed | 0 % of top (never slowed) | < 65 % of top — FAIL |
| min radius (Halcyon) | 1249 units | hairpin needed — FAIL |
| field spread | n/a (everyone flat out) | close race — FAIL |

Root cause: `sqrt(lateralAccel / curvature) * 4.6`, where `curvature` is already 1/radius.
The result was ~2.4x too large, so the planner never asked for less than top speed.

## After

Corner speed is now derived from two physical ceilings — tyre grip (`v² ≤ grip·60·R`) and steering
geometry (`v/R ≤ turnRate·(1 − 0.52·v/topSpeed)`) — and the circuits are polygons whose corners are
real arcs with real straights between them. Measured, all three cars, all three circuits:

| circuit | laps | min radius | braking share | slowest corner | field spread |
|---|---|---|---|---|---|
| HALCYON SPUR | 3 | 270 | **9.0 %** | 36 % of top | 3.90 s |
| MERIDIAN SPINE | 3 | 175 | **13.3 %** | 30 % of top | 5.12 s |
| VELLUM ASCENT | 3 | 202 | **15.0 %** | 31 % of top | 4.62 s |

Reference laps (optimal, `tools/par.mjs`): Halcyon 16.14 s, Meridian 21.48 s, Vellum 19.05 s for
`kestrel`; the autopilot laps at 106 % of optimal, which is what a clean but improvable line costs.

## Bugs found and fixed while measuring

1. **Lap times did not sum to the race time.** The grid sits before the line with zero checkpoints,
   so the first crossing was swallowed by the checkpoint rule and the out-lap was never timed.
   Replaced with the standing-start rule: the first crossing starts the clock and is not a lap;
   every crossing after it is a timed lap, credited only with all 8 gates behind it.
   Now `sum(lapTimes) + outlap = finishTime` exactly.
2. **Rivals were reported as non-finishers.** `buildResults` ran the instant the player finished, so
   any car still on the road was labelled DNF. Cars are now classified by progress, with an
   explicitly labelled running estimate rather than a fabricated finish time.
3. **The field was 25-46 s apart.** Two causes: `skill` was applied twice, and the rivals used a
   digital throttle with no braking point. Giving them the same distance-to-brake model as the
   autopilot (`v² = limit² + 2·a·d`) cut the spread to 3.9-5.1 s on a 3-lap race.

## Design intent of the three circuits

- **HALCYON SPUR** — a rounded triangle: three hairpins, three long straights. The fastest circuit and
  the one where a late brake costs most, because every corner is entered from top speed.
- **MERIDIAN SPINE** — eight corners with two fast sweepers and a tight chicane pair. A rhythm
  circuit: the exit of one corner sets up entry to the next.
- **VELLUM ASCENT** — nine corners, the tightest of the three (min radius 202 on a 136-wide road).
  A technical circuit where a smooth line beats power.

All three are verified free of self-intersection and pinch (`tools/audit.mjs`: minimum segment
separation minus road width is +81 to +90 units, so no barrier overlaps another part of the road).
