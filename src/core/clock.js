// @ts-check

/**
 * Fixed-step accumulator: the simulation always advances in equal steps,
 * whatever the monitor refresh rate. Same input, same result.
 * @typedef {{ step: number, maxSteps: number, acc: number }} FixedClock
 */

/** @returns {FixedClock} */
export function createClock(step = 1 / 60, maxSteps = 5) {
  return { step, maxSteps, acc: 0 };
}

/**
 * @param {FixedClock} c
 * @param {number} frameDt real seconds since last frame
 * @param {(dt: number) => void} tick
 * @returns {number} steps run
 */
export function advance(c, frameDt, tick) {
  c.acc += frameDt;
  let n = 0;
  while (c.acc >= c.step && n < c.maxSteps) {
    tick(c.step);
    c.acc -= c.step;
    n++;
  }
  // After a long freeze (tab in background) drop the backlog instead of fast-forwarding.
  if (n === c.maxSteps) c.acc = 0;
  return n;
}
