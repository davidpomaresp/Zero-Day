// @ts-check
import { GROUND } from './zone.js';
import { createCar, updateCar } from './car.js';

/** @typedef {import('./zone.js').ZoneDef} ZoneDef */
/** @typedef {import('./car.js').Car} Car */

/**
 * City life: civilian cars that keep to their lane, and robot pedestrians on
 * the pavements. Both move tile to tile along tile centres; only when something
 * hits them do they switch to real physics.
 */
export const TRAFFIC = Object.freeze({
  cars: 18,
  walkers: 70,
  spawnNear: 10,      // tiles: cars never pop up right next to you...
  spawnFar: 26,       // ...nor too far to matter
  walkerNear: 5,      // robots are small: they can appear closer
  despawn: 34,
  carSpeed: [110, 170],
  walkSpeed: [22, 40],
  turnChance: 0.25,   // at a junction, chance to leave the straight line
  lookAhead: 46,      // px: brake for anything closer than this in front
  stuckTime: 3,       // a car blocked this long gives up and disappears
  wreckTime: 4,
  dodgeRange: 70,
  dodgeSpeed: 150,
  dodgeMaxCar: 230,   // faster than this and robots can't jump out of the way in time
  hitRadius: 14,
  downTime: 3,
});

/** Directions: 0 east, 1 south, 2 west, 3 north. */
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/**
 * Lane rules worked out once from the map. Right-hand traffic: on a road
 * running east-west, the southern lanes go east and the northern ones go west.
 * The middle lane of an odd-width road is left empty, so traffic never meets head on.
 * @typedef {{ cols: number, rows: number, tile: number, laneH: Int8Array, laneV: Int8Array, walk: Uint8Array, road: Uint8Array }} TrafficMap
 * laneH: +1 east only, -1 west only, 2 either (junction), 0 no cars. Same for laneV with south/north.
 */

/** @param {ZoneDef} def @returns {TrafficMap} */
export function createTrafficMap(def) {
  const { cols, rows, tile } = def.grid;
  const isRoad = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < cols && y < rows && def.ground[y * cols + x] === GROUND.road;
  const road = new Uint8Array(cols * rows);
  const walk = new Uint8Array(cols * rows);
  const laneH = new Int8Array(cols * rows);
  const laneV = new Int8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const k = def.ground[i];
      walk[i] = k === GROUND.sidewalk || k === GROUND.plaza ? 1 : 0;
      if (!isRoad(x, y)) continue;
      road[i] = 1;
      let up = 0, down = 0, left = 0, right = 0;
      while (isRoad(x, y - up - 1)) up++;
      while (isRoad(x, y + down + 1)) down++;
      while (isRoad(x - left - 1, y)) left++;
      while (isRoad(x + right + 1, y)) right++;
      const wy = up + down + 1, wx = left + right + 1;
      // A road is at most 12 tiles across. Wider than that both ways means a junction: anything goes.
      const MAX = 12;
      const junction = wx > MAX && wy > MAX;
      laneH[i] = junction ? 2 : wy > MAX || wy < 2 ? 0 : up < Math.floor(wy / 2) ? -1 : up >= Math.ceil(wy / 2) ? 1 : 0;
      laneV[i] = junction ? 2 : wx > MAX || wx < 2 ? 0 : left < Math.floor(wx / 2) ? 1 : left >= Math.ceil(wx / 2) ? -1 : 0;
    }
  }
  return { cols, rows, tile, laneH, laneV, walk, road };
}

/** Can a car enter tile i heading in direction d? */
function carMay(/** @type {TrafficMap} */ m, /** @type {number} */ i, /** @type {number} */ d) {
  if (!m.road[i]) return false;
  const lane = d % 2 === 0 ? m.laneH[i] : m.laneV[i];
  const sign = d === 0 || d === 1 ? 1 : -1;
  return lane === 2 || lane === sign;
}

