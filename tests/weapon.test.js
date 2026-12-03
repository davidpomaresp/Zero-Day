// @ts-check
import { describe, it, expect } from 'vitest';
import { createWeapon, updateTrigger, updateBolts, WEAPON } from '../src/core/weapon.js';
import { createCar } from '../src/core/car.js';
import { gridFrom, at } from './helpers.js';

const street = gridFrom(['##########', '#........#', '##########']);
const dt = 1 / 60;

describe('weapon', () => {
  it('fires from the nose, limited by the cooldown', () => {
    const w = createWeapon();
    const car = createCar(at(1, 1).x, at(1, 1).y);
    let shots = 0;
    for (let i = 0; i < 60; i++) if (updateTrigger(w, car, true, dt)) shots++;
    expect(shots).toBe(Math.ceil(1 / WEAPON.cooldown));
    expect(w.bolts[0].x).toBeGreaterThan(car.x);
  });

  it('buildings stop bolts', () => {
    const w = createWeapon();
    updateTrigger(w, createCar(at(7, 1).x, at(7, 1).y), true, dt);
    for (let i = 0; i < 10; i++) updateBolts(w, street, [], () => true, dt);
    expect(w.bolts).toHaveLength(0);
  });

  it('a bolt hits the first valid target and disappears', () => {
    const w = createWeapon();
    updateTrigger(w, createCar(at(1, 1).x, at(1, 1).y), true, dt);
    const ghost = { ...at(3, 1), solid: false };
    const target = { ...at(4, 1), solid: true };
    /** @type {any[]} */
    let hits = [];
    for (let i = 0; i < 20 && !hits.length; i++) hits = updateBolts(w, street, [ghost, target], (t) => t.solid, dt);
    expect(hits).toEqual([target]);
    expect(w.bolts).toHaveLength(0);
  });
});
