// @ts-check
import { isSolidAt } from './grid.js';

/** @typedef {import('./grid.js').Grid} Grid */
/** @typedef {import('./car.js').Car} Car */

/**
 * Police checkpoints: a line of barriers right across the street with cones in
 * front, a patrol car parked behind and troopers in cover behind the barriers.
 * Up to four stars there's a gap you can thread; at five the street is closed and
 * you have to smash through, which costs speed and a little chassis.
 */
export const BLOCK = Object.freeze({
  barrier: { radius: 9, drag: 0.14, lift: 120, damage: 1.5 },
  cone: { radius: 5, drag: 0.02, lift: 170, damage: 0 },
  spacing: 19,        // px between barrier centres
  gap: 3,             // barriers left out to make the way through
  reach: 5,           // tiles each way the line may span
  coneAhead: 34,      // px in front of the barriers, towards you
  carBehind: 36,      // px behind the barriers, where the patrol car parks
  minSpeed: 25,
  downTime: 6,
});

/**
 * @typedef {'barrier' | 'cone'} PieceKind
 * @typedef {{ id: string, kind: PieceKind, x: number, y: number, angle: number,
 *   state: 'stand' | 'flying' | 'down' | 'gone', z: number, vx: number, vy: number, vz: number, spin: number, timer: number }} Piece
 * @typedef {{ pieces: Piece[], car: { x: number, y: number, angle: number } | null, guards: { x: number, y: number }[] }} Layout
 */

/**
 * Lays a checkpoint across the street at `spot`, facing a car coming from angle `a`.
 * @param {Grid} grid
 * @param {{ x: number, y: number }} spot
 * @param {number} a direction from the spot towards you
 * @param {() => number} rnd
 * @param {boolean} closed no gap (five stars)
 * @param {() => string} nextId
 * @returns {Layout}
 */
export function layRoadblock(grid, spot, a, rnd, closed, nextId) {
  const fx = Math.cos(a), fy = Math.sin(a);
  const px = -fy, py = fx;
  // How far the street goes to each side.
  const reach = (/** @type {number} */ side) => {
    let k = 0;
    while (k < BLOCK.reach * grid.tile && !isSolidAt(grid, spot.x + px * side * (k + 6), spot.y + py * side * (k + 6))) k += 6;
    return k;
  };
  const left = reach(-1), right = reach(1);
  /** @type {number[]} */
  const slots = [];
  for (let o = -left + BLOCK.barrier.radius; o <= right - BLOCK.barrier.radius; o += BLOCK.spacing) slots.push(o);
  const gapAt = closed || slots.length < BLOCK.gap + 2 ? -1 : 1 + Math.floor(rnd() * (slots.length - BLOCK.gap - 1));
  /** @type {Piece[]} */
  const pieces = [];
  /** @param {PieceKind} kind @param {number} x @param {number} y @param {number} angle */
  const add = (kind, x, y, angle) => pieces.push({ id: nextId(), kind, x, y, angle, state: 'stand', z: 0, vx: 0, vy: 0, vz: 0, spin: 0, timer: 0 });
  slots.forEach((o, i) => {
    if (gapAt >= 0 && i >= gapAt && i < gapAt + BLOCK.gap) return;
    // A slight zigzag so it reads as barriers dragged into place, not a wall.
    const z = (i % 2 ? 3 : -3) + (rnd() - 0.5) * 3;
    add('barrier', spot.x + px * o + fx * z, spot.y + py * o + fy * z, a + Math.PI / 2 + (rnd() - 0.5) * 0.16);
  });
  // Cones taper in from the kerbs towards the line, leaving the gap open.
  const free = gapAt >= 0 ? [slots[gapAt] - BLOCK.spacing, slots[gapAt + BLOCK.gap - 1] + BLOCK.spacing] : [Infinity, -Infinity];
  for (let o = -left + 6; o <= right - 6; o += 16) {
    if (o > free[0] && o < free[1]) continue;
    const edge = Math.min(o + left, right - o);
    if (edge > 40 && !closed) continue;
    add('cone', spot.x + px * o + fx * (BLOCK.coneAhead + edge * 0.3), spot.y + py * o + fy * (BLOCK.coneAhead + edge * 0.3), 0);
  }
  // The patrol car parks across the street behind the line, on the side away from the gap.
  const carO = gapAt < 0 ? 0 : slots[gapAt] + (BLOCK.gap * BLOCK.spacing) / 2 > 0 ? -left * 0.45 : right * 0.45;
  const car = slots.length >= 4 ? { x: spot.x + px * carO - fx * BLOCK.carBehind, y: spot.y + py * carO - fy * BLOCK.carBehind, angle: a + Math.PI / 2 + 0.35 } : null;
  // Guards stand just behind the barriers, spread over the width.
  const guards = [-0.3, 0.3, 0, -0.6, 0.6].map((f) => ({ x: spot.x + px * f * (left + right) * 0.5 + px * (right - left) * 0.5 - fx * 16, y: spot.y + py * f * (left + right) * 0.5 + py * (right - left) * 0.5 - fy * 16 }));
  return { pieces, car, guards };
}

/**
 * Knocks barriers and cones out of the way of a car.
 * @param {Piece[]} pieces
 * @param {Car} car mutated: barriers cost it speed
 * @returns {Piece[]} what it hit this step
 */
export function smashPieces(pieces, car) {
  const speed = Math.hypot(car.vx, car.vy);
  if (speed < BLOCK.minSpeed) return [];
  /** @type {Piece[]} */
  const hit = [];
  for (const p of pieces) {
    if (p.state !== 'stand') continue;
    const spec = BLOCK[p.kind];
    if (Math.abs(p.x - car.x) > 30 || Math.abs(p.y - car.y) > 30 || Math.hypot(p.x - car.x, p.y - car.y) > spec.radius + car.half) continue;
    p.state = 'flying';
    p.vx = car.vx * 1.1 + (p.x - car.x) * 3;
    p.vy = car.vy * 1.1 + (p.y - car.y) * 3;
    p.vz = spec.lift + speed * 0.35;
    car.vx *= 1 - spec.drag;
    car.vy *= 1 - spec.drag;
    hit.push(p);
  }
  return hit;
}

/**
 * Flying pieces arc and land; fallen ones are cleared after a while, and the whole
 * checkpoint goes once you're far away.
 * @param {Piece[]} pieces mutated
 * @param {Car} car
 * @param {number} far px
 * @param {number} dt
 * @returns {Piece[]} what's left
 */
export function updatePieces(pieces, car, far, dt) {
  for (const p of pieces) {
    if (p.state === 'flying') {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= 900 * dt;
      p.spin += 10 * dt;
      p.vx *= 1 - dt;
      p.vy *= 1 - dt;
      if (p.z <= 0) {
        p.z = 0;
        if (p.vz < -150) p.vz *= -0.3;
        else {
          p.state = 'down';
          p.timer = BLOCK.downTime;
        }
      }
    } else if (p.state === 'down') {
      p.timer -= dt;
      if (p.timer <= 0) p.state = 'gone';
    }
  }
  return pieces.filter((p) => p.state !== 'gone' && Math.hypot(p.x - car.x, p.y - car.y) < far);
}
