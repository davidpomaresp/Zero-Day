// @ts-check
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadZone, GROUND } from '../src/core/zone.js';
import { createKits, KITS } from '../src/core/pickups.js';
import { createEscape, stepEscape, ESCAPE } from '../src/core/escape.js';

const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));
const idle = { throttle: 0, steer: 0, handbrake: false };

describe('repair kits', () => {
  it('are spread over the city, on the pavement, always in the same places', () => {
    const kits = createKits(city);
    expect(kits.length).toBeGreaterThan(30);
    expect(createKits(city)).toEqual(kits);
    for (const k of kits) {
      const g = city.ground[Math.floor(k.y / 32) * city.grid.cols + Math.floor(k.x / 32)];
      expect([GROUND.sidewalk, GROUND.plaza]).toContain(g);
    }
  });

  it('heal you when damaged, then come back later', () => {
    const e = createEscape(city, { seed: 1, police: false, traffic: false });
    const kit = e.kits[0];
    Object.assign(e.car, { x: kit.x, y: kit.y });
    expect(stepEscape(e, idle, 1 / 60).some((ev) => ev.type === 'repair')).toBe(false); // not damaged: left for later
    e.hp = 40;
    const ev = stepEscape(e, idle, 1 / 60).find((v) => v.type === 'repair');
    expect(ev).toMatchObject({ amount: KITS.heal });
    expect(e.hp).toBeCloseTo(40 + KITS.heal, 0);
    e.hp = 40;
    expect(stepEscape(e, idle, 1 / 60).some((v) => v.type === 'repair')).toBe(false);
    for (let t = 0; t < KITS.respawn; t += 1 / 10) stepEscape(e, idle, 1 / 10);
    e.hp = 40;
    expect(stepEscape(e, idle, 1 / 60).some((v) => v.type === 'repair')).toBe(true);
    expect(e.hp).toBeLessThanOrEqual(ESCAPE.hp);
  });
});
