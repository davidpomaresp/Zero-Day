// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone, isCovered } from '../src/core/zone.js';
import { createEscape, stepEscape, collideCars, wantedLevel, activeCops, ESCAPE } from '../src/core/escape.js';
import { createCop } from '../src/core/cop.js';
import { createCar } from '../src/core/car.js';
import { gridFrom } from './helpers.js';

const dt = 1 / 60;
const idle = { throttle: 0, steer: 0, handbrake: false };
const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));

/** @param {import('../src/core/escape.js').Escape} e @param {import('../src/core/car.js').Controls} ctl @param {number} seconds */
function run(e, ctl, seconds) {
  /** @type {string[]} */
  const seen = [];
  for (let t = 0; t < seconds; t += dt) stepEscape(e, ctl, dt).forEach((ev) => seen.push(ev.type));
  return seen;
}

describe('endless escape', () => {
  it('police arrive from a distance, never on top of you', () => {
    const e = createEscape(city);
    const events = run(e, idle, 3);
    expect(events).toContain('spawned');
    const cop = e.cops[0].car;
    expect(Math.hypot(cop.x - e.car.x, cop.y - e.car.y)).toBeGreaterThan(ESCAPE.spawnMin * 32 * 0.5);
  });

  it('a car that just sits there is caught within two minutes', () => {
    const e = createEscape(city);
    run(e, idle, 120);
    expect(e.phase).not.toBe('running');
    expect(e.cops.length).toBeGreaterThan(0);
  });

  it('every cop that spawns can reach you through the streets', () => {
    // Park the player and let the AI drive: each cop must get to you, not get stuck on a corner.
    const e = createEscape(city);
    e.hp = Infinity;
    /** @type {Map<string, { born: number, closest: number }>} */
    const seen = new Map();
    const home = { ...e.car };
    for (let t = 0; t < 120; t += dt) {
      stepEscape(e, idle, dt);
      // Nail the player down: rams would shove it along the street and turn this into a race.
      Object.assign(e.car, home);
      e.pinned = 0;
      for (const c of e.cops) {
        const s = seen.get(c.id) ?? { born: t, closest: Infinity };
        s.closest = Math.min(s.closest, Math.hypot(c.car.x - e.car.x, c.car.y - e.car.y));
        seen.set(c.id, s);
      }
    }
    // Spawns are at most 26 tiles away by road: 15 s is plenty to arrive.
    const old = [...seen.values()].filter((s) => s.born < 105);
    expect(old.length).toBeGreaterThanOrEqual(2);
    for (const s of old) expect(s.closest).toBeLessThan(ESCAPE.radius * 2 + 4);
  });

  it('the wanted level climbs with time and more cops are allowed', () => {
    const e = createEscape(city);
    e.hp = Infinity;
    /** @type {string[]} */
    const events = [];
    for (let t = 0; t < 50; t += dt) {
      stepEscape(e, idle, dt).forEach((ev) => events.push(ev.type));
      e.pinned = 0;
    }
    expect(events).toContain('level');
    expect(wantedLevel(e)).toBeGreaterThanOrEqual(1);
    expect(activeCops(e)).toBeLessThanOrEqual(ESCAPE.maxCops[wantedLevel(e)]);
  });

  it('score grows with time, and the same seed plays the same run', () => {
    const a = createEscape(city, { seed: 7 });
    const b = createEscape(city, { seed: 7 });
    run(a, idle, 10);
    run(b, idle, 10);
    expect(a.score).toBeGreaterThan(90);
    expect(a.score).toBe(b.score);
    expect(a.cops.map((c) => [c.car.x, c.car.y])).toEqual(b.cops.map((c) => [c.car.x, c.car.y]));
  });

  it('without police the city is empty, for driving tests', () => {
    const e = createEscape(city, { police: false });
    run(e, idle, 10);
    expect(e.cops).toEqual([]);
    expect(e.drones).toEqual([]);
    expect(wantedLevel(e)).toBe(0);
  });
});

