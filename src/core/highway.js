// @ts-check
import { createCar, updateCar, forwardSpeed, speedOf } from './car.js';
import { createWeapon, updateTrigger, updateBolts } from './weapon.js';
import { alertLevel, raiseAlert, createAlert } from './alert.js';

/**
 * The highway out of Neon Delta: about half a minute flat out through forest, along a
 * river and up into the mountains, ending at a tunnel to a city we haven't built yet.
 *
 * The road is not on the tile grid. It is a hand-placed curve: every car on it is
 * tracked by how far along it is (s) and how far from the middle of our carriageway
 * (d, positive to the right). Your car still uses the normal car physics on an open
 * plane; the guardrails are just a limit on d.
 */
export const HIGHWAY = Object.freeze({
  lane: 28,                 // px per lane
  lanes: [-28, 0, 28],      // lane centres, as d
  rail: 50,                 // guardrails at d = ±rail
  oncoming: -112,           // centre of the other carriageway, behind the median
  traffic: 16,              // vehicles going your way
  trafficSpeed: [150, 225],
  laneChange: 1.6,          // seconds to drift across one lane
  cop: { car: 306, bike: 322, hp: { car: 3, bike: 1 } }, // a touch faster than you: lose them in the traffic
  lostBehind: 900,          // px: a patrol this far back has lost you
  pinTime: 2.5,
  shot: { range: 200, every: 2.2, speed: 420, damage: 4, spread: 0.12 },
  ram: { damage: 5, every: 1.8 },
  railDamage: 0.05,         // hp per px/s of sideways speed into a rail, above railSafe
  railSafe: 60,
  bumpDamage: 0.12,
  score: { perSecond: 20, arrive: 1500, wreck: 300 },
  tunnel: 520,              // the last px are inside the tunnel
});

/**
 * Hand-placed control points of the route, in px. y grows south, so the road heads
 * north out of the city. Sections: the ramp, a long sweep right into the forest,
 * S-bends down to the river, the bridge, a climb through tall firs, and the run-in
 * to the tunnel under the mountain.
 */
export const ROUTE = Object.freeze([
  [0, 500], [0, 0], [0, -700], [150, -1500], [600, -2200], [1250, -2700], [1700, -3300],
  [1750, -4000], [1450, -4700], [1500, -5400], [1900, -6000], [2500, -6500], [2900, -7200],
  [2800, -8000], [2850, -8800], [2870, -9500], [2880, -10000],
]);

/**
 * Road height in world units by distance, for the renderer: out of the city on a rise,
 * down to the river, then a long climb to the tunnel.
 */
export const HEIGHTS = Object.freeze([[0, 0], [900, 2], [2600, -1], [4300, -4], [5800, -5], [6500, -5], [7600, 4], [9000, 12], [11000, 13]]);

/**
 * @typedef {{ x: Float64Array, y: Float64Array, tx: Float64Array, ty: Float64Array, s: Float64Array, length: number, step: number, start: number, end: number }} Road
 * @typedef {{ id: string, kind: 'car' | 'van' | 'truck', s: number, d: number, from: number, to: number, t: number, speed: number, want: number, len: number, blink: number, hit: number }} Traffic
 * @typedef {{ id: string, kind: 'car' | 'bike', s: number, d: number, speed: number, hp: number, state: 'chase' | 'wrecked' | 'lost', side: number, cooldown: number, ram: number, x: number, y: number, angle: number }} Patrol
 * @typedef {{ x: number, y: number, vx: number, vy: number, life: number }} Shot
 * @typedef {{ type: 'crash' | 'bump' | 'ram', speed: number } | { type: 'shot' } | { type: 'hit' | 'wrecked' | 'lost' | 'trooperShot', by: string }
 *   | { type: 'blasted' } | { type: 'arrived' } | { type: 'busted' } | { type: 'destroyed' } | { type: 'level', level: number }} HighwayEvent
 * @typedef {{ road: Road, car: import('./car.js').Car, hp: number, score: number, time: number, wanted: import('./alert.js').Alert,
 *   phase: 'running' | 'arrived' | 'busted' | 'destroyed', traffic: Traffic[], cops: Patrol[], shots: Shot[],
 *   weapon: import('./weapon.js').Weapon, s: number, d: number, hint: number, pinned: number, seed: number, nextId: number, wrecks: number }} Highway
 */