/**
 * @typedef {'drive' | 'flung' | 'wreck'} CivState
 * @typedef {{ id: string, car: Car, dir: number, speed: number, cruise: number, state: CivState, timer: number, look: number, next: number,
 *   ride: 'scooter' | 'bike' | null, z: number, vz: number, spin: number }} Civ
 *   ride: a robot on two wheels instead of a car (a quarter of the traffic); z/vz/spin: in the air after a hit
 *   next: index of the tile it is heading for; look: seed for the renderer (model, colour)
 * @typedef {'walk' | 'dodge' | 'flung' | 'down'} WalkerState
 * @typedef {{ id: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, dir: number, speed: number, state: WalkerState, timer: number, look: number, next: number, spin: number }} Walker
 */

/** @param {TrafficMap} m @param {number} i */
const centre = (m, i) => {
  const cx = i % m.cols;
  return { x: (cx + 0.5) * m.tile, y: ((i - cx) / m.cols + 0.5) * m.tile };
};

/**
 * Next tile for something standing on tile i and facing d. Prefers going straight.
 * @param {TrafficMap} m
 * @param {number} i
 * @param {number} d
 * @param {(i: number, d: number) => boolean} may
 * @param {() => number} rnd
 * @returns {number} new direction, or -1 when it's a dead end
 */
function chooseDir(m, i, d, may, rnd) {
  const cx = i % m.cols, cy = (i - cx) / m.cols;
  /** @type {number[]} */
  const options = [];
  for (const nd of [d, (d + 1) % 4, (d + 3) % 4]) {
    const nx = cx + DX[nd], ny = cy + DY[nd];
    if (nx < 0 || ny < 0 || nx >= m.cols || ny >= m.rows) continue;
    if (may(ny * m.cols + nx, nd)) options.push(nd);
  }
  if (!options.length) return -1;
  if (options[0] === d && (options.length === 1 || rnd() > TRAFFIC.turnChance)) return d;
  const turns = options.filter((o) => o !== d);
  return turns.length ? turns[Math.floor(rnd() * turns.length)] : options[0];
}

/**
 * Picks a spawn tile in the ring around the player, away from everything else.
 * @param {TrafficMap} m
 * @param {{ x: number, y: number }} player
 * @param {(i: number) => boolean} ok
 * @param {() => number} rnd
 * @param {{ x: number, y: number }[]} others
 * @param {number} [near] minimum distance in tiles
 */
export function spawnTile(m, player, ok, rnd, others, near = TRAFFIC.spawnNear) {
  for (let tries = 0; tries < 30; tries++) {
    const a = rnd() * Math.PI * 2;
    const r = (near + rnd() * (TRAFFIC.spawnFar - near)) * m.tile;
    const cx = Math.floor((player.x + Math.cos(a) * r) / m.tile);
    const cy = Math.floor((player.y + Math.sin(a) * r) / m.tile);
    if (cx < 0 || cy < 0 || cx >= m.cols || cy >= m.rows) continue;
    const i = cy * m.cols + cx;
    if (!ok(i)) continue;
    const c = centre(m, i);
    if (others.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < m.tile * 2)) continue;
    return i;
  }
  return -1;
}

/** A quarter of the traffic rides scooters and bikes, picked from the same seed the renderer uses. @param {number} look */
export const civRide = (look) => (look % 4 !== 0 ? null : look % 20 < 12 ? 'bike' : 'scooter');

/** @param {TrafficMap} m @param {number} i @param {string} id @param {() => number} rnd @returns {Civ | null} */
export function createCiv(m, i, id, rnd) {
  const dirs = [0, 1, 2, 3].filter((d) => carMay(m, i, d) && (d % 2 === 0 ? m.laneH[i] !== 2 : m.laneV[i] !== 2));
  if (!dirs.length) return null;
  const dir = dirs[Math.floor(rnd() * dirs.length)];
  const c = centre(m, i);
  const cruise = TRAFFIC.carSpeed[0] + rnd() * (TRAFFIC.carSpeed[1] - TRAFFIC.carSpeed[0]);
  const look = Math.floor(rnd() * 1e6);
  return { id, car: createCar(c.x, c.y, (dir * Math.PI) / 2), dir, speed: cruise * 0.5, cruise, state: 'drive', timer: 0, look, next: i, ride: civRide(look), z: 0, vz: 0, spin: 0 };
}

