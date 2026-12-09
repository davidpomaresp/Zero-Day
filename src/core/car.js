// @ts-check
import { moveBox } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */

/**
 * Arcade car model. Not a real tyre simulation: just enough to feel like a car.
 * Velocity is split into a forward part (engine, brakes, drag) and a sideways part
 * (grip). Low grip = drift. Handbrake lowers grip on purpose.
 */
export const CAR = Object.freeze({
  half: 10,            // collision box half size (the drawn car is longer)
  accel: 420,
  brake: 700,
  reverseMax: 110,
  maxSpeed: 300,
  drag: 0.9,           // per second, proportional to speed
  turnRate: 3.4,       // rad/s at full steering
  turnRefSpeed: 120,   // below this speed steering weakens, so a parked car can't spin
  grip: 20,            // how fast sideways velocity dies
  driftGrip: 1.6,      // grip while handbraking
  bounce: 0.35,        // share of speed kept when hitting a wall
  nitroAccel: 560,     // extra push while the nitro burns
  nitroMax: 420,       // top speed while it burns; after, the car eases back down to maxSpeed
});

/**
 * @typedef {{ throttle: number, steer: number, handbrake: boolean, fire?: boolean, boost?: boolean }} Controls  throttle and steer in [-1, 1]; boost: the nitro is burning
 * @typedef {{ x: number, y: number, half: number, angle: number, vx: number, vy: number, drifting: boolean }} Car
 */

/** @returns {Car} */
export function createCar(/** @type {number} */ x, /** @type {number} */ y, angle = 0) {
  return { x, y, half: CAR.half, angle, vx: 0, vy: 0, drifting: false };
}

export function speedOf(/** @type {Car} */ c) {
  return Math.hypot(c.vx, c.vy);
}

/** Signed speed along the car's nose. Negative when reversing. */
export function forwardSpeed(/** @type {Car} */ c) {
  return c.vx * Math.cos(c.angle) + c.vy * Math.sin(c.angle);
}

/**
 * @param {Car} c mutated
 * @param {Controls} ctl
 * @param {Grid} grid
 * @param {number} dt
 * @returns {number} impact speed against walls this step (0 = no crash), for shake/damage
 */
export function updateCar(c, ctl, grid, dt) {
  // Turn first. Steering scales with speed and flips in reverse, like a real car.
  const steerFactor = Math.max(-1, Math.min(1, forwardSpeed(c) / CAR.turnRefSpeed));
  c.angle += ctl.steer * CAR.turnRate * steerFactor * dt;

  // Then split the (unchanged) velocity along the new nose: turning creates a sideways part.
  const fx = Math.cos(c.angle);
  const fy = Math.sin(c.angle);
  let vf = c.vx * fx + c.vy * fy;
  let vs = c.vx * -fy + c.vy * fx;

  const before = vf;
  // Engine and brakes along the nose.
  if (ctl.throttle > 0) {
    vf += (vf < 0 ? CAR.brake : CAR.accel) * ctl.throttle * dt;
  } else if (ctl.throttle < 0) {
    vf += (vf > 0 ? CAR.brake : CAR.accel * 0.6) * ctl.throttle * dt;
  }
  if (ctl.boost) vf += CAR.nitroAccel * dt;
  vf -= vf * CAR.drag * dt;
  // Past the normal top speed (nitro just ran out) the car slows back down over a second or so instead of snapping.
  const top = ctl.boost ? CAR.nitroMax : Math.max(CAR.maxSpeed, before - (before - CAR.maxSpeed) * 2.5 * dt);
  vf = Math.max(-CAR.reverseMax, Math.min(top, vf));

  // Grip kills sideways sliding; the handbrake lets it slide (and scrubs some speed).
  const grip = ctl.handbrake ? CAR.driftGrip : CAR.grip;
  vs *= Math.exp(-grip * dt);
  if (ctl.handbrake) vf -= vf * 1.2 * dt;
  c.drifting = Math.abs(vs) > 60;

  c.vx = fx * vf - fy * vs;
  c.vy = fy * vf + fx * vs;

  const hit = moveBox(grid, c, c.vx * dt, c.vy * dt);
  let impact = 0;
  if (hit.hitX) {
    impact = Math.max(impact, Math.abs(c.vx));
    c.vx = -c.vx * CAR.bounce;
  }
  if (hit.hitY) {
    impact = Math.max(impact, Math.abs(c.vy));
    c.vy = -c.vy * CAR.bounce;
  }
  return impact;
}
