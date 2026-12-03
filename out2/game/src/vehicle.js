// The three machines. They are told apart by silhouette first — a long wedge, a blocky rally
// coupe, a low phantom — then by how they behave: the wedge is fast and lazy, the coupe turns in
// hard, the phantom trades top speed for grip and a bigger nitro tank.

export const CAR_MODELS = [
  {
    id: 'kestrel',
    name: 'KESTREL VR-4',
    role: 'Balanced',
    blurb: 'Even grip and pull. The car the others are measured against.',
    silhouette: 'wedge',
    accent: '#22e0ff',
    accentDim: '#0d6d80',
    body: '#e8f4ff',
    topSpeed: 940,
    accel: 660,
    brake: 1180,
    grip: 7.4,
    driftGrip: 1.5,
    turnRate: 3.0,
    mass: 1.0,
    length: 58,
    width: 30,
    nitroPower: 1.34,
    unlock: null,
  },
  {
    id: 'bulwark',
    name: 'BULWARK GT',
    role: 'Top speed',
    blurb: 'Heaviest top end, slowest to rotate. Wins the long straight, loses the hairpin.',
    silhouette: 'coupe',
    accent: '#ff7a1a',
    accentDim: '#8a3d0a',
    body: '#ffd9b8',
    topSpeed: 1030,
    accel: 600,
    brake: 1080,
    grip: 6.5,
    driftGrip: 1.25,
    turnRate: 2.62,
    mass: 1.18,
    length: 64,
    width: 33,
    nitroPower: 1.4,
    unlock: null,
  },
  {
    id: 'phantom',
    name: 'PHANTOM IX',
    role: 'Handling',
    blurb: 'Turns in earliest, drifts cleanest, gives away top speed. Rewards a brave brake.',
    silhouette: 'phantom',
    accent: '#b06bff',
    accentDim: '#4c2a7a',
    body: '#e6dcff',
    topSpeed: 900,
    accel: 690,
    brake: 1260,
    grip: 8.9,
    driftGrip: 1.85,
    turnRate: 3.34,
    mass: 0.9,
    length: 55,
    width: 29,
    nitroPower: 1.3,
    unlock: 'gold-halcyon',
  },
];

/** The rivals, each with a personality the AI turns into a driving style. */
export const RIVALS = [
  { id: 'nyx', name: 'NYX', car: 'bulwark', color: '#ff7a1a', aggression: 0.92, brakePoint: 0.96, skill: 0.97, laneBias: 0.3 },
  { id: 'sable', name: 'SABLE', car: 'kestrel', color: '#22e0ff', aggression: 0.74, brakePoint: 0.9, skill: 0.94, laneBias: -0.34 },
  { id: 'vantage', name: 'VANTAGE', car: 'phantom', color: '#b06bff', aggression: 0.62, brakePoint: 1.03, skill: 0.99, laneBias: 0.08 },
  { id: 'rune', name: 'RUNE', car: 'kestrel', color: '#ffd24a', aggression: 0.8, brakePoint: 0.87, skill: 0.91, laneBias: -0.12 },
  { id: 'cinder', name: 'CINDER', car: 'bulwark', color: '#ff3b52', aggression: 0.86, brakePoint: 0.82, skill: 0.89, laneBias: 0.42 },
];

export function findModel(id) {
  return CAR_MODELS.find((model) => model.id === id) || CAR_MODELS[0];
}
