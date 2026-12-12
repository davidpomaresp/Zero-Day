// @ts-check
import { hasLineOfSight, isSolidAt } from './grid.js';
import { downhill } from './flow.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./car.js').Car} Car */

/**
 * AXIOM robot police on foot. From three stars up they set up roadblocks ahead of you:
 * a few troopers standing on the road, shooting energy bolts. Run them over and
 * they fly like any robot, but that heats things up; one shot of yours drops them.
 */
export const TROOPER = Object.freeze({
  max: [0, 0, 0, 2, 3, 3],     // on the street at once, by wanted level
  squad: [0, 0, 0, 2, 2, 3],   // per roadblock
  every: [0, 0, 0, 30, 24, 20], // seconds between roadblocks: now and then, not round every corner  // seconds between roadblocks
  ahead: [9, 16],              // tiles of road between you and a new roadblock
  range: 280,                  // px they can shoot from
  aimTime: 0.6,                // they hold aim this long before the first shot
  cooldown: [1.6, 1.3, 1.1],   // between shots, per trooper, by level 2..4+ (index clamps)
  shotSpeed: 420,
  shotLife: 0.9,
  shotDamage: 4,
  hitRadius: 14,
  walkSpeed: 34,
  downTime: 5,
  despawn: 36,                 // tiles
  heatRunOver: 4,
  score: 150,
});

/**
 * Troopers that ride in to meet you instead of waiting on foot. E-scooters show up
 * from two stars and only tail you until three stars; cyber-bikes from four stars are
 * nearly as fast as your car and shoot on the move.
 */
export const RIDER = Object.freeze({
  max: [0, 0, 1, 2, 2, 3],
  every: [0, 0, 14, 11, 9, 8],
  bikeShare: [0, 0, 0, 0, 0.5, 0.6],
  spawn: [10, 16],             // tiles away, behind you if possible
  scooter: { top: 175, accel: 140, turn: 4.2, range: 160, cooldown: 2 },
  bike: { top: 285, accel: 260, turn: 3, range: 230, cooldown: 1.3 },
  flank: 34,                   // px to the side of you they try to ride at
});

/**
 * @typedef {'foot' | 'scooter' | 'bike'} Ride
 * @typedef {{ id: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, facing: number,
 *   state: 'guard' | 'flung' | 'down', aim: number, cooldown: number, timer: number, spin: number,
 *   ride: Ride, speed: number, walk: number }} Trooper
 * @typedef {{ x: number, y: number, vx: number, vy: number, life: number }} Shot
 */

/** @param {string} id @param {number} x @param {number} y @param {number} facing @param {Ride} [ride] @returns {Trooper} */
export function createTrooper(id, x, y, facing, ride = 'foot') {
  return { id, x, y, z: 0, vx: 0, vy: 0, vz: 0, facing, state: 'guard', aim: 0, cooldown: 0, timer: 0, spin: 0, ride, speed: 0, walk: 0 };
}

/**
 * A road tile some way off, preferably behind you, for a rider to come in from.
 * @param {{ dist: Int32Array | number[] }} field @param {Grid} grid @param {Car} car @param {() => number} rnd
 */
export function riderSpot(field, grid, car, rnd) {
  const hx = Math.cos(car.angle), hy = Math.sin(car.angle);
  /** @type {number[]} */
  const behind = [];
  /** @type {number[]} */
  const any = [];
  for (let i = 0; i < field.dist.length; i++) {
    const d = field.dist[i];
    if (d < RIDER.spawn[0] || d > RIDER.spawn[1]) continue;
    const cx = i % grid.cols, cy = (i - cx) / grid.cols;
    const dx = (cx + 0.5) * grid.tile - car.x, dy = (cy + 0.5) * grid.tile - car.y;
    any.push(i);
    if ((dx * hx + dy * hy) / Math.hypot(dx, dy) < -0.3) behind.push(i);
  }
  const pool = behind.length ? behind : any;
  if (!pool.length) return null;
  const i = pool[Math.floor(rnd() * pool.length)];
  const cx = i % grid.cols;
  return { x: (cx + 0.5) * grid.tile, y: ((i - cx) / grid.cols + 0.5) * grid.tile };
}

/**
 * Picks a road tile ahead of the car, along the way it's driving, for a roadblock.
 * @param {{ dist: Int32Array | number[] }} field distance in tiles from the car
 * @param {Grid} grid
 * @param {Car} car
 * @param {() => number} rnd
 * @returns {{ x: number, y: number } | null} centre of the tile in px
 */
