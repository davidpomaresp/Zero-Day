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

/** Opens the game and draws one real frame, so shaders compile and the scene renders. @param {import('@playwright/test').Page} page @param {string} url */
async function boot(page, url) {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).zeroDay));
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.step(1 / 30));
  await expect(page.locator('canvas')).toBeVisible();
  return errors;
}

test('boots, drives and the city walls stop the car', async ({ page }) => {
  // ?solo: no police, so nothing pushes the car around while we measure.
  const errors = await boot(page, '/?capture&solo');
  const start = await snapshot(page);
  expect(start.phase).toBe('running');

  await hold(page, 'ArrowUp', 1);
  expect((await snapshot(page)).car.x).toBeGreaterThan(start.car.x + 150);

  // The west edge of the city (four tiles of buildings) is behind the start: reversing must end flush against it, never inside.
  await hold(page, 'ArrowDown', 6);
  expect((await snapshot(page)).car.x).toBeCloseTo(4 * 32 + 10, 0);

  await page.keyboard.down('x');
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.simulate(0.05));
  expect((await snapshot(page)).bolts).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});

test('the police come for you and the run ends with a score', async ({ page }) => {
  const errors = await boot(page, '/?capture');
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.simulate(5));
  expect((await snapshot(page)).cops).toBeGreaterThan(0);

  // Sitting still is the worst plan: within two minutes they wreck you or box you in.
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.simulate(115));
  const end = await snapshot(page);
  expect(end.phase).not.toBe('running');
  expect(end.score).toBeGreaterThan(0);
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.step(1 / 30));
  await expect(page.locator('#banner')).toBeVisible();
  await expect(page.locator('#banner')).toContainText(/DETENIDO|DESTRUIDO/);

  await page.keyboard.press('r');
  await page.evaluate(() => /** @type {any} */ (window).zeroDay.step(1 / 30));
  expect((await snapshot(page)).phase).toBe('running');
  await expect(page.locator('#banner')).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('shows touch buttons, and holding gas drives the car', async ({ page }) => {
    const errors = await boot(page, '/?capture&solo');
    await expect(page.locator('#pad .gas')).toBeVisible();
    await expect(page.locator('#help')).toBeHidden();
    const start = (await snapshot(page)).car;
    const gas = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('#pad .gas').boundingBox());
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gas.x + gas.width / 2, y: gas.y + gas.height / 2, id: 1 }] });
    await page.evaluate(() => /** @type {any} */ (window).zeroDay.simulate(1.5));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const end = (await snapshot(page)).car;
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeGreaterThan(100);
    expect(errors).toEqual([]);
  });
});