/** @param {TrafficMap} m @param {number} i @param {string} id @param {() => number} rnd @returns {Walker} */
export function createWalker(m, i, id, rnd) {
  const c = centre(m, i);
  return {
    id, x: c.x, y: c.y, z: 0, vx: 0, vy: 0, vz: 0, dir: Math.floor(rnd() * 4),
    speed: TRAFFIC.walkSpeed[0] + rnd() * (TRAFFIC.walkSpeed[1] - TRAFFIC.walkSpeed[0]),
    state: 'walk', timer: 0, look: Math.floor(rnd() * 1e6), next: i, spin: 0,
  };
}

/**
 * Moves a civilian car one step.
 * @param {Civ} v mutated
 * @param {TrafficMap} m
 * @param {import('./grid.js').Grid} grid
 * @param {{ x: number, y: number }[]} obstacles everything it should brake for
 * @param {() => number} rnd
 * @param {number} dt
 * @returns {boolean} false when it should be removed
 */
export function updateCiv(v, m, grid, obstacles, rnd, dt) {
  const c = v.car;
  if (v.state === 'flung') {
    // Scooter and rider through the air, then a bounce or two down the road.
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    v.z += v.vz * dt;
    v.vz -= 900 * dt;
    v.spin += 12 * dt;
    if (v.z <= 0) {
      v.z = 0;
      if (Math.abs(v.vz) > 120) {
        v.vz = -v.vz * 0.35;
        c.vx *= 0.5;
        c.vy *= 0.5;
      } else {
        v.state = 'wreck';
        v.timer = TRAFFIC.wreckTime;
      }
    }
    return true;
  }
  if (v.state === 'wreck') {
    updateCar(c, { throttle: 0, steer: 0, handbrake: true }, grid, dt);
    v.timer -= dt;
    return v.timer > 0;
  }
  // Brake for anything just ahead in its lane.
  const fx = DX[v.dir], fy = DY[v.dir];
  const blocked = obstacles.some((o) => {
    if (o === c) return false;
    const ax = o.x - c.x, ay = o.y - c.y;
    const along = ax * fx + ay * fy;
    return along > 0 && along < TRAFFIC.lookAhead && Math.abs(ax * -fy + ay * fx) < 14;
  });
  v.speed = blocked ? Math.max(0, v.speed - 600 * dt) : Math.min(v.cruise, v.speed + 120 * dt);
  v.timer = blocked && v.speed === 0 ? v.timer + dt : 0;
  if (v.timer > TRAFFIC.stuckTime) return false;

  const target = centre(m, v.next);
  const dist = (target.x - c.x) * fx + (target.y - c.y) * fy;
  let step = v.speed * dt;
  if (step >= dist) {
    // Reached the tile centre: snap to it and decide where to go next.
    c.x = target.x;
    c.y = target.y;
    step -= Math.max(0, dist);
    const nd = chooseDir(m, v.next, v.dir, (i, d) => carMay(m, i, d), rnd);
    if (nd < 0) return false;
    v.dir = nd;
    v.next += DX[nd] + DY[nd] * m.cols;
  }
  c.x += DX[v.dir] * step;
  c.y += DY[v.dir] * step;
  // Ease the heading round corners instead of snapping it.
  const want = (v.dir * Math.PI) / 2;
  let diff = want - c.angle;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  c.angle += diff * Math.min(1, dt * 10);
  c.vx = DX[v.dir] * v.speed;
  c.vy = DY[v.dir] * v.speed;
  return true;
}

/**
 * Sends a scooter or bike flying, rider and all.
 * @param {Civ} v @param {{ x: number, y: number, vx: number, vy: number }} by
 */
