// @ts-check
import { createGrid, isSolidAt, hasLineOfSight } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./grid.js').Vec} Vec */

/**
 * What each tile is made of. Buildings of any type and water block the car; the rest
 * is for the renderer (and later for pedestrians, who stay on sidewalks).
 * "building" is a downtown tower; houses, sheds and mid-rise blocks look different.
 */
export const GROUND = Object.freeze({ road: 0, building: 1, sidewalk: 2, grass: 3, water: 4, yard: 5, plaza: 6, house: 7, shed: 8, midrise: 9, container: 10 });
const BLOCKING = new Set(/** @type {number[]} */ ([GROUND.building, GROUND.water, GROUND.house, GROUND.shed, GROUND.midrise, GROUND.container]));
export const isBuilding = (/** @type {number} */ k) => BLOCKING.has(k) && k !== GROUND.water;

/**
 * Zone definition: plain data parsed from a Tiled map. No rendering, no state.
 * The game rules that run on top of it live in escape.js.
 * Shops are decoration: a lot (tile rect, inclusive, sidewalk included) and the side its door faces.
 * @typedef {{ x0: number, y0: number, x1: number, y1: number }} Rect
 * @typedef {{ kind: string, x0: number, y0: number, x1: number, y1: number, facing: 'north' | 'south' | 'east' | 'west' }} Shop
 * @typedef {{ title: string, grid: Grid, ground: Uint8Array, spawn: Vec & { angle: number }, node: Vec, drones: { id: string, path: Vec[], loop: boolean }[], shops: Shop[], landmarks: Shop[], cranes: Vec[], ships: (Vec & { len: number })[], tunnels: Rect[], cover: Uint8Array, exit: Rect | null }} ZoneDef
 */

/**
 * Minimal subset of the Tiled JSON format we rely on.
 * @typedef {{ name?: string, type?: string, class?: string, x: number, y: number, width?: number, height?: number, polygon?: Vec[], polyline?: Vec[], properties?: { name: string, value: unknown }[] }} TiledObject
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
  // Optional "ground" layer; without it everything that isn't a wall is road.
  const groundLayer = map.layers.find((l) => l.name === 'ground' && l.type === 'tilelayer');
  const ground = Uint8Array.from(groundLayer?.data ?? grid.solid);
  if (ground.length !== grid.solid.length) errors.push('"ground" layer has the wrong size');
  ground.forEach((k, i) => {
    const blocks = BLOCKING.has(k);
    if (blocks !== Boolean(grid.solid[i])) errors.push(`tile ${i % map.width},${Math.floor(i / map.width)}: ground and walls disagree`);
  });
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

  const t = map.tilewidth;
  /** A building front: shops and landmarks, a lot plus the side it faces. @param {string} type @returns {Shop[]} */
  const fronts = (type) => objects.filter((o) => kind(o) === type).map((o) => {
    const facing = String(o.properties?.find((p) => p.name === 'facing')?.value ?? 'south');
    if (!['north', 'south', 'east', 'west'].includes(facing)) errors.push(`${type} "${o.name}" faces "${facing}"`);
    const x0 = Math.round(o.x / t), y0 = Math.round(o.y / t);
    return { kind: o.name || type, x0, y0, x1: x0 + Math.round((o.width ?? t) / t) - 1, y1: y0 + Math.round((o.height ?? t) / t) - 1, facing: /** @type {Shop['facing']} */ (facing) };
  });
  const shops = fronts('shop');
  const landmarks = fronts('landmark');

  if (!errors.length && !isReachable(grid, spawns[0], nodes[0])) errors.push('node is not reachable from spawn');
  if (errors.length) throw new Error(`invalid zone: ${errors.join('; ')}`);
  // Tunnels: covered stretches of road, as tile rects "x0,y0,x1,y1;...". Drones can't see under them.
  const tunnelProp = String(map.properties?.find((p) => p.name === 'tunnels')?.value ?? '');
  /** @type {Rect[]} */
  const tunnels = tunnelProp ? tunnelProp.split(';').map((r) => {
    const [x0, y0, x1, y1] = r.split(',').map(Number);
    return { x0, y0, x1, y1 };
  }) : [];
  const cover = new Uint8Array(grid.cols * grid.rows);
  for (const r of tunnels) {
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (grid.solid[y * grid.cols + x]) throw new Error(`Túnel sobre un muro en (${x}, ${y})`);
        cover[y * grid.cols + x] = 1;
      }
    }
  }
  // Port decoration, in tiles: crane positions on the quay and ships moored in the sea.
  const listProp = (/** @type {string} */ name) => String(map.properties?.find((p) => p.name === name)?.value ?? '').split(';').filter(Boolean).map((r) => r.split(',').map(Number));
  const cranes = listProp('cranes').map(([x, y]) => ({ x, y }));
  const ships = listProp('ships').map(([x, y, len]) => ({ x, y, len }));
  // Way out of the zone (tile rect), if it has one: drive off the map through it.
  const [exit = null] = listProp('exit').map(([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 }));
  const title = String(map.properties?.find((p) => p.name === 'title')?.value ?? 'Zona');
  const angleDeg = Number(spawns[0].properties?.find((p) => p.name === 'angle')?.value ?? 0);
  return { title, grid, ground, spawn: { x: spawns[0].x, y: spawns[0].y, angle: (angleDeg * Math.PI) / 180 }, node: { x: nodes[0].x, y: nodes[0].y }, drones, shops, landmarks, cranes, ships, tunnels, cover, exit };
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

/** Is this point (in pixels) under a tunnel roof? @param {ZoneDef} def @param {number} x @param {number} y */
export function isCovered(def, x, y) {
  const { cols, rows, tile } = def.grid;
  const tx = Math.floor(x / tile), ty = Math.floor(y / tile);
  return tx >= 0 && ty >= 0 && tx < cols && ty < rows && def.cover[ty * cols + tx] === 1;
}
