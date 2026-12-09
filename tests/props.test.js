// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone, GROUND } from '../src/core/zone.js';
import { createProps, smashProps, updateProps, PROPS } from '../src/core/props.js';
import { createCar } from '../src/core/car.js';

const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));

describe('street furniture', () => {
  const props = createProps(city);

  it('stands on pavement or grass, never in the road', () => {
    expect(props.list.length).toBeGreaterThan(300);
    for (const p of props.list) {
      const k = city.ground[Math.floor(p.y / 32) * city.grid.cols + Math.floor(p.x / 32)];
      expect([GROUND.sidewalk, GROUND.plaza, GROUND.yard, GROUND.grass]).toContain(k);
    }
  });

  it('a car going through a fence knocks it flying and only slows down a bit', () => {
    const props = createProps(city);
    const fence = /** @type {import('../src/core/props.js').Prop} */ (props.list.find((p) => p.kind === 'fence'));
    const car = createCar(fence.x - 5, fence.y);
    car.vx = 200;
    const hit = smashProps(props, car);
    expect(hit).toContain(fence);
    expect(car.vx).toBeLessThan(200);
    expect(car.vx).toBeGreaterThan(200 * (1 - 3 * PROPS.fence.drag));
    let peak = 0;
    for (let t = 0; t < 20; t += 1 / 60) {
      updateProps(props, 1 / 60);
      peak = Math.max(peak, fence.z);
    }
    expect(peak).toBeGreaterThan(10);
    expect(fence.state).toBe('gone');
    expect(props.moving.size).toBe(0);
  });

  it('a car parked against a lamp does not knock it down', () => {
    const props = createProps(city);
    const lamp = /** @type {import('../src/core/props.js').Prop} */ (props.list.find((p) => p.kind === 'lamp'));
    const car = createCar(lamp.x, lamp.y);
    car.vx = 10;
    expect(smashProps(props, car)).toEqual([]);
  });
});
