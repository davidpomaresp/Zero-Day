// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { loadZone } from '../src/core/zone.js';

const dir = new URL('../src/data/zones/', import.meta.url);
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

describe('every zone in src/data/zones is valid', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    it(file, () => {
      const def = loadZone(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
      expect(def.drones.length).toBeGreaterThan(0);
      // Every shop sits on a building with its door onto something drivable.
      for (const shop of def.shops) {
        const { x0, y0, x1, y1 } = shop;
        expect(def.grid.solid[(y0 + 1) * def.grid.cols + x0 + 1]).toBe(1);
        const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
        const out = { north: [mx, y0 - 1], south: [mx, y1 + 1], west: [x0 - 1, my], east: [x1 + 1, my] }[shop.facing];
        expect(def.grid.solid[out[1] * def.grid.cols + out[0]]).toBe(0);
      }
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

  it('rejects a ground layer that disagrees with the walls', () => {
    const m = tinyMap();
    m.layers.splice(1, 0, { name: 'ground', type: 'tilelayer', data: [...m.layers[0].data] });
    m.layers[1].data[12] = 4; // water in the middle of the street, but the walls layer says floor
    expect(() => loadZone(m)).toThrow(/tile 2,1: ground and walls disagree/);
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
