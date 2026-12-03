// @ts-check
import { describe, it, expect } from 'vitest';
import { createAlert, raiseAlert, coolAlert, alertLevel, droneBoost, ALERT } from '../src/core/alert.js';

describe('alert', () => {
  it('goes up a level every 20 points and tops out at 5', () => {
    const a = createAlert();
    expect(alertLevel(a)).toBe(0);
    expect(raiseAlert(a, 20)).toBe(true);
    expect(alertLevel(a)).toBe(1);
    raiseAlert(a, 500);
    expect(a.value).toBe(ALERT.max);
    expect(alertLevel(a)).toBe(5);
  });

  it('only cools down after a quiet spell, and never while chased', () => {
    const a = createAlert(50);
    for (let i = 0; i < 60 * 10; i++) coolAlert(a, true, 1 / 60);
    expect(a.value).toBe(50);
    for (let i = 0; i < 60 * (ALERT.calmDelay - 0.5); i++) coolAlert(a, false, 1 / 60);
    expect(a.value).toBe(50);
    for (let i = 0; i < 60 * 4; i++) coolAlert(a, false, 1 / 60);
    expect(a.value).toBeLessThan(50);
    expect(a.value).toBeGreaterThan(40);
  });

  it('at max alert the police can match your top speed', () => {
    expect(droneBoost(createAlert(0))).toBe(1);
    expect(215 * droneBoost(createAlert(100))).toBeGreaterThanOrEqual(300);
  });
});
