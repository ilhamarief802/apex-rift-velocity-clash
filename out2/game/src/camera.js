// The camera: follows the player's car with a little look-ahead, eases its heading so a slide reads as
// a slide rather than a snap, pulls back as speed rises, and shakes on an impact.

import { CAMERA, VIEW } from './config.js';

export function createCamera() {
  return { x: 0, y: 0, heading: 0, zoom: 1, shake: 0, targetZoom: 1 };
}

/** Snap the camera onto its target with no easing, for the first frame of a race. */
export function snapCamera(camera, car, track) {
  const nearest = track.nearest(car.x, car.y);
  camera.x = car.x + car.vx * CAMERA.lookAheadSec;
  camera.y = car.y + car.vy * CAMERA.lookAheadSec;
  camera.heading = nearest.heading;
  camera.zoom = CAMERA.zoomSlow;
  camera.shake = 0;
}

/**
 * Ease the camera toward the car. `dt` is the real frame time (never the fixed step), so the camera
 * feels the same at 30 and 144 frames a second.
 */
export function updateCamera(camera, car, track, dt) {
  const nearest = track.nearest(car.x, car.y);
  const speedFrac = Math.min(1, car.speed / Math.max(1, car.topSpeed));

  const targetX = car.x + car.vx * CAMERA.lookAheadSec;
  const targetY = car.y + car.vy * CAMERA.lookAheadSec;
  const posBlend = Math.min(1, dt * CAMERA.posLerp);
  camera.x += (targetX - camera.x) * posBlend;
  camera.y += (targetY - camera.y) * posBlend;

  // Heading follows the road, not the nose: on a drift the car slides while the camera holds the
  // corner, which is what makes the slide visible.
  let delta = nearest.heading - camera.heading;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  camera.heading += delta * Math.min(1, dt * CAMERA.headingLerp);

  camera.targetZoom = CAMERA.zoomSlow + (CAMERA.zoomFast - CAMERA.zoomSlow) * speedFrac;
  camera.zoom += (camera.targetZoom - camera.zoom) * Math.min(1, dt * 3.2);

  // Keep the camera on the circuit: a wide circuit should not let the background drift away. The
  // margin is a fraction of the visible half-frame, not of the road width, so the clamp cannot fight
  // the follow at close zoom.
  const halfW = VIEW.width / camera.zoom * 0.5;
  const halfH = VIEW.height / camera.zoom * 0.5;
  const b = track.bounds;
  camera.x = Math.max(b.minX - halfW * 0.5, Math.min(b.maxX + halfW * 0.5, camera.x));
  camera.y = Math.max(b.minY - halfH * 0.5, Math.min(b.maxY + halfH * 0.5, camera.y));

  camera.shake = Math.max(0, camera.shake - dt * CAMERA.shakeDecay);
}

/** The world-to-screen transform for this frame, including the impact shake. */
export function cameraTransform(camera, time) {
  const shakeX = camera.shake > 0 ? Math.sin(time * 61) * camera.shake * 9 : 0;
  const shakeY = camera.shake > 0 ? Math.cos(time * 47) * camera.shake * 9 : 0;
  return {
    x: camera.x + shakeX,
    y: camera.y + shakeY,
    heading: camera.heading,
    zoom: camera.zoom,
  };
}