export function roadblockSpot(field, grid, car, rnd) {
  const speed = Math.hypot(car.vx, car.vy);
  const hx = speed > 30 ? car.vx / speed : Math.cos(car.angle);
  const hy = speed > 30 ? car.vy / speed : Math.sin(car.angle);
  /** @type {number[]} */
  const options = [];
  for (let i = 0; i < field.dist.length; i++) {
    const d = field.dist[i];
    if (d < TROOPER.ahead[0] || d > TROOPER.ahead[1]) continue;
    const cx = i % grid.cols, cy = (i - cx) / grid.cols;
    const x = (cx + 0.5) * grid.tile, y = (cy + 0.5) * grid.tile;
    const dx = x - car.x, dy = y - car.y;
    // Mostly in front: within about 35 degrees of where you're heading.
    if ((dx * hx + dy * hy) / Math.hypot(dx, dy) > 0.82) options.push(i);
  }
  if (!options.length) return null;
  const i = options[Math.floor(rnd() * options.length)];
  const cx = i % grid.cols;
  return { x: (cx + 0.5) * grid.tile, y: ((i - cx) / grid.cols + 0.5) * grid.tile };
}

/**
 * One trooper's step. Guards turn to you, take aim and fire when they can see you.
 * @param {Trooper} t mutated
 * @param {Car} car
 * @param {Grid} grid
 * @param {boolean} hidden you're under a roof they can't see into (they still see you inside a tunnel if they're in it too)
 * @param {number} level wanted level
 * @param {Shot[]} shots mutated: new bolts are pushed here
 * @param {number} dt
 * @param {import('./flow.js').Field | null} [field] distance field to the car, riders follow it
 * @returns {'hit' | 'shot' | 'gone' | null}
 */
export function updateTrooper(t, car, grid, hidden, level, shots, dt, field = null) {
  if (t.state === 'flung') {
    t.x += t.vx * dt;
    t.y += t.vy * dt;
    t.z += t.vz * dt;
    t.vz -= 900 * dt;
    t.spin += 14 * dt;
    if (t.z <= 0) {
      t.z = 0;
      if (Math.abs(t.vz) > 120) {
        t.vz = -t.vz * 0.35;
        t.vx *= 0.5;
        t.vy *= 0.5;
      } else {
        t.state = 'down';
        t.timer = TROOPER.downTime;
      }
    }
    return null;
  }
  if (t.state === 'down') {
    t.timer -= dt;
    return t.timer > 0 ? null : 'gone';
  }

  const dx = car.x - t.x, dy = car.y - t.y;
  const d = Math.hypot(dx, dy);
  const speed = Math.hypot(car.vx, car.vy);
  if (d < TROOPER.hitRadius + car.half && speed > 40) {
    knock(t, car);
    return 'hit';
  }
  t.cooldown = Math.max(0, t.cooldown - dt);
  if (t.ride !== 'foot') return ride(t, car, grid, hidden, level, shots, dt, field);
  t.facing = Math.atan2(dy, dx);
  const sees = !hidden && d < TROOPER.range && hasLineOfSight(grid, t, car);
  if (!sees) {
    t.aim = 0;
    // Close in on foot, slowly, while you're out of sight but near.
    if (d < TROOPER.range * 2 && d > 40) {
      const nx = t.x + (dx / d) * TROOPER.walkSpeed * dt, ny = t.y + (dy / d) * TROOPER.walkSpeed * dt;
      if (!isSolidAt(grid, nx, ny)) {
        t.walk += Math.hypot(nx - t.x, ny - t.y);
        t.x = nx;
        t.y = ny;
      }
    }
    return null;
  }
  t.aim += dt;
  if (t.aim < TROOPER.aimTime || t.cooldown > 0) return null;
  // Lead the target a little: aim where the car will be when the bolt gets there.
  const lead = (d / TROOPER.shotSpeed) * 0.7;
  const ax = car.x + car.vx * lead - t.x, ay = car.y + car.vy * lead - t.y;
  const al = Math.hypot(ax, ay) || 1;
  shots.push({ x: t.x, y: t.y, vx: (ax / al) * TROOPER.shotSpeed, vy: (ay / al) * TROOPER.shotSpeed, life: TROOPER.shotLife });
  t.cooldown = TROOPER.cooldown[Math.min(TROOPER.cooldown.length - 1, Math.max(0, level - 2))];
  return 'shot';
}

