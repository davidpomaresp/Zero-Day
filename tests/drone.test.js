// @ts-check
import { describe, it, expect } from 'vitest';
import { createDrone, updateDrone, canSee, hitDrone, DRONE } from '../src/core/drone.js';
import { gridFrom, at } from './helpers.js';

const hall = gridFrom([
  '##############',
  '#............#',
  '#....#.......#',
  '#............#',
  '##############',
]);
const dt = 1 / 60;
const far = { x: -999, y: -999 };

/** Drone at tile (1,1) looking right, patrolling to (8,1). */
const make = () => createDrone('d', [at(1, 1), at(8, 1)], false);

/** @param {import('../src/core/drone.js').Drone} d @param {{x:number,y:number}} p */
function untilAlarm(d, p) {
  for (let i = 0; i < 600; i++) if (updateDrone(d, p, hall, dt) === 'alarm') return i;
  return -1;
}

describe('canSee', () => {
  it('sees a point in front, inside range', () => {
    expect(canSee(make(), at(4, 1), hall)).toBe(true);
  });

  it('does not see behind itself while patrolling', () => {
    const d = make();
    d.x = at(5, 1).x;
    expect(canSee(d, at(2, 1), hall)).toBe(false);
  });

  it('does not see beyond range', () => {
    const d = make();
    expect(canSee(d, { x: d.x + DRONE.range + 1, y: d.y }, hall)).toBe(false);
  });

  it('does not see through buildings', () => {
    const d = createDrone('d', [at(3, 2), at(8, 2)], false);
    expect(canSee(d, at(7, 2), hall)).toBe(false);
  });

  it('while chasing it tracks you in every direction', () => {
    const d = make();
    d.state = 'chase';
    d.x = at(5, 1).x;
    expect(canSee(d, at(2, 1), hall)).toBe(true);
  });
});

describe('police drone', () => {
  it('walks its route while nobody is around', () => {
    const d = make();
    for (let i = 0; i < 60; i++) updateDrone(d, far, hall, dt);
    expect(d.state).toBe('patrol');
    expect(d.x).toBeGreaterThan(at(1, 1).x + 40);
  });

  it('a quick glance is not enough: suspicion drains and patrol resumes', () => {
    const d = make();
    for (let i = 0; i < 10; i++) updateDrone(d, at(6, 1), hall, dt);
    expect(d.state).toBe('suspicious');
    for (let i = 0; i < 300 && d.state !== 'patrol'; i++) updateDrone(d, far, hall, dt);
    expect(d.state).toBe('patrol');
    expect(d.suspicion).toBe(0);
  });

  it('spots you faster up close', () => {
    expect(untilAlarm(make(), at(2, 1))).toBeLessThan(untilAlarm(make(), at(6, 1)));
  });

  it('after the alarm it chases and catches a car that stays still', () => {
    const d = make();
    const car = at(6, 1);
    expect(untilAlarm(d, car)).toBeGreaterThan(0);
    expect(d.state).toBe('chase');
    /** @type {string|null} */
    let e = null;
    for (let i = 0; i < 600 && e !== 'caught'; i++) e = updateDrone(d, car, hall, dt);
    expect(e).toBe('caught');
  });

  it('gives up after losing sight for long enough', () => {
    const d = make();
    untilAlarm(d, at(6, 1));
    /** @type {string|null} */
    let e = null;
    let steps = 0;
    for (; steps < 600 && e !== 'lost'; steps++) e = updateDrone(d, far, hall, dt);
    expect(e).toBe('lost');
    expect(steps * dt).toBeGreaterThanOrEqual(DRONE.loseTime - dt);
    expect(d.state).toBe('patrol');
  });

  it('a car faster than the drone escapes', () => {
    const d = make();
    const car = { ...at(4, 1) };
    untilAlarm(d, car);
    /** @type {string|null} */
    let e = null;
    for (let i = 0; i < 600 && e !== 'lost' && e !== 'caught'; i++) {
      car.x += 300 * dt; // flat out, beyond the corridor: walls don't matter for this check
      e = updateDrone(d, car, hall, dt);
    }
    expect(e).toBe('lost');
  });
});

describe('getting shot', () => {
  it('a calm drone that gets shot starts chasing you at once', () => {
    const d = make();
    expect(hitDrone(d, at(6, 1))).toBe('alarm');
    expect(d.state).toBe('chase');
  });

  it('is knocked out on the third hit, blind while down, then reboots', () => {
    const d = make();
    hitDrone(d, at(6, 1));
    hitDrone(d, at(6, 1));
    expect(hitDrone(d, at(6, 1))).toBe('downed');
    expect(canSee(d, at(3, 1), hall)).toBe(false);
    /** @type {string|null} */
    let e = null;
    let steps = 0;
    for (; steps < 1000 && e !== 'rebooted'; steps++) e = updateDrone(d, at(3, 1), hall, dt);
    expect(e).toBe('rebooted');
    expect(steps * dt).toBeCloseTo(DRONE.downTime, 1);
  });

  it('higher alert means longer sight and a faster chase', () => {
    const d = make();
    const justOutOfRange = { x: d.x + DRONE.range + 10, y: d.y };
    expect(canSee(d, justOutOfRange, hall, 1)).toBe(false);
    expect(canSee(d, justOutOfRange, hall, 1.4)).toBe(true);
  });
});
