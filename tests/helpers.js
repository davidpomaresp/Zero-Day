// @ts-check
import { createGrid } from '../src/core/grid.js';

/**
 * Builds a grid from ASCII art: '#' wall, anything else floor. Tile size 32.
 * @param {string[]} rows
 */
export function gridFrom(rows) {
  const cells = rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0)));
  return createGrid(rows[0].length, rows.length, 32, cells);
}

/** Center of tile (cx, cy) with 32px tiles. */
export const at = (/** @type {number} */ cx, /** @type {number} */ cy) => ({ x: cx * 32 + 16, y: cy * 32 + 16 });