/**
 * A rider's step: follow the streets to you, then sit off your flank and shoot.
 * @param {Trooper} t @param {Car} car @param {Grid} grid @param {boolean} hidden @param {number} level
 * @param {Shot[]} shots @param {number} dt @param {import('./flow.js').Field | null} field
 * @returns {'shot' | null}
 */
function ride(t, car, grid, hidden, level, shots, dt, field) {
  const k = t.ride === 'bike' ? RIDER.bike : RIDER.scooter;
  const dx = car.x - t.x, dy = car.y - t.y;
  const d = Math.hypot(dx, dy);
  const sees = !hidden && d < k.range * 1.4 && hasLineOfSight(grid, t, car);
  const carSpeed = Math.hypot(car.vx, car.vy);
  /** @type {{ x: number, y: number } | null} */
  let goal;
  if (sees) {
    // Off to one side of you and a little ahead, so they're not just a bump on your bumper.
    const a = carSpeed > 30 ? Math.atan2(car.vy, car.vx) : car.angle;
    const side = t.id.charCodeAt(t.id.length - 1) % 2 ? 1 : -1;
    goal = { x: car.x + car.vx * 0.35 - Math.sin(a) * RIDER.flank * side, y: car.y + car.vy * 0.35 + Math.cos(a) * RIDER.flank * side };
  } else goal = field ? downhill(field, grid, t.x, t.y, 3) : { x: car.x, y: car.y };
  if (!goal) goal = { x: car.x, y: car.y };
  const want = Math.atan2(goal.y - t.y, goal.x - t.x);
  let turn = want - t.facing;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  t.facing += Math.max(-k.turn * dt, Math.min(k.turn * dt, turn));
  // Flat out while catching up, then hold your pace; ease off for sharp corners.
  const pace = sees && d < k.range ? Math.min(k.top, carSpeed + (d - 50) * 0.8) : k.top;
  const target = Math.max(40, pace * (1 - Math.min(0.6, Math.abs(turn) * 0.4)));
  t.speed += Math.max(-k.accel * 1.5 * dt, Math.min(k.accel * dt, target - t.speed));
  const nx = t.x + Math.cos(t.facing) * t.speed * dt, ny = t.y + Math.sin(t.facing) * t.speed * dt;
  if (!isSolidAt(grid, nx, ny)) {
    t.x = nx;
    t.y = ny;
  } else if (!isSolidAt(grid, nx, t.y)) t.x = nx;
  else if (!isSolidAt(grid, t.x, ny)) t.y = ny;
  else t.speed *= 0.3;
  t.walk += t.speed * dt;
  // Scooters only tail you at two stars; everything shoots from three.
  if (!sees || d > k.range || level < 3) {
    t.aim = 0;
    return null;
  }
  t.aim += dt;
  if (t.aim < TROOPER.aimTime || t.cooldown > 0) return null;
  const lead = (d / TROOPER.shotSpeed) * 0.7;
  const ax = car.x + car.vx * lead - t.x, ay = car.y + car.vy * lead - t.y;
  const al = Math.hypot(ax, ay) || 1;
  shots.push({ x: t.x, y: t.y, vx: (ax / al) * TROOPER.shotSpeed + Math.cos(t.facing) * t.speed, vy: (ay / al) * TROOPER.shotSpeed + Math.sin(t.facing) * t.speed, life: TROOPER.shotLife });
  t.cooldown = k.cooldown;
  return 'shot';
}

/** Sends a trooper flying. @param {Trooper} t @param {{ x: number, y: number, vx: number, vy: number }} by */
export function knock(t, by) {
  const dx = t.x - by.x, dy = t.y - by.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = Math.hypot(by.vx, by.vy);
  t.state = 'flung';
  t.vx = by.vx * 0.9 + (dx / d) * 80;
  t.vy = by.vy * 0.9 + (dy / d) * 80;
  t.vz = 180 + speed * 0.9;
}

/**
 * Moves enemy bolts. Returns how many hit the car this step.
 * @param {Shot[]} shots mutated
 * @param {Car} car
 * @param {Grid} grid
 * @param {number} dt
 */
export function updateShots(shots, car, grid, dt) {
  let hits = 0;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const hit = Math.hypot(s.x - car.x, s.y - car.y) < TROOPER.hitRadius;
    if (hit) hits++;
    if (hit || s.life <= 0 || isSolidAt(grid, s.x, s.y)) shots.splice(i, 1);
  }
  return hits;
}
