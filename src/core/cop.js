// @ts-check
import { createCar, updateCar, speedOf, forwardSpeed } from './car.js';
import { hasLineOfSight } from './grid.js';
import { downhill } from './flow.js';
import { wrapAngle } from './drone.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./car.js').Car} Car */
/** @typedef {import('./flow.js').Field} Field */

/**
 * Robot patrol cars. Same physics as yours, driven by a few lines of AI:
 * follow the distance field around buildings, and once they can see you, aim
 * where you are going to be and ram.
 */
export const COP = Object.freeze({
  hp: 3,
  wreckTime: 5,        // a wreck blocks the street this long before it's towed
  ramRange: 240,       // with line of sight and closer than this, drive straight at you
  lead: 0.5,           // seconds of your motion they aim ahead of you
  stuckTime: 0.9,      // slower than stuckSpeed this long = stuck, back up
  stuckSpeed: 25,
  reverseTime: 0.7,
  ramCooldown: 0.8,    // after a hit it backs off a moment before ramming again
});

/**
 * @typedef {'chase' | 'parked' | 'wrecked'} CopState  parked: across the street at a checkpoint, waiting for you
 * @typedef {{ id: string, car: Car, hp: number, state: CopState, wreckFor: number, stuck: number, reversing: number, cooldown: number }} Cop
 */

/** @returns {Cop} */
export function createCop(/** @type {string} */ id, /** @type {number} */ x, /** @type {number} */ y, angle = 0) {
  return { id, car: createCar(x, y, angle), hp: COP.hp, state: 'chase', wreckFor: 0, stuck: 0, reversing: 0, cooldown: 0 };
}

/**
 * Decides the controls for one step. Pure apart from the stuck timers on the cop.
 * @param {Cop} cop mutated (stuck / reversing timers)
 * @param {Car} target the player
 * @param {Field} field distance field towards the player
 * @param {Grid} grid
 * @param {number} topSpeed px/s, the wanted level makes them faster
 * @param {number} dt
 * @returns {import('./car.js').Controls}
 */
export function copControls(cop, target, field, grid, topSpeed, dt) {
  const c = cop.car;
  const idle = { throttle: 0, steer: 0, handbrake: false };
  if (cop.state === 'wrecked') return idle;
  if (cop.state === 'parked') return { throttle: 0, steer: 0, handbrake: true };

  const dist = Math.hypot(target.x - c.x, target.y - c.y);
  /** @type {import('./grid.js').Vec | null} */
  let goal;
  if (dist < COP.ramRange && hasLineOfSight(grid, c, target)) {
    const t = Math.min(COP.lead, dist / 300);
    goal = { x: target.x + target.vx * t, y: target.y + target.vy * t };
  } else {
    goal = downhill(field, grid, c.x, c.y, 2);
  }
  if (!goal) return idle;
  const turn = wrapAngle(Math.atan2(goal.y - c.y, goal.x - c.x) - c.angle);

  if (cop.reversing > 0) {
    cop.reversing -= dt;
    // In reverse the steering flips, so steer away from the goal to swing the nose towards it.
    return { throttle: -1, steer: -Math.sign(turn) || 1, handbrake: false };
  }
  cop.stuck = speedOf(c) < COP.stuckSpeed ? cop.stuck + dt : 0;
  if (cop.stuck > COP.stuckTime) {
    cop.stuck = 0;
    cop.reversing = COP.reverseTime;
  }

  const speed = forwardSpeed(c);
  if (cop.cooldown > COP.ramCooldown / 2) return { throttle: -0.6, steer: 0, handbrake: false };
  const sharp = Math.abs(turn) > 1.1;
  return {
    throttle: speed > topSpeed ? 0 : sharp && speed > 140 ? -0.3 : 1,
    steer: Math.max(-1, Math.min(1, turn * 2.5)),
    handbrake: sharp && speed > 170,
  };
}

/**
 * @param {Cop} cop mutated
 * @param {import('./car.js').Controls} ctl
 * @param {Grid} grid
 * @param {number} dt
 * @returns {boolean} true when the wreck is gone and the cop can be removed
 */
export function updateCop(cop, ctl, grid, dt) {
  updateCar(cop.car, ctl, grid, dt);
  cop.cooldown = Math.max(0, cop.cooldown - dt);
  if (cop.state !== 'wrecked') return false;
  cop.wreckFor -= dt;
  return cop.wreckFor <= 0;
}

/**
 * @param {Cop} cop mutated
 * @param {number} damage
 * @returns {boolean} true if this hit wrecked it
 */
export function hitCop(cop, damage = 1) {
  if (cop.state === 'wrecked') return false;
  cop.hp -= damage;
  if (cop.hp > 0) return false;
  cop.state = 'wrecked';
  cop.wreckFor = COP.wreckTime;
  return true;
}

