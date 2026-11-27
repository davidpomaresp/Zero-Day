// @ts-check
import { describe, it, expect } from 'vitest';
import { createClock, advance } from '../src/core/clock.js';

describe('fixed clock', () => {
  it('runs the same number of steps whatever the frame rate', () => {
    const at30 = createClock();
    const at144 = createClock();
    let a = 0;
    let b = 0;
    for (let i = 0; i < 30; i++) advance(at30, 1 / 30, () => a++);
    for (let i = 0; i < 144; i++) advance(at144, 1 / 144, () => b++);
    expect(Math.abs(a - 60)).toBeLessThanOrEqual(1);
    expect(Math.abs(b - 60)).toBeLessThanOrEqual(1);
  });

  it('drops the backlog after a long freeze', () => {
    const c = createClock(1 / 60, 5);
    let n = 0;
    advance(c, 3, () => n++);
    expect(n).toBe(5);
    expect(c.acc).toBe(0);
  });
});