describe('fighting back', () => {
  // Straight street, a cop parked ahead of you.
  const street = loadZone({
    width: 20, height: 3, tilewidth: 32, tileheight: 32,
    layers: [
      { name: 'walls', type: 'tilelayer', data: [...Array(20).fill(1), 1, ...Array(18).fill(0), 1, ...Array(20).fill(1)] },
      { name: 'entities', type: 'objectgroup', objects: [{ type: 'spawn', x: 48, y: 48 }, { type: 'node', x: 600, y: 48 }] },
    ],
  });

  it('three shots wreck a cop and pay out', () => {
    const e = createEscape(street, { police: false });
    e.cops.push(createCop('cop1', 300, 48, Math.PI));
    e.cops[0].car.x = 300;
    const events = run(e, { ...idle, fire: true }, 1);
    expect(events.filter((t) => t === 'hit')).toHaveLength(3);
    expect(events).toContain('wrecked');
    expect(e.wrecks).toBe(1);
    expect(e.score).toBeGreaterThan(ESCAPE.score.wreck);
  });

  it('ramming hurts you, but a full speed hit nose first takes them down', () => {
    const e = createEscape(street, { police: false });
    e.car.x = 100;
    e.car.vx = 300;
    e.cops.push(createCop('cop1', 150, 48, Math.PI));
    e.cops[0].car.vx = -120;
    const events = run(e, idle, 0.2);
    expect(events).toContain('ram');
    expect(events).toContain('takedown');
    expect(e.hp).toBeLessThan(ESCAPE.hp);
    expect(e.cops[0].state).toBe('wrecked');
  });

  it('the chassis repairs itself after a few quiet seconds', () => {
    const e = createEscape(street, { police: false });
    e.hp = 50;
    run(e, idle, ESCAPE.repairDelay - 0.5);
    expect(e.hp).toBe(50);
    run(e, idle, 2);
    expect(e.hp).toBeGreaterThan(50);
  });

  it('two cops around a stopped car is busted', () => {
    const e = createEscape(street, { police: false });
    e.car.x = 300;
    e.cops.push(createCop('a', 270, 48), createCop('b', 330, 48, Math.PI));
    const events = run(e, idle, ESCAPE.pinTime + 1);
    expect(events).toContain('busted');
    expect(e.phase).toBe('busted');
  });

  it('cars never overlap each other or end up in walls', () => {
    const grid = gridFrom(['#####', '#...#', '#####']);
    const a = createCar(48, 48);
    const b = createCar(52, 48);
    collideCars(a, b, grid);
    expect(b.x - a.x).toBeGreaterThan(8);
    expect(a.x - a.half).toBeGreaterThanOrEqual(32);
  });
});

describe('tunnels', () => {
  it('the city has covered stretches of road', () => {
    expect(city.tunnels.length).toBeGreaterThanOrEqual(2);
    for (const r of city.tunnels) expect(isCovered(city, (r.x0 + 0.5) * 32, (r.y0 + 0.5) * 32)).toBe(true);
  });

  it('a drone on your tail loses you under a roof, and the heat stops climbing', () => {
    const e = createEscape(city, { seed: 3, traffic: false });
    const r = city.tunnels[0];
    const x = ((r.x0 + r.x1 + 1) / 2) * 32, y = ((r.y0 + r.y1 + 1) / 2) * 32;
    const d = e.drones[0];
    Object.assign(d, { x: x, y: y - 120, state: 'chase', lastSeen: { x, y }, suspicion: 1 });
    e.cops.length = 0;
    e.spawnIn = Infinity;
    const heat = e.wanted.value;
    /** @type {string[]} */
    const types = [];
    for (let t = 0; t < 4; t += 1 / 60) {
      Object.assign(e.car, { x, y, vx: 0, vy: 0 });
      for (const ev of stepEscape(e, { throttle: 0, steer: 0, handbrake: false }, 1 / 60)) types.push(ev.type);
    }
    expect(types).toContain('tunnel');
    expect(d.state).toBe('patrol');
    expect(e.wanted.value).toBeLessThanOrEqual(heat);
  });
});

describe('nitro', () => {
  it('burns for a couple of seconds past top speed, then has to recharge', () => {
    const e = createEscape(city, { police: false, traffic: false });
    const open = gridFrom(['.'.repeat(400)]);
    e.def = { ...e.def, grid: { ...open, tile: 32 } };
    Object.assign(e.car, { x: 40, y: 16, angle: 0 });
    const go = { throttle: 1, steer: 0, handbrake: false };
    let top = 0;
    for (let t = 0; t < 4; t += dt) stepEscape(e, go, dt);
    const cruising = Math.hypot(e.car.vx, e.car.vy);
    /** @type {string[]} */
    const types = [];
    for (let t = 0; t < ESCAPE.nitro.burn; t += dt) {
      types.push(...stepEscape(e, { ...go, boost: true }, dt).map((v) => v.type));
      top = Math.max(top, Math.hypot(e.car.vx, e.car.vy));
    }
    expect(types.filter((t) => t === 'nitro')).toHaveLength(1);
    expect(top).toBeGreaterThan(cruising * 1.2);
    // Holding the key again right away does nothing: the gauge is empty.
    for (let t = 0; t < 1; t += dt) stepEscape(e, { ...go, boost: true }, dt);
    expect(e.nitro.burn).toBe(0);
    expect(e.nitro.charge).toBeLessThan(1);
    for (let t = 0; t < ESCAPE.nitro.recharge; t += dt) stepEscape(e, go, dt);
    expect(e.nitro.charge).toBe(1);
  });
});
