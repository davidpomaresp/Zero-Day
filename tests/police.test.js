// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone } from '../src/core/zone.js';
import { createEscape, stepEscape, wantedLevel } from '../src/core/escape.js';
import { createTrooper, updateTrooper, updateShots, TROOPER } from '../src/core/troopers.js';
import { createHeli, updateHeli, hitHeli, HELI } from '../src/core/heli.js';
import { createCar } from '../src/core/car.js';
import { raiseAlert } from '../src/core/alert.js';
import { gridFrom } from './helpers.js';

const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));
const open = gridFrom(['..........', '..........', '..........']);
const dt = 1 / 60;

describe('troopers on foot', () => {
  it('take aim, then shoot at a car they can see, and the bolt hurts', () => {
    const t = createTrooper('t', 16, 48, 0);
    const car = createCar(200, 48);
    /** @type {import('../src/core/troopers.js').Shot[]} */
    const shots = [];
    let fired = 0;
    let hits = 0;
    for (let s = 0; s < 3; s += dt) {
      if (updateTrooper(t, car, open, false, 3, shots, dt) === 'shot') fired++;
      hits += updateShots(shots, car, open, dt);
    }
    expect(fired).toBeGreaterThanOrEqual(2);
    expect(hits).toBeGreaterThanOrEqual(1);
  });

  it('never shoot through a wall', () => {
    const walled = gridFrom(['....#.....', '....#.....', '....#.....']);
    const t = createTrooper('t', 16, 48, 0);
    const car = createCar(280, 48);
    /** @type {import('../src/core/troopers.js').Shot[]} */
    const shots = [];
    for (let s = 0; s < 3; s += dt) updateTrooper(t, car, walled, false, 3, shots, dt);
    expect(shots.length).toBe(0);
  });

  it('fly when run over', () => {
    const t = createTrooper('t', 100, 48, 0);
    const car = createCar(95, 48);
    car.vx = 200;
    expect(updateTrooper(t, car, open, false, 3, [], dt)).toBe('hit');
    expect(t.state).toBe('flung');
  });

  it('set up roadblocks once you have two stars, not before', () => {
    const e = createEscape(city, { seed: 5, traffic: false });
    e.spawnIn = Infinity;
    const hold = () => Object.assign(e.car, { x: 46 * 32, y: 50 * 32, angle: -Math.PI / 2, vx: 0, vy: -150 });
    for (let s = 0; s < 15; s += dt) {
      hold();
      stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt);
      e.wanted.value = 0;
    }
    expect(e.troopers.length).toBe(0);
    raiseAlert(e.wanted, 45);
    /** @type {string[]} */
    const types = [];
    for (let s = 0; s < 6; s += dt) {
      hold();
      e.hp = 100;
      types.push(...stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt).map((v) => v.type));
    }
    expect(wantedLevel(e)).toBeGreaterThanOrEqual(2);
    expect(types).toContain('roadblock');
    expect(e.troopers.length).toBeGreaterThanOrEqual(TROOPER.squad[2]);
  });
});

describe('helicopter', () => {
  it('turns up at four stars, catches you in its light and goes down after enough hits', () => {
    const h = createHeli();
    const car = createCar(1000, 1000);
    expect(updateHeli(h, car, 3, false, { x: 0, y: 1000 }, dt)).toBe(null);
    expect(updateHeli(h, car, HELI.level, false, { x: 0, y: 1000 }, dt)).toBe('arrived');
    let lit = false;
    for (let s = 0; s < 10 && !lit; s += dt) lit = updateHeli(h, car, 4, false, { x: 0, y: 0 }, dt) === 'lit';
    expect(lit).toBe(true);
    // In a tunnel the light loses you.
    expect(updateHeli(h, car, 4, true, { x: 0, y: 0 }, dt)).toBe('lost');
    for (let i = 1; i < HELI.hp; i++) expect(hitHeli(h)).toBe(false);
    expect(hitHeli(h)).toBe(true);
    let crashed = false;
    for (let s = 0; s < 5 && !crashed; s += dt) crashed = updateHeli(h, car, 4, false, { x: 0, y: 0 }, dt) === 'crashed';
    expect(crashed).toBe(true);
  });
});

describe('helicopter searchlight', () => {
  it('comes and goes instead of staying on you all the time', () => {
    const h = createHeli();
    const car = createCar(1000, 1000);
    updateHeli(h, car, HELI.level, false, { x: 900, y: 1000 }, 1 / 60);
    let on = 0, off = 0;
    for (let s = 0; s < 30; s += 1 / 60) {
      updateHeli(h, car, HELI.level, false, { x: 0, y: 0 }, 1 / 60);
      if (h.beam) on++;
      else off++;
    }
    expect(on).toBeGreaterThan(0);
    expect(off / (on + off)).toBeGreaterThan(0.3);
  });
});
