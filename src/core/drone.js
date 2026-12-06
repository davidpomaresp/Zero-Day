// @ts-check
import { hasLineOfSight, castRay } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./grid.js').Vec} Vec */

/**
 * Police drones fly over buildings, but buildings still block their view.
 * They are slower than the car at full speed: you escape by driving well, not by hiding forever.
 */
export const DRONE = Object.freeze({
  speed: 70,
  chaseSpeed: 215,     // car top speed is 300: crash or brake too much and they catch up
  turnSpeed: 3.2,
  range: 190,
  fov: Math.PI * 0.42,
  chaseRange: 260,     // once chasing, it tracks you all around, not just in front
  fillMin: 0.9,
  fillMax: 3.0,
  decay: 0.6,
  loseTime: 2.5,       // seconds without seeing you before giving up
  catchRadius: 34,
  catchTime: 0.8,      // seconds glued to you before you're caught
  hp: 3,
  downTime: 6,         // seconds knocked out before it reboots
});

/**
 * patrol -> suspicious (meter filling) -> chase (alarm!) -> lost sight long enough -> patrol
 * suspicious -> patrol if the meter drains first.
 * Any state -> downed (shot 3 times) -> patrol when it reboots.
 * @typedef {'patrol' | 'suspicious' | 'chase' | 'downed'} DroneState
 * @typedef {'alarm' | 'lost' | 'caught' | 'downed' | 'rebooted'} DroneEvent
 * @typedef {{
 *   id: string, x: number, y: number, facing: number,
 *   path: Vec[], loop: boolean, target: number, dir: 1 | -1,
 *   state: DroneState, suspicion: number, lastSeen: Vec | null, unseenFor: number, glued: number,
 *   hp: number, downFor: number
 * }} Drone
 */

/**
 * @param {string} id
 * @param {Vec[]} path world-space waypoints, path[0] is the start
 * @param {boolean} loop closed polygon (true) or ping-pong polyline (false)
 * @returns {Drone}
 */
export function createDrone(id, path, loop) {
  if (path.length < 2) throw new Error(`drone ${id} needs at least 2 waypoints`);
  const facing = Math.atan2(path[1].y - path[0].y, path[1].x - path[0].x);
  return { id, x: path[0].x, y: path[0].y, facing, path, loop, target: 1, dir: 1, state: 'patrol', suspicion: 0, lastSeen: null, unseenFor: 0, glued: 0, hp: DRONE.hp, downFor: 0 };
}

