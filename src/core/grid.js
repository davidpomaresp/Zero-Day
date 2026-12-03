// @ts-check

/**
 * Collision grid shared by movement and line of sight.
 * @typedef {{ cols: number, rows: number, tile: number, solid: Uint8Array }} Grid
 * @typedef {{ x: number, y: number }} Vec
 * @typedef {{ x: number, y: number, half: number }} Box  center + half size
 */

/**
 * @param {number} cols
 * @param {number} rows
 * @param {number} tile
 * @param {ArrayLike<number>} cells non-zero = wall
 * @returns {Grid}
 */
export function createGrid(cols, rows, tile, cells) {
  if (cells.length !== cols * rows) {
    throw new Error(`grid expects ${cols * rows} cells, got ${cells.length}`);
  }
  const solid = new Uint8Array(cols * rows);
  for (let i = 0; i < solid.length; i++) solid[i] = cells[i] ? 1 : 0;
  return { cols, rows, tile, solid };
}

/** Out of bounds counts as wall, so nothing can leave the map. */
export function isSolidCell(/** @type {Grid} */ g, /** @type {number} */ cx, /** @type {number} */ cy) {
  if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return true;
  return g.solid[cy * g.cols + cx] === 1;
}

export function isSolidAt(/** @type {Grid} */ g, /** @type {number} */ x, /** @type {number} */ y) {
  return isSolidCell(g, Math.floor(x / g.tile), Math.floor(y / g.tile));
}

/** @param {Grid} g @param {Box} b */
function overlapsWall(g, b) {
  const x0 = Math.floor((b.x - b.half) / g.tile);
  const x1 = Math.floor((b.x + b.half - 1e-6) / g.tile);
  const y0 = Math.floor((b.y - b.half) / g.tile);
  const y1 = Math.floor((b.y + b.half - 1e-6) / g.tile);
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) if (isSolidCell(g, cx, cy)) return true;
  }
  return false;
}

/**
 * Moves a box one axis at a time and stops it flush against walls.
 * Sliding along a wall comes for free: the blocked axis stops, the other keeps going.
 * Assumes |dx|,|dy| < tile size per call (true at 60 Hz for our speeds).
 * @param {Grid} g
 * @param {Box} b mutated
 * @param {number} dx
 * @param {number} dy
 * @returns {{ hitX: boolean, hitY: boolean }}
 */
export function moveBox(g, b, dx, dy) {
  let hitX = false;
  let hitY = false;
  if (dx !== 0) {
    b.x += dx;
    if (overlapsWall(g, b)) {
      hitX = true;
      b.x = dx > 0
        ? Math.floor((b.x + b.half) / g.tile) * g.tile - b.half
        : (Math.floor((b.x - b.half) / g.tile) + 1) * g.tile + b.half;
    }
  }
  if (dy !== 0) {
    b.y += dy;
    if (overlapsWall(g, b)) {
      hitY = true;
      b.y = dy > 0
        ? Math.floor((b.y + b.half) / g.tile) * g.tile - b.half
        : (Math.floor((b.y - b.half) / g.tile) + 1) * g.tile + b.half;
    }
  }
  return { hitX, hitY };
}

/**
 * Distance a ray travels before hitting a wall (grid DDA), capped at maxDist.
 * @param {Grid} g
 * @param {number} x
 * @param {number} y
 * @param {number} angle radians
 * @param {number} maxDist
 */
export function castRay(g, x, y, angle, maxDist) {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let cx = Math.floor(x / g.tile);
  let cy = Math.floor(y / g.tile);
  if (isSolidCell(g, cx, cy)) return 0;
  const stepX = dirX > 0 ? 1 : -1;
  const stepY = dirY > 0 ? 1 : -1;
  const deltaX = dirX === 0 ? Infinity : Math.abs(g.tile / dirX);
  const deltaY = dirY === 0 ? Infinity : Math.abs(g.tile / dirY);
  let sideX = dirX === 0 ? Infinity : ((dirX > 0 ? (cx + 1) * g.tile - x : x - cx * g.tile) / Math.abs(dirX));
  let sideY = dirY === 0 ? Infinity : ((dirY > 0 ? (cy + 1) * g.tile - y : y - cy * g.tile) / Math.abs(dirY));
  while (true) {
    /** @type {number} */
    let dist;
    if (sideX < sideY) {
      dist = sideX;
      sideX += deltaX;
      cx += stepX;
    } else {
      dist = sideY;
      sideY += deltaY;
      cy += stepY;
    }
    if (dist >= maxDist) return maxDist;
    if (isSolidCell(g, cx, cy)) return dist;
  }
}

/** True if no wall sits between a and b. */
export function hasLineOfSight(/** @type {Grid} */ g, /** @type {Vec} */ a, /** @type {Vec} */ b) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist === 0) return true;
  return castRay(g, a.x, a.y, Math.atan2(b.y - a.y, b.x - a.x), dist) >= dist;
}
