// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { loadZone, createZone, stepZone, heat } from '../src/core/zone.js';
import { createDrone } from '../src/core/drone.js';
import { alertLevel } from '../src/core/alert.js';

const dir = new URL('../src/data/zones/', import.meta.url);
const dt = 1 / 60;
const gas = { throttle: 1, steer: 0, handbrake: false };
const idle = { throttle: 0, steer: 0, handbrake: false };

/** 10x3 street: garage on the left, node on the right. @param {Record<string, unknown>} over @returns {any} */
function tinyMap(over = {}) {
  const row = (/** @type {string} */ s) => [...s].map((c) => (c === '#' ? 1 : 0));
  return {
    width: 10, height: 3, tilewidth: 32, tileheight: 32,
    layers: [
      { name: 'walls', type: 'tilelayer', data: [...row('##########'), ...row('#........#'), ...row('##########')] },
      { name: 'entities', type: 'objectgroup', objects: [{ type: 'spawn', x: 48, y: 48 }, { type: 'node', x: 272, y: 48 }] },
    ],
    ...over,
  };
}

/** @param {import('../src/core/zone.js').Zone} z @param {import('../src/core/car.js').Controls} ctl @param {number} steps */
function run(z, ctl, steps) {
  /** @type {string[]} */
  const seen = [];
  for (let i = 0; i < steps; i++) stepZone(z, ctl, dt).forEach((e) => seen.push(e.type));
  return seen;
}

describe('every zone in src/data/zones is valid', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    it(file, () => {
      const def = loadZone(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
      expect(def.drones.length).toBeGreaterThan(0);
    });
  }
});

describe('loadZone validation', () => {
  it('rejects a spawn inside a wall', () => {
    const m = tinyMap();
    m.layers[1].objects.splice(0, 1, { type: 'spawn', x: 16, y: 16 });
    expect(() => loadZone(m)).toThrow(/spawn .* inside a wall/);
  });

  it('rejects a map without a node', () => {
    const m = tinyMap();
    m.layers[1].objects.pop();
    expect(() => loadZone(m)).toThrow(/expected 1 node/);
  });

  it('rejects a node walled off from the garage', () => {
    const m = tinyMap();
    m.layers[0].data[15] = 1;
    expect(() => loadZone(m)).toThrow(/not reachable/);
  });

  it('rejects a drone route that crosses a building', () => {
    const m = tinyMap({ height: 4 });
    m.layers[0].data = [...m.layers[0].data, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    m.layers[0].data.splice(20, 10, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1); // row 2 with a block in the middle
    m.layers[1].objects.push({ type: 'drone', name: 'ghosty', x: 48, y: 80, polyline: [{ x: 0, y: 0 }, { x: 192, y: 0 }] });
    expect(() => loadZone(m)).toThrow(/leg 0 crosses a wall/);
  });

  it('reads the garage heading and Tiled 1.9+ "class"', () => {
    const m = tinyMap();
    m.layers[1].objects = [
      { class: 'spawn', x: 48, y: 48, properties: [{ name: 'angle', value: 90 }] },
      { class: 'node', x: 272, y: 48 },
    ];
    expect(loadZone(m).spawn.angle).toBeCloseTo(Math.PI / 2);
  });
});

describe('raid loop', () => {
  it('drive to the node, then back to the garage, delivers the data', () => {
    const z = createZone(loadZone(tinyMap()));
    const there = run(z, gas, 120);
    expect(there).toContain('nodeHacked');
    expect(z.phase).toBe('returning');
    const back = run(z, { throttle: -1, steer: 0, handbrake: false }, 240);
    expect(back).toContain('delivered');
    expect(z.phase).toBe('done');
  });

  it('getting caught tows you home and loses the data', () => {
    const m = tinyMap();
    // A drone parked over the garage, looking at the car's path.
    m.layers[1].objects.push({ type: 'drone', name: 'cop', x: 240, y: 48, polyline: [{ x: 0, y: 0 }, { x: -1, y: 0 }] });
    const z = createZone(loadZone(m));
    z.phase = 'returning';
    z.car.x = 150;
    const events = run(z, idle, 600);
    expect(events).toContain('alarm');
    expect(events).toContain('caught');
    expect(z.timesCaught).toBe(1);
    expect(z.phase).toBe('toNode');
    expect(z.car.x).toBe(48);
    expect(heat(z)).toBe(0);
  });

  it('you cannot deliver with the police on your tail', () => {
    const z = createZone(loadZone(tinyMap({})));
    z.phase = 'returning';
    const far = createDrone('x', [{ x: 9999, y: 9999 }, { x: 9998, y: 9999 }], false);
    far.state = 'chase';
    far.lastSeen = { x: 9999, y: 9999 };
    z.drones.push(far);
    const events = run(z, idle, 1);
    expect(events).not.toContain('delivered');
    expect(z.phase).toBe('returning');
  });
});

describe('shooting and alert', () => {
  /** A drone parked at the far end of the street, facing away from the garage so it can't see you. */
  function streetWithDrone() {
    const m = tinyMap();
    m.layers[1].objects.push({ type: 'drone', name: 'cop', x: 240, y: 48, polyline: [{ x: 0, y: 0 }, { x: 1, y: 0 }] });
    return createZone(loadZone(m));
  }
  const fire = { throttle: 0, steer: 0, handbrake: false, fire: true };

  it('three hits knock a drone down and raise the alert', () => {
    const z = streetWithDrone();
    const events = run(z, fire, 90);
    expect(events.filter((e) => e === 'hit')).toHaveLength(3);
    expect(events).toContain('downed');
    expect(z.drones[0].state).toBe('downed');
    // the first hit also raised the alarm: 15 + 20
    expect(z.alert.value).toBe(35);
    expect(alertLevel(z.alert)).toBe(1);
  });

  it('a downed drone reboots on its own', () => {
    const z = streetWithDrone();
    run(z, fire, 90);
    const later = run(z, idle, 60 * 7);
    expect(later).toContain('rebooted');
    expect(z.drones[0].hp).toBe(3);
  });

  it('getting caught keeps the alert: AXIOM remembers', () => {
    const z = createZone(loadZone(tinyMap()), 60);
    expect(alertLevel(z.alert)).toBe(3);
  });
});
