// @ts-check
import { test, expect } from '@playwright/test';

/**
 * CI machines have no GPU, so the 3D scene renders at a few frames per second.
 * The test uses ?capture mode and advances the simulation itself, so it checks
 * the same input -> rules path a player uses without depending on frame rate.
 */
test.setTimeout(60_000);

/** @param {import('@playwright/test').Page} page */
const snapshot = (page) => page.evaluate(() => /** @type {any} */ (window).zeroDay.snapshot());

/** @param {import('@playwright/test').Page} page @param {string} key @param {number} seconds */
async function hold(page, key, seconds) {
  await page.keyboard.down(key);
  await page.evaluate((s) => /** @type {any} */ (window).zeroDay.simulate(s), seconds);
  await page.keyboard.up(key);
}

test('boots, drives and the city walls stop the car', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/?capture');
  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).zeroDay));
  // Draw one real frame: shaders compile and the scene renders without errors.
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.step(1 / 30));
  await expect(page.locator('canvas')).toBeVisible();

  const start = await snapshot(page);
  expect(start.phase).toBe('toNode');
  expect(start.drones.length).toBeGreaterThan(0);

  await hold(page, 'ArrowUp', 1);
  expect((await snapshot(page)).car.x).toBeGreaterThan(start.car.x + 150);

  // The west wall is behind the garage: reversing for long enough must end flush against it, never inside.
  await hold(page, 'ArrowDown', 6);
  expect((await snapshot(page)).car.x).toBeCloseTo(32 + 10, 0);

  await page.keyboard.down('x');
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.simulate(0.05));
  expect((await snapshot(page)).bolts).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});
