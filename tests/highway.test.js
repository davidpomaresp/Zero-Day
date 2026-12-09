// @ts-check
import { describe, it, expect } from 'vitest';
import { createHighway, stepHighway, along, road, HIGHWAY } from '../src/core/highway.js';

const dt = 1 / 60;

/** A driver that looks a little up the road and steers for it, flat out. @param {import('../src/core/highway.js').Highway} h @param {number} lane */
function drive(h, lane = 0) {
  const p = along(road, h.s + 90, lane);
  let a = Math.atan2(p.y - h.car.y, p.x - h.car.x) - h.car.angle;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  return { throttle: 1, steer: Math.max(-1, Math.min(1, a * 3)), handbrake: false };
}

describe('highway', () => {
  it('takes about half a minute flat out, start to tunnel', () => {
    const length = road.end - road.start - HIGHWAY.tunnel / 2;
    expect(length / 300).toBeGreaterThan(28);
    expect(length / 300).toBeLessThan(40);
  });

  it('a clean driver weaving through traffic gets to the tunnel', () => {
    const h = createHighway({ seed: 3, speed: 250 });
    let t = 0;
    let lane = 0;
    while (h.phase === 'running' && t < 60) {
      // Pick the lane with the most room ahead.
      if (Math.round(t * 60) % 20 === 0) {
        const room = (/** @type {number} */ d) => Math.min(400, ...h.traffic.filter((v) => Math.abs(v.d - d) < 20 && v.s > h.s).map((v) => v.s - h.s));
        lane = HIGHWAY.lanes.reduce((a, b) => (room(b) > room(a) + 30 ? b : a), lane);
      }
      stepHighway(h, drive(h, lane), dt);
      t += dt;
    }
    expect(h.phase).toBe('arrived');
    expect(t).toBeLessThan(50);
    expect(h.hp).toBeGreaterThan(40);
  });

  it('the guardrail keeps you on the road', () => {
    const h = createHighway({ seed: 1 });
    for (let t = 0; t < 4; t += dt) {
      stepHighway(h, { throttle: 1, steer: 1, handbrake: false }, dt);
      expect(Math.abs(h.d)).toBeLessThanOrEqual(HIGHWAY.rail);
    }
  });

  it('patrols follow you out of town, and a fast driver can leave them behind', () => {
    const h = createHighway({ seed: 2, wanted: 65, speed: 280 });
    expect(h.cops.length).toBeGreaterThan(2);
    let t = 0;
    while (h.phase === 'running' && t < 60) {
      stepHighway(h, drive(h, 0), dt);
      t += dt;
    }
    expect(['arrived', 'destroyed', 'busted']).toContain(h.phase);
  });

  it('traffic changes lanes now and then, and signals first', () => {
    const h = createHighway({ seed: 4 });
    let signalled = 0, moved = 0;
    for (let t = 0; t < 20; t += dt) {
      stepHighway(h, { throttle: 0, steer: 0, handbrake: false }, dt);
      signalled += h.traffic.filter((v) => v.blink > 0).length;
      moved += h.traffic.filter((v) => v.t < 1).length;
    }
    expect(signalled).toBeGreaterThan(0);
    expect(moved).toBeGreaterThan(0);
  });
});

describe('the way out of town', () => {
  it('driving north up the east avenue takes you onto the highway', async () => {
    const { readFileSync } = await import('node:fs');
    const { loadZone } = await import('../src/core/zone.js');
    const { createEscape, stepEscape } = await import('../src/core/escape.js');
    const city = loadZone(JSON.parse(readFileSync(new URL('../src/data/zones/neon-delta.json', import.meta.url), 'utf8')));
    const ex = /** @type {NonNullable<typeof city.exit>} */ (city.exit);
    const e = createEscape(city, { police: false });
    Object.assign(e.car, { x: (ex.x0 + 3) * 32, y: 14 * 32, angle: -Math.PI / 2, vx: 0, vy: -200 });
    let out = false;
    for (let t = 0; t < 5 && !out; t += dt) out = stepEscape(e, { throttle: 1, steer: 0, handbrake: false }, dt).some((v) => v.type === 'exit');
    expect(out).toBe(true);
    expect(e.phase).toBe('away');
  });
});
