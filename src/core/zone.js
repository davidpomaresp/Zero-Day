// @ts-check
import { createGrid, isSolidAt, hasLineOfSight } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./grid.js').Vec} Vec */

/**
 * Zone definition: plain data parsed from a Tiled map. No rendering, no state.
 * The game rules that run on top of it live in escape.js.
 * @typedef {{ title: string, grid: Grid, spawn: Vec & { angle: number }, node: Vec, drones: { id: string, path: Vec[], loop: boolean }[] }} ZoneDef
 */

/**
 * Minimal subset of the Tiled JSON format we rely on.
 * @typedef {{ name?: string, type?: string, class?: string, x: number, y: number, polygon?: Vec[], polyline?: Vec[], properties?: { name: string, value: unknown }[] }} TiledObject
 * @typedef {{ name: string, type: string, data?: number[], objects?: TiledObject[] }} TiledLayer
 * @typedef {{ width: number, height: number, tilewidth: number, tileheight: number, layers: TiledLayer[], properties?: { name: string, value: unknown }[] }} TiledMap
 */

/**
 * Parses and validates a Tiled map. Throws with every problem found, so a broken map
 * fails the test suite instead of failing at runtime.
 * @param {TiledMap} map
 * @returns {ZoneDef}
 */
export function loadZone(map) {
  /** @type {string[]} */
  const errors = [];
  if (map.tilewidth !== map.tileheight) errors.push('tiles must be square');
  const walls = map.layers.find((l) => l.name === 'walls' && l.type === 'tilelayer');
  const entities = map.layers.find((l) => l.name === 'entities' && l.type === 'objectgroup');
  if (!walls?.data) errors.push('missing tile layer "walls"');
  if (!entities?.objects) errors.push('missing object layer "entities"');
  if (errors.length) throw new Error(`invalid zone: ${errors.join('; ')}`);

  const grid = createGrid(map.width, map.height, map.tilewidth, /** @type {number[]} */ (walls?.data));
  const objects = /** @type {TiledObject[]} */ (entities?.objects);
  const kind = (/** @type {TiledObject} */ o) => o.class ?? o.type ?? '';
  const spawns = objects.filter((o) => kind(o) === 'spawn');
  const nodes = objects.filter((o) => kind(o) === 'node');
  if (spawns.length !== 1) errors.push(`expected 1 spawn, found ${spawns.length}`);
  if (nodes.length !== 1) errors.push(`expected 1 node, found ${nodes.length}`);

  /** @param {string} what @param {Vec} p */
  const mustBeFree = (what, p) => {
    if (isSolidAt(grid, p.x, p.y)) errors.push(`${what} at (${p.x}, ${p.y}) is inside a wall`);
  };
  spawns.forEach((s) => mustBeFree('spawn', s));
  nodes.forEach((n) => mustBeFree('node', n));

  const ids = new Set();
  const drones = objects.filter((o) => kind(o) === 'drone').map((o) => {
    const id = o.name || `drone@${o.x},${o.y}`;
    if (ids.has(id)) errors.push(`duplicate drone id "${id}"`);
    ids.add(id);
    const pts = o.polygon ?? o.polyline;
    if (!pts || pts.length < 2) {
      errors.push(`drone "${id}" needs a polygon or polyline route`);
      return { id, path: [], loop: false };
    }
    const path = pts.map((p) => ({ x: o.x + p.x, y: o.y + p.y }));
    path.forEach((p, i) => mustBeFree(`drone "${id}" waypoint ${i}`, p));
    // Drones fly straight between waypoints, so every leg must be clear of walls.
    const legs = o.polygon ? path.length : path.length - 1;
    for (let i = 0; i < legs; i++) {
      if (!hasLineOfSight(grid, path[i], path[(i + 1) % path.length])) errors.push(`drone "${id}" leg ${i} crosses a wall`);
    }
    return { id, path, loop: Boolean(o.polygon) };
  });

  if (!errors.length && !isReachable(grid, spawns[0], nodes[0])) errors.push('node is not reachable from spawn');
  if (errors.length) throw new Error(`invalid zone: ${errors.join('; ')}`);
  const title = String(map.properties?.find((p) => p.name === 'title')?.value ?? 'Zona');
  const angleDeg = Number(spawns[0].properties?.find((p) => p.name === 'angle')?.value ?? 0);
  return { title, grid, spawn: { x: spawns[0].x, y: spawns[0].y, angle: (angleDeg * Math.PI) / 180 }, node: { x: nodes[0].x, y: nodes[0].y }, drones };
}

/**
 * Flood fill over floor tiles. GHOST fits through any 1-tile gap, so tile connectivity is enough.
 * @param {Grid} grid
 * @param {Vec} from
 * @param {Vec} to
 */
export function isReachable(grid, from, to) {
  const t = grid.tile;
  const start = Math.floor(from.y / t) * grid.cols + Math.floor(from.x / t);
  const goal = Math.floor(to.y / t) * grid.cols + Math.floor(to.x / t);
  const seen = new Uint8Array(grid.cols * grid.rows);
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const i = /** @type {number} */ (queue.shift());
    if (i === goal) return true;
    const cx = i % grid.cols;
    const cy = (i - cx) / grid.cols;
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows) continue;
      const j = ny * grid.cols + nx;
      if (!seen[j] && !grid.solid[j]) { seen[j] = 1; queue.push(j); }
    }
  }
  return false;
}
