// Diagnoses a rival's lap: where it loses time, whether it takes gates in order, and why it stops.
import { TRACKS, buildTrack } from '../game/src/track.js';
import { createRace, stepRace } from '../game/src/race.js';
import { makeRandom } from '../game/src/random.js';

const track = buildTrack(TRACKS.find((t) => t.id === (process.argv[2] || 'halcyon')));
const race = createRace({ track, carId: 'kestrel', upgrades: {}, seedRandom: makeRandom(7) });
const dt = 1 / 60;
let steps = 0;
const watched = race.cars[1];
const log = [];

while (race.state !== 'finished' && steps < 60 * 400) {
  stepRace(race, { throttle: 0.5, brake: 0, steer: 0, handbrake: false, nitro: false }, dt);
  steps += 1;
  if (steps % 60 === 0) {
    const near = track.nearest(watched.x, watched.y);
    log.push(
      `t=${(steps / 60).toFixed(0).padStart(3)} ${watched.name.padEnd(8)} lap ${watched.lap} cp ${watched.checkpoint} ` +
      `spd ${watched.speed.toFixed(0).padStart(3)} prog ${watched.progress.toFixed(2)} idx ${near.index} ` +
      `lat ${near.lateral.toFixed(0).padStart(5)} road ${near.onRoad ? 'y' : 'n'} rec ${watched.recoverFor.toFixed(1)} stuck ${watched.stuckFor.toFixed(1)}`,
    );
  }
}

console.log(log.slice(0, 12).join('\n'));
console.log('...');
console.log(log.slice(-16).join('\n'));
console.log('final', race.state, 'cars done:', race.cars.map((c) => `${c.name}:${c.finished ? 'FIN' : 'DNF'}/lap${c.lap}`).join(' '));