export function flingCiv(v, by) {
  const c = v.car;
  const dx = c.x - by.x, dy = c.y - by.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = Math.hypot(by.vx, by.vy);
  v.state = 'flung';
  c.vx = by.vx * 0.9 + (dx / d) * 90;
  c.vy = by.vy * 0.9 + (dy / d) * 90;
  v.vz = 200 + speed * 0.9;
}

/** Turns a civilian car into a sliding wreck after a crash. */
export function wreckCiv(/** @type {Civ} */ v) {
  if (v.state === 'wreck') return;
  v.state = 'wreck';
  v.timer = TRAFFIC.wreckTime;
}

/**
 * Moves a pedestrian one step and checks the car bearing down on it.
 * @param {Walker} w mutated
 * @param {TrafficMap} m
 * @param {Car} car the player
 * @param {() => number} rnd
 * @param {number} dt
 * @returns {'hit' | 'dodged' | 'gone' | null}
 */
export function updateWalker(w, m, car, rnd, dt) {
  if (w.state === 'flung') {
    // Ballistic, with a bounce: comedy, not gore.
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    w.z += w.vz * dt;
    w.vz -= 900 * dt;
    w.spin += 14 * dt;
    if (w.z <= 0) {
      w.z = 0;
      if (Math.abs(w.vz) > 120) {
        w.vz = -w.vz * 0.35;
        w.vx *= 0.5;
        w.vy *= 0.5;
      } else {
        w.state = 'down';
        w.timer = TRAFFIC.downTime;
      }
    }
    return null;
  }
  if (w.state === 'down') {
    w.timer -= dt;
    return w.timer > 0 ? null : 'gone';
  }

  const speed = Math.hypot(car.vx, car.vy);
  const dx = w.x - car.x, dy = w.y - car.y;
  const d = Math.hypot(dx, dy);
  if (d < TRAFFIC.hitRadius + car.half && speed > 40) {
    w.state = 'flung';
    w.vx = car.vx * 0.9 + (dx / (d || 1)) * 80;
    w.vy = car.vy * 0.9 + (dy / (d || 1)) * 80;
    w.vz = 180 + speed * 0.9;
    return 'hit';
  }

  if (w.state === 'dodge') {
    w.x += w.vx * dt;
    w.y += w.vy * dt;
    w.timer -= dt;
    if (w.timer <= 0) w.state = 'walk';
    return null;
  }

  // Car coming straight at me? Jump aside, if there's still time.
  const closing = -(car.vx * -dx + car.vy * -dy) / (d || 1);
  if (d < TRAFFIC.dodgeRange && speed > 60 && closing < -40 && speed < TRAFFIC.dodgeMaxCar && rnd() < 0.2) {
    // Jump perpendicular to the car's path, on whichever side I already am.
    const px = -car.vy / speed, py = car.vx / speed;
    const side = dx * px + dy * py >= 0 ? 1 : -1;
    w.vx = px * side * TRAFFIC.dodgeSpeed;
    w.vy = py * side * TRAFFIC.dodgeSpeed;
    w.state = 'dodge';
    w.timer = 0.35;
    return 'dodged';
  }

  // Stroll along the pavement, back towards a tile centre after a dodge.
  const target = centre(m, w.next);
  const tx = target.x - w.x, ty = target.y - w.y;
  const td = Math.hypot(tx, ty);
  const step = w.speed * dt;
  if (td <= step) {
    w.x = target.x;
    w.y = target.y;
    const nd = chooseDir(m, w.next, w.dir, (i) => m.walk[i] === 1, rnd);
    const back = (w.dir + 2) % 4;
    w.dir = nd >= 0 ? nd : back;
    const ni = w.next + DX[w.dir] + DY[w.dir] * m.cols;
    if (m.walk[ni]) w.next = ni;
  } else {
    w.x += (tx / td) * step;
    w.y += (ty / td) * step;
  }
  return null;
}
