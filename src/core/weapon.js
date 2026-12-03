// @ts-check
import { isSolidAt } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./car.js').Car} Car */

/**
 * Energy shots fired from the car's nose. They fly over the street but buildings stop them.
 * Drones are not killed: three hits knock one out for a while (see drone.js).
 */
export const WEAPON = Object.freeze({
  cooldown: 0.22,
  speed: 620,     // added to the car's own forward speed
  life: 0.5,      // ~300 px of range
  muzzle: 16,
  hitRadius: 15,
});

/**
 * @typedef {{ x: number, y: number, vx: number, vy: number, life: number }} Bolt
 * @typedef {{ cooldown: number, bolts: Bolt[] }} Weapon
 */

/** @returns {Weapon} */
export function createWeapon() {
  return { cooldown: 0, bolts: [] };
}

/**
 * @param {Weapon} w mutated
 * @param {Car} car
 * @param {boolean} trigger fire held down
 * @param {number} dt
 * @returns {boolean} true if a bolt was fired this step
 */
export function updateTrigger(w, car, trigger, dt) {
  w.cooldown = Math.max(0, w.cooldown - dt);
  if (!trigger || w.cooldown > 0) return false;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const forward = Math.max(0, car.vx * fx + car.vy * fy);
  const speed = WEAPON.speed + forward;
  w.bolts.push({ x: car.x + fx * WEAPON.muzzle, y: car.y + fy * WEAPON.muzzle, vx: fx * speed, vy: fy * speed, life: WEAPON.life });
  w.cooldown = WEAPON.cooldown;
  return true;
}

/**
 * Moves bolts and reports which targets got hit. A bolt hits at most one target.
 * @template {{ x: number, y: number }} T
 * @param {Weapon} w mutated
 * @param {Grid} grid
 * @param {T[]} targets
 * @param {(t: T) => boolean} canBeHit
 * @param {number} dt
 * @returns {T[]} one entry per hit (the same target can appear twice)
 */
export function updateBolts(w, grid, targets, canBeHit, dt) {
  /** @type {T[]} */
  const hits = [];
  w.bolts = w.bolts.filter((b) => {
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.life <= 0 || isSolidAt(grid, b.x, b.y)) return false;
    const t = targets.find((t) => canBeHit(t) && Math.hypot(t.x - b.x, t.y - b.y) <= WEAPON.hitRadius);
    if (!t) return true;
    hits.push(t);
    return false;
  });
  return hits;
}
