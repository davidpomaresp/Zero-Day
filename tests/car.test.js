// @ts-check
import { describe, it, expect } from 'vitest';
import { createCar, updateCar, speedOf, forwardSpeed, CAR } from '../src/core/car.js';
import { gridFrom, at } from './helpers.js';

const open = gridFrom(Array.from({ length: 20 }, (_, y) => (y === 0 || y === 19 ? '#'.repeat(40) : '#' + '.'.repeat(38) + '#')));
const dt = 1 / 60;
const gas = { throttle: 1, steer: 0, handbrake: false };
const coast = { throttle: 0, steer: 0, handbrake: false };

/** @param {import('../src/core/car.js').Car} c @param {import('../src/core/car.js').Controls} ctl @param {number} steps */
function drive(c, ctl, steps) {
  let impact = 0;
  for (let i = 0; i < steps; i++) impact = Math.max(impact, updateCar(c, ctl, open, dt));
  return impact;
}

describe('car', () => {
  it('accelerates forward and never passes top speed', () => {
    const c = createCar(at(2, 10).x, at(2, 10).y);
    drive(c, gas, 60);
    expect(forwardSpeed(c)).toBeGreaterThan(150);
    drive(c, gas, 120);
    expect(speedOf(c)).toBeLessThanOrEqual(CAR.maxSpeed + 1e-6);
  });

  it('cannot turn while standing still', () => {
    const c = createCar(at(10, 10).x, at(10, 10).y);
    drive(c, { throttle: 0, steer: 1, handbrake: false }, 60);
    expect(c.angle).toBe(0);
  });

  it('steering is reversed when backing up', () => {
    const fwd = createCar(at(20, 10).x, at(20, 10).y);
    const back = createCar(at(20, 10).x, at(20, 10).y);
    drive(fwd, gas, 30);
    drive(back, { throttle: -1, steer: 0, handbrake: false }, 30);
    drive(fwd, { throttle: 1, steer: 1, handbrake: false }, 10);
    drive(back, { throttle: -1, steer: 1, handbrake: false }, 10);
    expect(Math.sign(fwd.angle)).toBe(1);
    expect(Math.sign(back.angle)).toBe(-1);
  });

  it('slows down on its own when you let go', () => {
    const c = createCar(at(2, 10).x, at(2, 10).y);
    drive(c, gas, 40);
    const v = speedOf(c);
    drive(c, coast, 60);
    expect(speedOf(c)).toBeLessThan(v * 0.5);
  });

  it('handbrake makes the car slide sideways (drift), normal grip does not', () => {
    /** @param {boolean} hb */
    const slide = (hb) => {
      const c = createCar(at(5, 10).x, at(5, 10).y);
      drive(c, gas, 60);
      drive(c, { throttle: 1, steer: 1, handbrake: hb }, 12);
      return c.drifting;
    };
    expect(slide(true)).toBe(true);
    expect(slide(false)).toBe(false);
  });

  it('bounces off a wall, loses speed and reports the impact', () => {
    const c = createCar(at(30, 10).x, at(30, 10).y);
    const impact = drive(c, gas, 120);
    expect(impact).toBeGreaterThan(100);
    expect(c.x).toBeLessThanOrEqual(39 * 32 - CAR.half);
    drive(c, coast, 1);
    expect(speedOf(c)).toBeLessThan(CAR.maxSpeed * 0.5);
  });
});
