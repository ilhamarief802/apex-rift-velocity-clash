// Every tuning number and colour in APEX RIFT: VELOCITY CLASH, in one place, so handling, feel and
// look are all edited here rather than scattered through the simulation.

/** Logical render surface. The renderer scales to the window; no rule below depends on screen size. */
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Speed is simulated in world units a second; the HUD reads km/h through this scale. */
export const SPEED_SCALE = 0.46;

export const PALETTE = {
  void: '#070a14',
  field: '#0b1020',
  asphalt: '#232a3a',
  asphaltWorn: '#2b3346',
  kerbLight: '#f2f6ff',
  kerbAccent: '#22e0ff',
  barrier: '#151d2e',
  cyan: '#22e0ff',
  orange: '#ff7a1a',
  white: '#f2f6ff',
  muted: '#7b87a3',
  ink: '#04060c',
  gold: '#ffd24a',
  silver: '#cfe0f5',
  bronze: '#e08a3c',
  danger: '#ff3b52',
  grass: '#12303a',
  crowd: '#1a2438',
};

/** Neon glow strengths, kept together so the whole game can be dimmed or brightened at once. */
export const GLOW = { barrier: 14, car: 18, hud: 12, particle: 8 };

export const RACE = {
  laps: 3,
  countdownStep: 0.75,
  countdownFrom: 3,
  minRacers: 4,
  medalGold: 0.92,
  medalSilver: 1.0,
  medalBronze: 1.1,
  finishHoldSec: 1.2,
};

/** Camera behaviour: how far ahead of the car it looks, and its zoom at rest and at top speed. */
export const CAMERA = {
  lookAheadSec: 0.32,
  // Zoom is in screen-pixels per world unit. The road is 134-150 units wide, so 2.15 puts it across
  // roughly a third of a 1280-wide frame: close enough that a car reads as a car, wide enough that
  // the corner ahead is visible. Pulling back at speed is what makes velocity legible.
  zoomFast: 1.92,
  zoomSlow: 2.42,
  minVisibleWidth: 900,
  headingLerp: 2.4,
  posLerp: 7.5,
  shakeDecay: 6,
};

export const HUD = {
  margin: 26,
  gaugeRadius: 86,
  gaugeThickness: 15,
  minimapSize: 236,
  messageSec: 1.6,
};

/** Nitro tank: seconds of full drain, and the charge a checkpoint or a clean drift returns. */
export const NITRO = {
  drainPerSec: 0.34,
  refillPerSec: 0.05,
  checkpointGain: 0.16,
  driftGainPerPoint: 0.0009,
  minToFire: 0.08,
};

/** Drift scoring: points a second at full slide, scaled by speed, and the clean-drift multiplier. */
export const DRIFT = {
  minAngle: 0.18,
  fullAngle: 0.7,
  pointsPerSec: 260,
  cleanBonus: 1.5,
  chainWindowSec: 0.9,
  spinAngle: 1.22,
};

export const PHYSICS = {
  airDrag: 0.0000062,
  rollingResist: 0.42,
  offRoadGripScale: 0.42,
  offRoadDragScale: 3.1,
  offRoadSpeedCap: 0.55,
  wallRestitution: 0.22,
  wallScrapeSpeedLoss: 0.55,
  carRestitution: 0.35,
  carSeparation: 0.62,
  skidMarkLifeSec: 8,
  maxSkidMarks: 620,
  particleBudget: 460,
};

export const AUDIO = {
  masterGain: 0.5,
  engineGain: 0.16,
  squealGain: 0.1,
  impactGain: 0.3,
  beepGain: 0.22,
};

/** Storage keys, namespaced so the game never collides with anything else on the origin. */
export const STORAGE_KEYS = {
  profile: 'apexrift.profile.v1',
  bestTimes: 'apexrift.besttimes.v1',
  settings: 'apexrift.settings.v1',
  // Per-circuit lap ghosts: ghost.js appends the circuit id, e.g. 'apexrift.ghost.v1.halcyon'.
  ghost: 'apexrift.ghost.v1',
};

/** Championship: three rounds, points by finishing position, and the car unlocked by each medal. */
export const CHAMPIONSHIP = {
  rounds: 3,
  pointsByPosition: [25, 18, 15, 12, 10, 8],
  goldUnlock: 'phantom',
};

export const MEDALS = {
  gold: { label: 'GOLD', color: PALETTE.gold },
  silver: { label: 'SILVER', color: PALETTE.silver },
  bronze: { label: 'BRONZE', color: PALETTE.bronze },
  none: { label: 'FINISHED', color: PALETTE.muted },
};