/** Centripetal Catmull-Rom through the control points, resampled every `step` px of arc. */
export function buildRoad(points = ROUTE, step = 8) {
  /** @type {number[][]} */
  const dense = [];
  for (let i = 0; i + 3 < points.length; i++) {
    const [p0, p1, p2, p3] = [points[i], points[i + 1], points[i + 2], points[i + 3]];
    const n = 60;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t, t3 = t2 * t;
      const f = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(points[points.length - 2].slice());
  // Arc length of the dense polyline, then even samples along it.
  const acc = [0];
  for (let i = 1; i < dense.length; i++) acc.push(acc[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const total = acc[acc.length - 1];
  const n = Math.floor(total / step) + 1;
  const x = new Float64Array(n), y = new Float64Array(n), tx = new Float64Array(n), ty = new Float64Array(n), s = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = i * step;
    while (j < acc.length - 2 && acc[j + 1] < at) j++;
    const u = (at - acc[j]) / (acc[j + 1] - acc[j] || 1);
    x[i] = dense[j][0] + (dense[j + 1][0] - dense[j][0]) * u;
    y[i] = dense[j][1] + (dense[j + 1][1] - dense[j][1]) * u;
    s[i] = at;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1;
    tx[i] = (x[b] - x[a]) / l;
    ty[i] = (y[b] - y[a]) / l;
  }
  // You join at the second control point (the first only shapes the curve).
  let start = 0;
  while (start < n - 1 && Math.hypot(x[start] - points[1][0], y[start] - points[1][1]) > step) start++;
  return { x, y, tx, ty, s, length: total, step, start: s[start], end: total };
}

/** Position and heading at distance s, d px to the right of the middle. @param {Road} r @param {number} s @param {number} [d] */
export function along(r, s, d = 0) {
  const f = Math.max(0, Math.min(r.x.length - 1.001, s / r.step));
  const i = Math.floor(f), u = f - i;
  const tx = r.tx[i] + (r.tx[i + 1] - r.tx[i]) * u, ty = r.ty[i] + (r.ty[i + 1] - r.ty[i]) * u;
  const l = Math.hypot(tx, ty) || 1;
  const nx = -ty / l, ny = tx / l;
  return {
    x: r.x[i] + (r.x[i + 1] - r.x[i]) * u + nx * d,
    y: r.y[i] + (r.y[i + 1] - r.y[i]) * u + ny * d,
    angle: Math.atan2(ty, tx),
  };
}

/** Road height (world units) at s, eased between the HEIGHTS keys. @param {number} s */
export function heightAt(s) {
  for (let i = 1; i < HEIGHTS.length; i++) {
    const [s1, h1] = HEIGHTS[i];
    const [s0, h0] = HEIGHTS[i - 1];
    if (s <= s1) {
      const u = Math.max(0, (s - s0) / (s1 - s0));
      return h0 + (h1 - h0) * u * u * (3 - 2 * u);
    }
  }
  return HEIGHTS[HEIGHTS.length - 1][1];
}

/**
 * Where a point is relative to the road: s along it and d to the right of the middle.
 * Searches near `hint` (a sample index) first, since things don't jump.
 * @param {Road} r @param {number} px @param {number} py @param {number} [hint]
 */
export function project(r, px, py, hint = -1) {
  const n = r.x.length;
  if (hint < 0) {
    // No idea where: a coarse pass every 8 samples, then refine around the best one.
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i += 8) {
      const dd = (r.x[i] - px) ** 2 + (r.y[i] - py) ** 2;
      if (dd < bd) {
        bd = dd;
        bi = i;
      }
    }
    hint = bi;
  }
  const lo = Math.max(0, hint - 30), hi = Math.min(n - 1, hint + 30);
  let best = lo, bd = Infinity;
  for (let i = lo; i <= hi; i++) {
    const dd = (r.x[i] - px) ** 2 + (r.y[i] - py) ** 2;
    if (dd < bd) {
      bd = dd;
      best = i;
    }
  }
  const dx = px - r.x[best], dy = py - r.y[best];
  return { s: r.s[best] + dx * r.tx[best] + dy * r.ty[best], d: dx * -r.ty[best] + dy * r.tx[best], i: best };
}

/** An open plane under the whole route, so the car physics have no walls but the rails. @param {Road} r */
function openGrid(r) {
  let maxX = 0, maxY = 0;
  for (let i = 0; i < r.x.length; i++) {
    maxX = Math.max(maxX, r.x[i]);
    maxY = Math.max(maxY, r.y[i]);
  }
  const tile = 64;
  const cols = Math.ceil((maxX + 800) / tile), rows = Math.ceil((maxY + 800) / tile);
  return { cols, rows, tile, solid: new Uint8Array(cols * rows) };
}

const ROAD = buildRoad();
// Shift the route so every point is well inside positive coordinates.
{
  let minX = Infinity, minY = Infinity;
  for (let i = 0; i < ROAD.x.length; i++) {
    minX = Math.min(minX, ROAD.x[i]);
    minY = Math.min(minY, ROAD.y[i]);
  }
  for (let i = 0; i < ROAD.x.length; i++) {
    ROAD.x[i] += 800 - minX;
    ROAD.y[i] += 800 - minY;
  }
}
const GRID = openGrid(ROAD);
export const road = ROAD;

/** @param {Highway} h */
const random = (h) => ((h.seed = (h.seed * 16807) % 2147483647) / 2147483647);

/**
 * Starts the trip. You arrive with whatever the city left you: score, chassis, and the
 * police who were on your tail.
 * @param {{ seed?: number, score?: number, hp?: number, time?: number, wanted?: number, speed?: number }} [from]
 * @returns {Highway}
 */
export function createHighway(from = {}) {
  const r = ROAD;
  const s0 = r.start + 40;
  const p = along(r, s0, HIGHWAY.lanes[1]);
  const car = createCar(p.x, p.y, p.angle);
  const v = from.speed ?? 200;
  car.vx = Math.cos(p.angle) * v;
  car.vy = Math.sin(p.angle) * v;
  /** @type {Highway} */
  const h = {
    road: r, car, hp: from.hp ?? 100, score: from.score ?? 0, time: from.time ?? 0,
    wanted: createAlert(from.wanted ?? 0), phase: 'running', traffic: [], cops: [], shots: [],
    weapon: createWeapon(), s: s0, d: 0, hint: -1, pinned: 0, seed: (from.seed ?? 7) || 7, nextId: 1, wrecks: 0,
  };
  // Traffic spread out ahead, never right on top of you.
  for (let k = 0; k < HIGHWAY.traffic; k++) {
    const s = s0 + 350 + k * ((r.end - HIGHWAY.tunnel - s0 - 500) / HIGHWAY.traffic) + random(h) * 120;
    const lane = HIGHWAY.lanes[Math.floor(random(h) * 3)];
    const roll = random(h);
    const kind = roll < 0.2 ? 'truck' : roll < 0.4 ? 'van' : 'car';
    const speed = HIGHWAY.trafficSpeed[0] + random(h) * (HIGHWAY.trafficSpeed[1] - HIGHWAY.trafficSpeed[0]) * (kind === 'truck' ? 0.6 : 1);
    h.traffic.push({ id: `t${h.nextId++}`, kind, s, d: lane, from: lane, to: lane, t: 1, speed, want: speed, len: kind === 'truck' ? 44 : kind === 'van' ? 30 : 24, blink: 0, hit: 0 });
  }
  // The patrols that followed you out of town.
  const level = alertLevel(h.wanted);
  const cars = Math.min(3, level), bikes = level >= 3 ? 2 : level >= 2 ? 1 : 0;
  for (let k = 0; k < cars + bikes; k++) {
    const kind = k < cars ? 'car' : 'bike';
    const s = s0 - 170 - k * 70;
    const d = HIGHWAY.lanes[k % 3];
    const q = along(r, s, d);
    h.cops.push({ id: `p${h.nextId++}`, kind, s, d, speed: v, hp: HIGHWAY.cop.hp[kind], state: 'chase', side: k % 2 ? 1 : -1, cooldown: 1.5 + k * 0.6, ram: 1, x: q.x, y: q.y, angle: q.angle });
  }
  return h;
}

/** @param {Highway} h @param {number} amount @param {HighwayEvent[]} events */
function damage(h, amount, events) {
  if (amount <= 0 || h.phase !== 'running') return;
  h.hp = Math.max(0, h.hp - amount);
  if (h.hp === 0) {
    h.phase = 'destroyed';
    events.push({ type: 'destroyed' });
  }
}

/**
 * One fixed step of the trip.
 * @param {Highway} h mutated
 * @param {import('./car.js').Controls} ctl
 * @param {number} dt
 * @returns {HighwayEvent[]}
 */
export function stepHighway(h, ctl, dt) {
  /** @type {HighwayEvent[]} */
  const events = [];
  const r = h.road;
  const over = h.phase !== 'running';
  const levelBefore = alertLevel(h.wanted);
  h.time += over ? 0 : dt;
  updateCar(h.car, over ? { throttle: 0, steer: 0, handbrake: true } : ctl, GRID, dt);
  const where = project(r, h.car.x, h.car.y, h.hint);
  h.hint = where.i;
  h.s = where.s;
  h.d = where.d;

  // Guardrails: the median on the left, the rail on the right. You scrape along them.
  const limit = HIGHWAY.rail - h.car.half;
  if (Math.abs(h.d) > limit || h.s < r.start) {
    const i = where.i;
    const nx = -r.ty[i], ny = r.tx[i];
    const side = Math.sign(h.d);
    if (Math.abs(h.d) > limit) {
      const push = Math.abs(h.d) - limit;
      h.car.x -= nx * side * push;
      h.car.y -= ny * side * push;
      const into = (h.car.vx * nx + h.car.vy * ny) * side;
      if (into > 0) {
        h.car.vx -= nx * side * into * 1.3;
        h.car.vy -= ny * side * into * 1.3;
        // Scraping costs a little speed, hitting it square costs chassis.
        h.car.vx *= 0.985;
        h.car.vy *= 0.985;
        if (into > HIGHWAY.railSafe) {
          events.push({ type: 'crash', speed: into });
          damage(h, (into - HIGHWAY.railSafe) * HIGHWAY.railDamage, events);
        }
      }
      h.d = side * limit;
    }
    if (h.s < r.start) {
      // A barrier across the on-ramp behind you: no going back.
      h.car.x += r.tx[i] * (r.start - h.s);
      h.car.y += r.ty[i] * (r.start - h.s);
      const back = h.car.vx * r.tx[i] + h.car.vy * r.ty[i];
      if (back < 0) {
        h.car.vx -= r.tx[i] * back;
        h.car.vy -= r.ty[i] * back;
      }
    }
  }
  const mySpeed = Math.max(0, h.car.vx * r.tx[where.i] + h.car.vy * r.ty[where.i]);

  stepTraffic(h, mySpeed, events, dt);
  if (!over) stepPatrols(h, mySpeed, events, dt);

  // Your gun works out here too.
  if (!over && updateTrigger(h.weapon, h.car, Boolean(ctl.fire), dt)) events.push({ type: 'shot' });
  const targets = h.cops.filter((c) => c.state === 'chase');
  for (const c of updateBolts(h.weapon, GRID, targets, () => true, dt)) {
    events.push({ type: 'hit', by: c.id });
    c.hp--;
    if (c.hp <= 0 && c.state === 'chase') {
      c.state = 'wrecked';
      h.wrecks++;
      h.score += HIGHWAY.score.wreck;
      raiseAlert(h.wanted, 8);
      events.push({ type: 'wrecked', by: c.id });
    }
  }
  // Their bolts.
  for (let i = h.shots.length - 1; i >= 0; i--) {
    const b = h.shots[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const hit = Math.hypot(b.x - h.car.x, b.y - h.car.y) < 14;
    if (hit) {
      events.push({ type: 'blasted' });
      damage(h, HIGHWAY.shot.damage, events);
    }
    if (hit || b.life <= 0) h.shots.splice(i, 1);
  }

  if (h.phase === 'running') {
    h.score += HIGHWAY.score.perSecond * (1 + alertLevel(h.wanted)) * dt * Math.min(1, speedOf(h.car) / 200);
    // Pinned between patrols at a crawl: busted, same as in town.
    const near = h.cops.some((c) => c.state === 'chase' && Math.hypot(c.x - h.car.x, c.y - h.car.y) < 40);
    h.pinned = near && speedOf(h.car) < 40 ? h.pinned + dt : Math.max(0, h.pinned - dt);
    if (h.pinned >= HIGHWAY.pinTime) {
      h.phase = 'busted';
      events.push({ type: 'busted' });
    } else if (h.s >= r.end - HIGHWAY.tunnel * 0.5) {
      h.phase = 'arrived';
      h.score += HIGHWAY.score.arrive;
      events.push({ type: 'arrived' });
    }
  }
  const levelAfter = alertLevel(h.wanted);
  if (levelAfter !== levelBefore) events.push({ type: 'level', level: levelAfter });
  return events;
}

/**
 * Traffic keeps its lane, slows behind slower cars, and now and then signals and moves
 * over. Bumping into it costs you speed and a bit of chassis.
 * @param {Highway} h @param {number} mySpeed @param {HighwayEvent[]} events @param {number} dt
 */
function stepTraffic(h, mySpeed, events, dt) {
  const T = h.traffic;
  for (const v of T) {
    // Who's ahead in my lane (or the one I'm moving into)?
    let gap = Infinity, ahead = v.want;
    for (const o of T) {
      if (o === v || o.s <= v.s) continue;
      if (Math.abs(o.d - v.to) > 18 && Math.abs(o.d - v.d) > 18) continue;
      const g = o.s - v.s - (o.len + v.len) / 2;
      if (g < gap) {
        gap = g;
        ahead = o.speed;
      }
    }
    const target = gap < 60 ? Math.min(v.want, ahead - 10) : gap < 120 ? Math.min(v.want, ahead + 10) : v.want;
    v.speed += Math.max(-200 * dt, Math.min(60 * dt, target - v.speed));
    v.speed = Math.max(0, v.speed);
    v.s += v.speed * dt;
    // Stuck behind someone slower: look for a free lane next door and signal first.
    if (v.t >= 1 && v.blink <= 0 && ((gap < 110 && ahead < v.want - 15) || random(h) < 0.07 * dt)) {
      const i = HIGHWAY.lanes.indexOf(v.to);
      const options = [i - 1, i + 1].filter((k) => k >= 0 && k < 3).map((k) => HIGHWAY.lanes[k]);
      const free = options.filter((d) => T.every((o) => o === v || Math.abs(o.d - d) > 18 || Math.abs(o.s - v.s) > 70) && (Math.abs(h.d - d) > 18 || Math.abs(h.s - v.s) > 80));
      if (free.length) {
        v.from = v.d;
        v.to = free[Math.floor(random(h) * free.length)];
        v.blink = 1.2;
      }
    }
    if (v.blink > 0) {
      v.blink -= dt;
      if (v.blink <= 0) v.t = 0;
    }
    if (v.t < 1) {
      v.t = Math.min(1, v.t + dt / HIGHWAY.laneChange);
      const u = v.t * v.t * (3 - 2 * v.t);
      v.d = v.from + (v.to - v.from) * u;
    }
    // Contact with you.
    v.hit = Math.max(0, v.hit - dt);
    const ds = h.s - v.s, dd = h.d - v.d;
    const reach = (v.len + 22) / 2;
    if (Math.abs(ds) < reach && Math.abs(dd) < 20) {
      const rel = ds < 0 ? mySpeed - v.speed : v.speed - mySpeed;
      const r = h.road;
      const p = project(r, h.car.x, h.car.y, h.hint);
      const tx = r.tx[p.i], ty = r.ty[p.i];
      if (Math.abs(ds) > reach - 10) {
        // Nose to tail: you drop to their speed (or they shove you on), and you're put back
        // just outside them, so one knock is one knock.
        const want = ds < 0 ? Math.min(mySpeed, v.speed - 25) : Math.max(mySpeed, v.speed + 20);
        h.car.vx += tx * (want - mySpeed);
        h.car.vy += ty * (want - mySpeed);
        if (ds < 0 && v.hit <= 0) v.speed = Math.min(v.want + 40, v.speed + rel * 0.3);
        const out = (reach - Math.abs(ds) + 1) * Math.sign(ds || -1);
        h.car.x += tx * out;
        h.car.y += ty * out;
      } else {
        // Side swipe: knocked back out of their lane.
        const side = Math.sign(dd) || 1;
        h.car.x += -ty * side * 4;
        h.car.y += tx * side * 4;
        const lat = h.car.vx * -ty + h.car.vy * tx;
        h.car.vx += -ty * (side * 60 - lat);
        h.car.vy += tx * (side * 60 - lat);
      }
      if (Math.abs(rel) > 25 && v.hit <= 0) {
        events.push({ type: 'bump', speed: Math.abs(rel) });
        damage(h, Math.abs(rel) * HIGHWAY.bumpDamage, events);
        v.hit = 0.6;
      }
    }
  }
  // Recycle traffic you've left far behind, far ahead, so the road never empties.
  for (const v of T) {
    if (v.s < h.s - 700 && h.s + 1400 < h.road.end - HIGHWAY.tunnel - 200) {
      const s = h.s + 1100 + random(h) * 300;
      if (T.some((o) => o !== v && Math.abs(o.s - s) < 60)) continue;
      v.s = s;
      v.d = v.from = v.to = HIGHWAY.lanes[Math.floor(random(h) * 3)];
      v.t = 1;
    }
  }
}

/**
 * Patrol cars and bikes: flat out until they reach you, then cars try to shove you into
 * the rail and bikes sit off your flank and shoot. Drop them by a long way and they're gone.
 * @param {Highway} h @param {number} mySpeed @param {HighwayEvent[]} events @param {number} dt
 */
function stepPatrols(h, mySpeed, events, dt) {
  const r = h.road;
  for (const c of h.cops) {
    if (c.state === 'lost') continue;
    if (c.state === 'wrecked') {
      c.speed = Math.max(0, c.speed - 400 * dt);
      c.s += c.speed * dt;
    } else {
      const top = HIGHWAY.cop[c.kind];
      const behind = h.s - c.s;
      // Close in, then hold station next to you.
      const want = behind > 60 ? top : behind > -10 ? mySpeed + behind * 1.5 : mySpeed - 20;
      c.speed += Math.max(-300 * dt, Math.min(220 * dt, Math.min(top, want) - c.speed));
      c.s += c.speed * dt;
      // Weave round traffic in their way.
      let targetD = behind > 70 ? h.d : h.d + c.side * (c.kind === 'bike' ? 30 : 16);
      for (const v of h.traffic) {
        const g = v.s - c.s;
        if (g > 0 && g < 90 && Math.abs(v.d - targetD) < 22) {
          const options = HIGHWAY.lanes.filter((d) => h.traffic.every((o) => Math.abs(o.d - d) > 20 || Math.abs(o.s - c.s) > 60));
          if (options.length) targetD = options.reduce((a, b) => (Math.abs(b - c.d) < Math.abs(a - c.d) ? b : a));
        }
      }
      targetD = Math.max(-HIGHWAY.rail + 12, Math.min(HIGHWAY.rail - 12, targetD));
      c.d += Math.max(-70 * dt, Math.min(70 * dt, targetD - c.d));
      // They don't always get round the traffic in time.
      for (const v of h.traffic) {
        if (Math.abs(v.s - c.s) < (v.len + 22) / 2 && Math.abs(v.d - c.d) < 16 && c.speed > v.speed + 40) {
          c.state = 'wrecked';
          c.speed = v.speed * 0.5;
          v.speed *= 0.7;
          h.wrecks++;
          h.score += HIGHWAY.score.wreck;
          events.push({ type: 'wrecked', by: c.id });
          break;
        }
      }
      if (c.state !== 'chase') continue;
      if (behind > HIGHWAY.lostBehind) {
        c.state = 'lost';
        events.push({ type: 'lost', by: c.id });
      }
      // Cars ram: side contact shoves you towards the rail.
      const ds = h.s - c.s, dd = h.d - c.d;
      c.ram = Math.max(0, c.ram - dt);
      if (c.kind === 'car' && c.ram <= 0 && Math.abs(ds) < 26 && Math.abs(dd) < 22) {
        const side = Math.sign(dd) || 1;
        const tx = r.tx[h.hint], ty = r.ty[h.hint];
        h.car.vx += -ty * side * 90;
        h.car.vy += tx * side * 90;
        c.side = -c.side;
        c.d -= side * 6;
        // After a hit they drop back a moment before trying again.
        c.speed -= 70;
        c.ram = HIGHWAY.ram.every;
        events.push({ type: 'ram', speed: 140 });
        damage(h, HIGHWAY.ram.damage, events);
      }
      // Bikes shoot from the flank.
      c.cooldown -= dt;
      const dist = Math.hypot(c.x - h.car.x, c.y - h.car.y);
      if (c.kind === 'bike' && c.cooldown <= 0 && dist < HIGHWAY.shot.range) {
        const lead = dist / HIGHWAY.shot.speed;
        const ax = h.car.x + h.car.vx * lead - c.x, ay = h.car.y + h.car.vy * lead - c.y;
        const q = along(r, c.s, c.d);
        // Shooting from a moving bike isn't precise.
        const aim = Math.atan2(ay, ax) + (random(h) - 0.5) * 2 * HIGHWAY.shot.spread;
        h.shots.push({ x: c.x, y: c.y, vx: Math.cos(aim) * HIGHWAY.shot.speed + Math.cos(q.angle) * c.speed, vy: Math.sin(aim) * HIGHWAY.shot.speed + Math.sin(q.angle) * c.speed, life: 0.9 });
        c.cooldown = HIGHWAY.shot.every;
        events.push({ type: 'trooperShot', by: c.id });
      }
    }
    // Wrecks are something you can hit too.
    c.ram = Math.max(0, c.ram - dt);
    if (c.state === 'wrecked' && c.ram <= 0 && Math.abs(h.s - c.s) < 24 && Math.abs(h.d - c.d) < 20 && mySpeed > 40) {
      // You plough the wreck out of the way: it hurts, and it's shoved towards the rail.
      const tx = r.tx[h.hint], ty = r.ty[h.hint];
      h.car.vx -= tx * mySpeed * 0.4;
      h.car.vy -= ty * mySpeed * 0.4;
      events.push({ type: 'crash', speed: mySpeed });
      damage(h, Math.min(14, mySpeed * 0.05), events);
      c.speed = mySpeed * 0.8;
      c.d += (c.d >= h.d ? 1 : -1) * 26;
      c.d = Math.max(-HIGHWAY.rail + 8, Math.min(HIGHWAY.rail - 8, c.d));
      c.ram = 1;
    }
    const q = along(r, c.s, c.d);
    c.x = q.x;
    c.y = q.y;
    c.angle = q.angle;
  }
  h.cops = h.cops.filter((c) => c.state !== 'lost');
}

/** Signed speed of your car along the road. @param {Highway} h */
export const roadSpeed = (h) => forwardSpeed(h.car);