/** Wraps an angle into (-PI, PI]. */
export function wrapAngle(/** @type {number} */ a) {
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

function turnToward(/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ maxStep) {
  const diff = wrapAngle(to - from);
  if (Math.abs(diff) <= maxStep) return to;
  return wrapAngle(from + Math.sign(diff) * maxStep);
}

/**
 * Single source of truth for "can this drone see that point".
 * @param {Drone} d
 * @param {Vec} p
 * @param {Grid} grid
 * @param {number} boost alert multiplier (1 = calm city)
 */
export function canSee(d, p, grid, boost = 1) {
  if (d.state === 'downed') return false;
  const dx = p.x - d.x;
  const dy = p.y - d.y;
  const dist = Math.hypot(dx, dy);
  if (d.state === 'chase') {
    if (dist > DRONE.chaseRange * boost) return false;
  } else {
    if (dist > DRONE.range * boost) return false;
    if (dist > 0 && Math.abs(wrapAngle(Math.atan2(dy, dx) - d.facing)) > DRONE.fov / 2) return false;
  }
  return hasLineOfSight(grid, d, p);
}

/**
 * Vision cone clipped by buildings, for drawing only.
 * @param {Drone} d
 * @param {Grid} grid
 * @returns {Vec[]} first point is the drone itself
 */
export function visionPolygon(d, grid, boost = 1, rays = 28) {
  /** @type {Vec[]} */
  const pts = [{ x: d.x, y: d.y }];
  for (let i = 0; i <= rays; i++) {
    const a = d.facing - DRONE.fov / 2 + (DRONE.fov * i) / rays;
    const r = castRay(grid, d.x, d.y, a, DRONE.range * boost);
    pts.push({ x: d.x + Math.cos(a) * r, y: d.y + Math.sin(a) * r });
  }
  return pts;
}

/** Flies straight to a point. Returns true when there. */
function flyTo(/** @type {Drone} */ d, /** @type {Vec} */ t, /** @type {number} */ speed, /** @type {number} */ dt) {
  const dx = t.x - d.x;
  const dy = t.y - d.y;
  const dist = Math.hypot(dx, dy);
  const step = speed * dt;
  if (dist <= step) {
    d.x = t.x;
    d.y = t.y;
    return true;
  }
  d.x += (dx / dist) * step;
  d.y += (dy / dist) * step;
  return false;
}

/** @param {Drone} d @param {number} dt */
function followPath(d, dt) {
  const t = d.path[d.target];
  const want = Math.atan2(t.y - d.y, t.x - d.x);
  d.facing = turnToward(d.facing, want, DRONE.turnSpeed * dt);
  // Only move once roughly facing the next leg: the cone always shows where it's going.
  if (Math.abs(wrapAngle(want - d.facing)) > 0.35) return;
  if (!flyTo(d, t, DRONE.speed, dt)) return;
  if (d.loop) {
    d.target = (d.target + 1) % d.path.length;
  } else {
    if (d.target + d.dir < 0 || d.target + d.dir >= d.path.length) d.dir = /** @type {1|-1} */ (-d.dir);
    d.target += d.dir;
  }
}

/**
 * @param {Drone} d mutated
 * @param {Vec} car
 * @param {Grid} grid
 * @param {number} dt
 * @param {number} boost alert multiplier (1 = calm city)
 * @param {boolean} [hidden] the car is under a roof, out of sight from above
 * @param {boolean} hidden the car is under a roof, out of sight from above
 * @returns {DroneEvent | null}
 */
export function updateDrone(d, car, grid, dt, boost = 1, hidden = false) {
  if (d.state === 'downed') {
    d.downFor -= dt;
    if (d.downFor > 0) return null;
    d.state = 'patrol';
    d.hp = DRONE.hp;
    d.suspicion = 0;
    return 'rebooted';
  }
  const sees = !hidden && canSee(d, car, grid, boost);

  if (d.state === 'chase') {
    if (sees) {
      d.lastSeen = { x: car.x, y: car.y };
      d.unseenFor = 0;
    } else {
      d.unseenFor += dt;
    }
    const goal = sees ? car : d.lastSeen ?? car;
    d.facing = turnToward(d.facing, Math.atan2(goal.y - d.y, goal.x - d.x), DRONE.turnSpeed * 2 * dt);
    flyTo(d, goal, DRONE.chaseSpeed * boost, dt);

    const close = sees && Math.hypot(car.x - d.x, car.y - d.y) <= DRONE.catchRadius;
    d.glued = close ? d.glued + dt : Math.max(0, d.glued - dt);
    if (d.glued >= DRONE.catchTime) return 'caught';

    if (d.unseenFor >= DRONE.loseTime) {
      d.state = 'patrol';
      d.suspicion = 0;
      d.lastSeen = null;
      d.glued = 0;
      return 'lost';
    }
    return null;
  }

  if (sees) {
    const dist = Math.hypot(car.x - d.x, car.y - d.y);
    const closeness = Math.max(0, 1 - dist / (DRONE.range * boost));
    d.suspicion += (DRONE.fillMin + (DRONE.fillMax - DRONE.fillMin) * closeness) * boost * dt;
    d.state = 'suspicious';
    d.facing = turnToward(d.facing, Math.atan2(car.y - d.y, car.x - d.x), DRONE.turnSpeed * 1.5 * dt);
    if (d.suspicion >= 1) {
      d.suspicion = 1;
      d.state = 'chase';
      d.lastSeen = { x: car.x, y: car.y };
      d.unseenFor = 0;
      return 'alarm';
    }
    return null;
  }

  d.suspicion = Math.max(0, d.suspicion - DRONE.decay * dt);
  if (d.state === 'suspicious') {
    if (d.suspicion === 0) d.state = 'patrol';
    return null;
  }
  followPath(d, dt);
  return null;
}

/**
 * A bolt hit the drone. A calm drone that gets shot knows exactly where you are.
 * @param {Drone} d mutated
 * @param {Vec} car
 * @returns {DroneEvent | null}
 */
export function hitDrone(d, car) {
  if (d.state === 'downed') return null;
  d.hp--;
  if (d.hp <= 0) {
    d.state = 'downed';
    d.downFor = DRONE.downTime;
    d.glued = 0;
    d.lastSeen = null;
    return 'downed';
  }
  if (d.state !== 'chase') {
    d.state = 'chase';
    d.suspicion = 1;
    d.lastSeen = { x: car.x, y: car.y };
    d.unseenFor = 0;
    return 'alarm';
  }
  return null;
}

/** Back to the start of its route, calm. */
export function resetDrone(/** @type {Drone} */ d) {
  Object.assign(d, createDrone(d.id, d.path, d.loop));
}
