// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone, GROUND } from '../src/core/zone.js';
import { createTrafficMap, createCiv, createWalker, updateCiv, updateWalker, TRAFFIC } from '../src/core/traffic.js';
import { createEscape, stepEscape, wantedLevel, ESCAPE } from '../src/core/escape.js';
import { createCar } from '../src/core/car.js';

const dt = 1 / 60;
const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));
const m = createTrafficMap(city);
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

describe('lanes', () => {
  it('keeps right on a two-way road', () => {
    // The top ring road is rows 2..7: rows 2-4 go west, 5-7 go east.
    // Take a column where pavement runs under the ring, so it's a plain six-lane road there.
    const x = [...Array(m.cols).keys()].find((x) => x > 8 && city.ground[8 * m.cols + x] === GROUND.sidewalk && city.ground[8 * m.cols + x + 1] === GROUND.sidewalk) ?? -1;
    const at = (/** @type {number} */ y) => m.laneH[y * m.cols + x];
    expect([2, 3, 4, 5, 6, 7].map(at)).toEqual([-1, -1, -1, 1, 1, 1]);
  });
});

describe('civilian cars', () => {
  it('drive for a minute without leaving the road or piling up', () => {
    const e = createEscape(city, { police: false });
    for (let t = 0; t < 60; t += dt) stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt);
    expect(e.civs.length).toBeGreaterThan(TRAFFIC.cars / 2);
    for (const v of e.civs) {
      const i = Math.floor(v.car.y / 32) * city.grid.cols + Math.floor(v.car.x / 32);
      expect(city.ground[i]).toBe(GROUND.road);
    }
    for (let i = 0; i < e.civs.length; i++) {
      for (let j = i + 1; j < e.civs.length; j++) {
        expect(Math.hypot(e.civs[i].car.x - e.civs[j].car.x, e.civs[i].car.y - e.civs[j].car.y)).toBeGreaterThan(16);
      }
    }
  });

  it('brake for a car parked in their lane', () => {
    const x = [...Array(m.cols).keys()].find((x) => x > 8 && m.laneH[5 * m.cols + x] === 1) ?? -1;
    const i = 5 * m.cols + x; // eastbound lane of the top ring
    const v = /** @type {import('../src/core/traffic.js').Civ} */ (createCiv(m, i, 'c', rnd));
    expect(v.dir).toBe(0);
    const parked = createCar(v.car.x + 80, v.car.y);
    for (let t = 0; t < 3; t += dt) updateCiv(v, m, city.grid, [v.car, parked], rnd, dt);
    expect(parked.x - v.car.x).toBeGreaterThan(20);
    expect(v.speed).toBe(0);
  });
});

describe('robot pedestrians', () => {
  const walkTile = m.walk.findIndex((w) => w === 1);

  it('stay on the pavement while they stroll', () => {
    const w = createWalker(m, walkTile, 'w', rnd);
    const far = createCar(-9999, -9999);
    for (let t = 0; t < 30; t += dt) {
      updateWalker(w, m, far, rnd, dt);
      expect(m.walk[Math.floor(w.y / 32) * m.cols + Math.floor(w.x / 32)]).toBe(1);
    }
  });

  it('fly off in an arc when hit, land, and are cleared away', () => {
    const w = createWalker(m, walkTile, 'w', rnd);
    const car = createCar(w.x - 10, w.y);
    car.vx = 200;
    expect(updateWalker(w, m, car, rnd, dt)).toBe('hit');
    let peak = 0;
    /** @type {string | null} */
    let r = null;
    for (let t = 0; t < 10 && r !== 'gone'; t += dt) {
      r = updateWalker(w, m, createCar(-9999, -9999), rnd, dt);
      peak = Math.max(peak, w.z);
    }
    expect(peak).toBeGreaterThan(20);
    expect(r).toBe('gone');
  });

  it('one accident does not earn a star, a rampage does', () => {
    const e = createEscape(city);
    const hit = (/** @type {import('../src/core/escape.js').Escape} */ e) => {
      const w = createWalker(m, walkTile, `w${Math.random()}`, rnd);
      e.walkers.push(w);
      Object.assign(e.car, { x: w.x - 10, y: w.y, vx: 150, vy: 0, angle: 0 });
      return stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt).filter((x) => x.type === 'walkerHit').length;
    };
    expect(hit(e)).toBe(1);
    expect(wantedLevel(e)).toBe(0);
    for (let k = 0; k < 5; k++) hit(e);
    expect(wantedLevel(e)).toBeGreaterThanOrEqual(1);
    expect(ESCAPE.heatPerWalker * 5).toBeGreaterThanOrEqual(20);
  });
});
