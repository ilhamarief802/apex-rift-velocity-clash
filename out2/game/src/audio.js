// Synthesised audio: the engine, tyre squeal, impacts and UI tones, all generated with the Web Audio
// API. No sound files, so the game ships no audio assets and works offline. A browser blocks audio
// until the player interacts, so the context is created lazily on the first key press and every call
// is guarded: a browser with audio disabled must never break the game.

import { AUDIO } from './config.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let engine = null;
  let engineGain = null;
  let engineFilter = null;
  let squeal = null;
  let squealGain = null;
  let ready = false;
  let muted = false;

  function ensure() {
    if (ready || typeof window === 'undefined') return ready;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = AUDIO.masterGain;
      master.connect(ctx.destination);

      // Engine: two detuned sawtooths through a low-pass, which is the classic engine timbre.
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 60;
      const engine2 = ctx.createOscillator();
      engine2.type = 'square';
      engine2.frequency.value = 61.5;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineFilter.Q.value = 3;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(engineFilter);
      engine2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engine.start();
      engine2.start();

      // Tyre squeal: filtered noise, gated by gain.
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      squeal = ctx.createBufferSource();
      squeal.buffer = noiseBuffer;
      squeal.loop = true;
      const squealFilter = ctx.createBiquadFilter();
      squealFilter.type = 'bandpass';
      squealFilter.frequency.value = 1600;
      squealFilter.Q.value = 6;
      squealGain = ctx.createGain();
      squealGain.gain.value = 0;
      squeal.connect(squealFilter);
      squealFilter.connect(squealGain);
      squealGain.connect(master);
      squeal.start();

      ready = true;
      return true;
    } catch {
      ready = false;
      return false;
    }
  }

  /** Called once per frame with the live car state, so the engine note tracks the drivetrain. */
  function update(car, active) {
    if (!ensure() || !ready || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const frac = Math.min(1, Math.abs(car.speed) / Math.max(1, car.topSpeed));
    // Pitch from the driven speed, plus a little for the throttle, exactly as a gearbox would.
    const base = 52 + frac * 200 + (car.throttleVisual || 0) * 28;
    engine.frequency.setTargetAtTime(base, ctx.currentTime, 0.05);
    engineFilter.frequency.setTargetAtTime(500 + frac * 2400, ctx.currentTime, 0.08);
    const target = active ? AUDIO.engineGain * (0.4 + 0.6 * (car.throttleVisual || 0)) : 0;
    engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);

    // Squeal follows the slide, fading in over the last third of the grip.
    const slide = Math.max(0, Math.min(1, ((car.slipping || 0) - 0.2) / 0.6));
    const sqTarget = active && slide > 0.02 ? AUDIO.squealGain * slide : 0;
    squealGain.gain.setTargetAtTime(sqTarget, ctx.currentTime, 0.06);
  }

  /** A short percussive hit for an impact, a beep for the countdown and the line. */
  function hit(strength = 1, freq = 80) {
    if (!ensure() || !ready || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * 2.4, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.5, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(AUDIO.impactGain * strength, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch {
      /* audio is a garnish: never let it interrupt a race */
    }
  }

  /** The countdown and lap beeps: a clean tone with a short envelope. */
  function beep(freq = 660, duration = 0.16, gainValue = AUDIO.beepGain) {
    if (!ensure() || !ready || muted) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(gainValue, ctx.currentTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + duration + 0.02);
    } catch {
      /* as above */
    }
  }

  function setMuted(value) {
    muted = value;
    if (ready && master) master.gain.setTargetAtTime(value ? 0 : AUDIO.masterGain, ctx.currentTime, 0.05);
  }

  function silence() {
    if (!ready) return;
    try {
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      squealGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    } catch {
      /* ignore */
    }
  }

  return { update, hit, beep, setMuted, silence, ensure, get isReady() { return ready; }, get isMuted() { return muted; } };
}
