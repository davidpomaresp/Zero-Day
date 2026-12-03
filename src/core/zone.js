// @ts-check
import { createGrid, isSolidAt, hasLineOfSight } from './grid.js';
import { createCar, updateCar } from './car.js';
import { createDrone, updateDrone, resetDrone, hitDrone } from './drone.js';
import { createWeapon, updateTrigger, updateBolts } from './weapon.js';
import { createAlert, raiseAlert, coolAlert, droneBoost, alertLevel, ALERT } from './alert.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./grid.js').Vec} Vec */

const NODE_RADIUS = 24;

/**
 * Zone definition: plain data parsed from a Tiled map. No Phaser, no state.
 * @typedef {{ title: string, grid: Grid, spawn: Vec & { angle: number }, node: Vec, drones: { id: string, path: Vec[], loop: boolean }[] }} ZoneDef
 *
 * One run: drive from the garage to the node, hack it, bring the data back.
 * Getting caught on the way back loses the data: the raid has to be redone.
 * @typedef {'toNode' | 'returning' | 'done'} RunPhase
 * @typedef {{
 *   def: ZoneDef, car: import('./car.js').Car, drones: import('./drone.js').Drone[],
 *   weapon: import('./weapon.js').Weapon, alert: import('./alert.js').Alert,
 *   phase: RunPhase, timesCaught: number, time: number
 * }} Zone
 *
 * @typedef {{ type: 'alarm' | 'lost' | 'caught' | 'downed' | 'rebooted' | 'hit', by: string }
 *   | { type: 'crash', speed: number } | { type: 'shot' } | { type: 'alertLevel', level: number }
 *   | { type: 'nodeHacked' } | { type: 'delivered' }} ZoneEvent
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

/**
 * @param {ZoneDef} def
 * @param {number} alert starting alert, carried over between runs (AXIOM remembers)
 * @returns {Zone}
 */
export function createZone(def, alert = 0) {
  return {
    def,
    car: createCar(def.spawn.x, def.spawn.y, def.spawn.angle),
    drones: def.drones.map((d) => createDrone(d.id, d.path, d.loop)),
    weapon: createWeapon(),
    alert: createAlert(alert),
    phase: 'toNode',
    timesCaught: 0,
    time: 0,
  };
}

/** Drones currently chasing you. */
export function heat(/** @type {Zone} */ z) {
  return z.drones.filter((d) => d.state === 'chase').length;
}

/** @param {Zone} z @param {Vec} p */
const near = (z, p) => Math.hypot(z.car.x - p.x, z.car.y - p.y) <= NODE_RADIUS;

/**
 * Advances the zone by one fixed step.
 * @param {Zone} z mutated
 * @param {import('./car.js').Controls} ctl
 * @param {number} dt
 * @returns {ZoneEvent[]}
 */
export function stepZone(z, ctl, dt) {
  /** @type {ZoneEvent[]} */
  const events = [];
  if (z.phase === 'done') return events;
  z.time += dt;

  const levelBefore = alertLevel(z.alert);
  const impact = updateCar(z.car, ctl, z.def.grid, dt);
  if (impact > 60) events.push({ type: 'crash', speed: impact });

  if (updateTrigger(z.weapon, z.car, Boolean(ctl.fire), dt)) events.push({ type: 'shot' });
  for (const d of updateBolts(z.weapon, z.def.grid, z.drones, (d) => d.state !== 'downed', dt)) {
    events.push({ type: 'hit', by: d.id });
    const e = hitDrone(d, z.car);
    if (e) events.push({ type: e, by: d.id });
  }

  const boost = droneBoost(z.alert);
  let caught = false;
  for (const d of z.drones) {
    const e = updateDrone(d, z.car, z.def.grid, dt, boost);
    if (e) events.push({ type: e, by: d.id });
    if (e === 'caught') caught = true;
  }

  for (const e of events) {
    if (e.type === 'alarm') raiseAlert(z.alert, ALERT.alarm);
    if (e.type === 'downed') raiseAlert(z.alert, ALERT.downed);
  }
  coolAlert(z.alert, heat(z) > 0, dt);
  const levelAfter = alertLevel(z.alert);
  if (levelAfter !== levelBefore) events.push({ type: 'alertLevel', level: levelAfter });

  if (caught) {
    // Towed back to the garage. Whatever you were carrying is gone; the alert stays.
    z.timesCaught++;
    z.phase = 'toNode';
    z.car = createCar(z.def.spawn.x, z.def.spawn.y, z.def.spawn.angle);
    z.weapon = createWeapon();
    z.drones.forEach(resetDrone);
    return events;
  }

  if (z.phase === 'toNode' && near(z, z.def.node)) {
    z.phase = 'returning';
    events.push({ type: 'nodeHacked' });
  } else if (z.phase === 'returning' && near(z, z.def.spawn) && heat(z) === 0) {
    // You can't lead the police home: lose them first.
    z.phase = 'done';
    events.push({ type: 'delivered' });
  }
  return events;
}
