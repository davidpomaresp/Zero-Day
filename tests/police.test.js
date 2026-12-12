// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone } from '../src/core/zone.js';
import { createEscape, stepEscape, wantedLevel } from '../src/core/escape.js';
import { createTrooper, updateTrooper, updateShots, TROOPER, RIDER } from '../src/core/troopers.js';
import { distanceField } from '../src/core/flow.js';
import { updateCar } from '../src/core/car.js';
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

  it('set up roadblocks once you have three stars, not before', () => {
    const e = createEscape(city, { seed: 5, traffic: false });
    e.spawnIn = Infinity;
    const hold = () => Object.assign(e.car, { x: 46 * 32, y: 50 * 32, angle: -Math.PI / 2, vx: 0, vy: -150 });
    for (let s = 0; s < 15; s += dt) {
      hold();
      stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt);
      e.wanted.value = 0;
    }
    expect(e.troopers.length).toBe(0);
    raiseAlert(e.wanted, 65);
    /** @type {string[]} */
    const types = [];
    for (let s = 0; s < 6; s += dt) {
      hold();
      e.hp = 100;
      types.push(...stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt).map((v) => v.type));
    }
    expect(wantedLevel(e)).toBeGreaterThanOrEqual(3);
    expect(types).toContain('roadblock');
    expect(e.troopers.length).toBeGreaterThanOrEqual(TROOPER.squad[3]);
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
  it('stays steadily on while it hunts and goes dark in a tunnel', () => {
    const h = createHeli();
    const car = createCar(1000, 1000);
    updateHeli(h, car, HELI.level, false, { x: 900, y: 1000 }, 1 / 60);
    let switches = 0, last = h.beam;
    for (let s = 0; s < 30; s += 1 / 60) {
      updateHeli(h, car, HELI.level, false, { x: 0, y: 0 }, 1 / 60);
      if (h.beam !== last) switches++;
      last = h.beam;
    }
    // Never toggles: no blinking, whatever the rate.
    expect(switches).toBeLessThanOrEqual(1);
    expect(h.beam).toBe(true);
    for (let s = 0; s < 1; s += 1 / 60) updateHeli(h, car, HELI.level, true, { x: 0, y: 0 }, 1 / 60);
    expect(h.lit).toBe(false);
  });
});

describe('riders', () => {
  const road = gridFrom(['..............................', '..............................', '..............................']);

  it('a cyber-bike catches up with a car driving away and rides alongside', () => {
    const t = createTrooper('t1', 16, 48, 0, 'bike');
    const car = createCar(400, 48);
    /** @type {import('../src/core/troopers.js').Shot[]} */
    const shots = [];
    let closest = Infinity;
    for (let s = 0; s < 6; s += dt) {
      car.vx = 160;
      updateCar(car, { throttle: 0, steer: 0, handbrake: false }, road, dt);
      car.vx = 160;
      updateTrooper(t, car, road, false, 3, shots, dt, distanceField(road, car));
      if (s > 3) closest = Math.min(closest, Math.hypot(car.x - t.x, car.y - t.y));
    }
    expect(closest).toBeLessThan(90);
  });

  it('scooters only tail you at two stars, and shoot from three', () => {
    for (const [level, shoots] of /** @type {[number, boolean][]} */ ([[2, false], [3, true]])) {
      const t = createTrooper('t2', 16, 48, 0, 'scooter');
      const car = createCar(120, 48);
      /** @type {import('../src/core/troopers.js').Shot[]} */
      const shots = [];
      let fired = 0;
      for (let s = 0; s < 4; s += dt) if (updateTrooper(t, car, road, false, level, shots, dt, distanceField(road, car)) === 'shot') fired++;
      expect(fired > 0).toBe(shoots);
    }
  });

  it('come in on the streets once you are wanted', () => {
    const e = createEscape(city, { seed: 5 });
    raiseAlert(e.wanted, 45);
    let riders = 0;
    for (let s = 0; s < 20; s += dt) {
      stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, dt);
      riders = Math.max(riders, e.troopers.filter((t) => t.ride !== 'foot').length);
    }
    expect(riders).toBeGreaterThan(0);
    expect(riders).toBeLessThanOrEqual(RIDER.max[5]);
  });
});
