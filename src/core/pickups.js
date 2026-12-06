// @ts-check
import { GROUND } from './zone.js';

/**
 * Repair kits: glowing pickups on the pavement that patch the car up.
 * One per patch of city, always in the same places, so you learn where they are.
 * You only take one when you're damaged; a taken kit comes back after a while.
 */
export const KITS = Object.freeze({
  cell: 12,       // one kit per 12x12 tiles of city, at most
  radius: 22,     // px, pick-up distance from the car's centre
  heal: 35,       // hp
  respawn: 45,    // seconds
});

/**
 * @typedef {{ id: number, x: number, y: number, readyIn: number }} Kit
 */

const mix = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 2246822519 + y * 3266489917) | 0;
  h = Math.imul(h ^ (h >>> 15), 668265263);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** @param {import('./zone.js').ZoneDef} def @returns {Kit[]} */
export function createKits(def) {
  const { cols, rows, tile } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= cols || y >= rows ? GROUND.building : def.ground[y * cols + x]);
  const nextToRoad = (/** @type {number} */ x, /** @type {number} */ y) =>
    at(x + 1, y) === GROUND.road || at(x - 1, y) === GROUND.road || at(x, y + 1) === GROUND.road || at(x, y - 1) === GROUND.road;
  /** @type {Kit[]} */
  const kits = [];
  for (let cy = 0; cy < rows; cy += KITS.cell) {
    for (let cx = 0; cx < cols; cx += KITS.cell) {
      // The best-scoring pavement tile next to a road in this cell, if any.
      let best = null;
      let score = -1;
      for (let y = cy; y < Math.min(rows, cy + KITS.cell); y++) {
        for (let x = cx; x < Math.min(cols, cx + KITS.cell); x++) {
          const k = at(x, y);
          if ((k !== GROUND.sidewalk && k !== GROUND.plaza) || !nextToRoad(x, y) || def.cover[y * cols + x]) continue;
          const s = mix(x, y);
          if (s > score) {
            score = s;
            best = { x, y };
          }
        }
      }
      if (best) kits.push({ id: kits.length, x: (best.x + 0.5) * tile, y: (best.y + 0.5) * tile, readyIn: 0 });
    }
  }
  return kits;
}

/**
 * Hands out a kit if the car is on one and needs it. Ticks the respawn timers.
 * @param {Kit[]} kits mutated
 * @param {{ x: number, y: number }} car
 * @param {boolean} damaged
 * @param {number} dt
 * @returns {Kit | null} the kit taken this step
 */
export function updateKits(kits, car, damaged, dt) {
  let taken = null;
  for (const k of kits) {
    if (k.readyIn > 0) {
      k.readyIn = Math.max(0, k.readyIn - dt);
      continue;
    }
    if (damaged && !taken && Math.hypot(k.x - car.x, k.y - car.y) < KITS.radius) {
      k.readyIn = KITS.respawn;
      taken = k;
    }
  }
  return taken;
}
