// Keyboard and touch input, normalised into one control object. Keyboard is the primary device:
// arrows or WASD to drive, Space for the handbrake, Shift for nitro, R to restart, Escape for the
// menu. A touch overlay feeds the same object, so the simulation never knows which was used.

const KEY_MAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'handbrake',
  ShiftLeft: 'nitro',
  ShiftRight: 'nitro',
  KeyR: 'restart',
  Escape: 'menu',
  KeyP: 'pause',
  Enter: 'confirm',
  KeyC: 'camera',
};

export function createInput(target = window) {
  const held = new Set();
  const pressed = new Set();
  const touch = { left: false, right: false, up: false, down: false, handbrake: false, nitro: false };

  function down(event) {
    const action = KEY_MAP[event.code];
    if (!action) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (!held.has(action)) pressed.add(action);
    held.add(action);
  }

  function up(event) {
    const action = KEY_MAP[event.code];
    if (!action) return;
    held.delete(action);
  }

  function blur() {
    held.clear();
    for (const key of Object.keys(touch)) touch[key] = false;
  }

  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', blur);

  return {
    touch,
    /** The driving controls for this step. Left is negative steer, matching the physics. */
    read() {
      const left = held.has('left') || touch.left;
      const right = held.has('right') || touch.right;
      const up = held.has('up') || touch.up;
      const down = held.has('down') || touch.down;
      return {
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        throttle: up ? 1 : 0,
        brake: down ? 1 : 0,
        handbrake: held.has('handbrake') || touch.handbrake,
        nitro: held.has('nitro') || touch.nitro,
      };
    },
    /** True once per physical press, then consumed. */
    consume(action) {
      if (!pressed.has(action)) return false;
      pressed.delete(action);
      return true;
    },
    /** Called at the end of every frame so a press is read exactly once. */
    endFrame() {
      pressed.clear();
    },
    clear() {
      held.clear();
      pressed.clear();
    },
    dispose() {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', blur);
    },
  };
}
