// @ts-check
import { describe, it, expect } from 'vitest';
import { daylight, DAY } from '../src/core/daylight.js';

describe('day and night', () => {
  it('starts at night and stays dark most of the time', () => {
    expect(daylight(0).light).toBe(0);
    let dark = 0;
    for (let t = 0; t < DAY.length; t++) if (daylight(t).light < 0.5) dark++;
    expect(dark / DAY.length).toBeGreaterThan(0.6);
  });

  it('has a real day and changes smoothly', () => {
    expect(daylight(DAY.length * 0.75).light).toBe(1);
    for (let t = 0; t < DAY.length * 2; t += 0.5) {
      expect(Math.abs(daylight(t + 0.5).light - daylight(t).light)).toBeLessThan(0.05);
    }
  });

  it('glows golden only while the sun moves', () => {
    expect(daylight(0).golden).toBe(0);
    expect(daylight(DAY.length * 0.75).golden).toBe(0);
    expect(daylight(DAY.length * 0.6).golden).toBeCloseTo(1);
  });
});
