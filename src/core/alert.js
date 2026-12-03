// @ts-check

/**
 * AXIOM's alert: one global number for how loud you've been.
 * Noise raises it, quiet time lowers it, and every level makes the police tougher.
 * In H4 crossing a threshold will also trigger the attack on the garage.
 */
export const ALERT = Object.freeze({
  max: 100,
  perLevel: 20,       // 0-19 = level 0 ... 100 = level 5
  alarm: 15,          // a drone raised the alarm
  downed: 20,         // you shot a drone down
  decay: 1.5,         // per second, only while nobody chases you...
  calmDelay: 4,       // ...and after this many quiet seconds
  boostPerLevel: 0.08 // +8 % drone range, chase speed and suspicion per level
});

/** @typedef {{ value: number, quietFor: number }} Alert */

/** @returns {Alert} */
export function createAlert(value = 0) {
  return { value, quietFor: 0 };
}

export function alertLevel(/** @type {Alert} */ a) {
  return Math.min(5, Math.floor(a.value / ALERT.perLevel));
}

/** How much tougher drones are at the current level (1 = normal). */
export function droneBoost(/** @type {Alert} */ a) {
  return 1 + alertLevel(a) * ALERT.boostPerLevel;
}

/**
 * @param {Alert} a mutated
 * @param {number} amount
 * @returns {boolean} true if the level went up
 */
export function raiseAlert(a, amount) {
  const before = alertLevel(a);
  a.value = Math.min(ALERT.max, a.value + amount);
  a.quietFor = 0;
  return alertLevel(a) > before;
}

/**
 * @param {Alert} a mutated
 * @param {boolean} chased someone is chasing you right now
 * @param {number} dt
 */
export function coolAlert(a, chased, dt) {
  if (chased) {
    a.quietFor = 0;
    return;
  }
  a.quietFor += dt;
  if (a.quietFor >= ALERT.calmDelay) a.value = Math.max(0, a.value - ALERT.decay * dt);
}
