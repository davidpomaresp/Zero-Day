// @ts-check
import { describe, it, expect } from 'vitest';
import { createCop, copControls, updateCop, hitCop, COP } from '../src/core/cop.js';
import { createCar } from '../src/core/car.js';
import { distanceField } from '../src/core/flow.js';
import { gridFrom, at } from './helpers.js';

const dt = 1 / 60;

// A U-shaped road: the cop starts at one end and the target sits at the other,
// right behind a wall, so driving straight at it never works.
const grid = gridFrom([
  '############',
  '#..........#',
  '#..........#',
  '#########..#',
  '#..........#',
  '#..........#',
  '############',
]);

/** @param {import('../src/core/cop.js').Cop} cop @param {import('../src/core/car.js').Car} target @param {number} seconds */
function chase(cop, target, seconds) {
  const field = distanceField(grid, target);
  let closest = Infinity;
  for (let t = 0; t < seconds; t += dt) {
    updateCop(cop, copControls(cop, target, field, grid, 250, dt), grid, dt);
    closest = Math.min(closest, Math.hypot(cop.car.x - target.x, cop.car.y - target.y));
  }
  return closest;
}

describe('patrol car AI', () => {
  it('drives around the block to reach you', () => {
    const start = at(1, 1);
    const goal = at(1, 4);
    const cop = createCop('c', start.x, start.y, 0);
    expect(chase(cop, createCar(goal.x, goal.y), 8)).toBeLessThan(30);
  });

  it('backs out when it starts nose against a wall', () => {
    const start = at(1, 4);
    const goal = at(10, 1);
    const cop = createCop('c', start.x, start.y, Math.PI); // facing the west wall
    expect(chase(cop, createCar(goal.x, goal.y), 10)).toBeLessThan(30);
  });

  it('three hits wreck it, and a wreck is towed away after a while', () => {
    const cop = createCop('c', 100, 50);
    expect(hitCop(cop)).toBe(false);
    expect(hitCop(cop)).toBe(false);
    expect(hitCop(cop)).toBe(true);
    expect(cop.state).toBe('wrecked');
    expect(hitCop(cop)).toBe(false);
    const idle = { throttle: 0, steer: 0, handbrake: false };
    let gone = false;
    for (let t = 0; t <= COP.wreckTime + dt && !gone; t += dt) gone = updateCop(cop, idle, grid, dt);
    expect(gone).toBe(true);
  });
});
