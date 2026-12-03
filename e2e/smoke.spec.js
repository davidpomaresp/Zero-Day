// @ts-check
import { test, expect } from '@playwright/test';

/** @param {import('@playwright/test').Page} page */
const snapshot = (page) => page.evaluate(() => /** @type {any} */ (window).zeroDay.snapshot());

/**
 * Holds a key until the game state matches, instead of a fixed time:
 * headless browsers can run at a low frame rate on CI.
 * @param {import('@playwright/test').Page} page
 * @param {string} key
 * @param {string} condition JS expression over `s`, the snapshot
 */
async function holdUntil(page, key, condition) {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction((cond) => {
      const s = /** @type {any} */ (window).zeroDay.snapshot();
      return new Function('s', `return ${cond}`)(s);
    }, condition, { timeout: 15_000 });
  } finally {
    await page.keyboard.up(key);
  }
}

test('boots, drives and the city walls stop the car', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).zeroDay));

  const start = await snapshot(page);
  expect(start.phase).toBe('toNode');
  expect(start.drones.length).toBeGreaterThan(0);

  await holdUntil(page, 'ArrowUp', `s.car.x > ${start.car.x + 150}`);

  // The garage is next to the west wall: reversing must end flush against it, never inside.
  await holdUntil(page, 'ArrowDown', 's.car.x < 43');
  const blocked = await snapshot(page);
  expect(blocked.car.x).toBeGreaterThanOrEqual(32 + 10);

  // Fire: at least one energy bolt shows up.
  await holdUntil(page, 'x', 's.bolts > 0');

  expect(errors).toEqual([]);
});
