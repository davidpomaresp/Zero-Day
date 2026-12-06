// @ts-check

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./grid.js').Vec} Vec */

/**
 * Distance field: for every floor tile, how many steps it is from the target tile.
 * One breadth-first search serves every police car at once, instead of one path search per car.
 * @typedef {{ cols: number, rows: number, dist: Int32Array, origin: number }} Field
 */

/**
 * @param {Grid} grid
 * @param {Vec} target world position
 * @returns {Field} unreachable and solid tiles hold -1
 */
export function distanceField(grid, target) {
  const { cols, rows } = grid;
  const dist = new Int32Array(cols * rows).fill(-1);
  const origin = tileIndex(grid, target.x, target.y);
  /** @type {Field} */
  const field = { cols, rows, dist, origin };
  if (origin < 0 || grid.solid[origin]) return field;
  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  queue[tail++] = origin;
  dist[origin] = 0;
  while (head < tail) {
    const i = queue[head++];
    const cx = i % cols;
    const cy = (i - cx) / cols;
    const next = dist[i] + 1;
    if (cx > 0) visit(i - 1);
    if (cx < cols - 1) visit(i + 1);
    if (cy > 0) visit(i - cols);
    if (cy < rows - 1) visit(i + cols);
    /** @param {number} j */
    function visit(j) {
      if (dist[j] !== -1 || grid.solid[j]) return;
      dist[j] = next;
      queue[tail++] = j;
    }
  }
  return field;
}

/** @param {Grid} grid @param {number} x @param {number} y */
export function tileIndex(grid, x, y) {
  const cx = Math.floor(x / grid.tile);
  const cy = Math.floor(y / grid.tile);
  if (cx < 0 || cy < 0 || cx >= grid.cols || cy >= grid.rows) return -1;
  return cy * grid.cols + cx;
}

/** Steps from a world point to the target, or -1. */
export function stepsTo(/** @type {Field} */ f, /** @type {Grid} */ grid, /** @type {number} */ x, /** @type {number} */ y) {
  const i = tileIndex(grid, x, y);
  return i < 0 ? -1 : f.dist[i];
}

/**
 * Walks downhill `ahead` tiles from (x, y) and returns the centre of the tile it ends on.
 * Looking a couple of tiles ahead makes cars cut corners instead of zig-zagging tile by tile.
 * @param {Field} f
 * @param {Grid} grid
 * @param {number} x
 * @param {number} y
 * @param {number} ahead
 * @returns {Vec | null} null when (x, y) can't reach the target
 */
export function downhill(f, grid, x, y, ahead = 2) {
  let i = tileIndex(grid, x, y);
  if (i < 0 || f.dist[i] < 0) return null;
  for (let k = 0; k < ahead && f.dist[i] > 0; k++) {
    const cx = i % f.cols;
    let best = i;
    for (const j of [i - 1, i + 1, i - f.cols, i + f.cols]) {
      if (j < 0 || j >= f.dist.length) continue;
      if (Math.abs((j % f.cols) - cx) > 1) continue; // no wrapping across rows
      if (f.dist[j] >= 0 && f.dist[j] < f.dist[best]) best = j;
    }
    if (best === i) break;
    i = best;
  }
  const cx = i % f.cols;
  return { x: (cx + 0.5) * grid.tile, y: ((i - cx) / f.cols + 0.5) * grid.tile };
}
