// @ts-check
import { GROUND } from './zone.js';

/** @typedef {import('./zone.js').ZoneDef} ZoneDef */
/** @typedef {import('./car.js').Car} Car */

/**
 * Street furniture you can smash: lamp posts, garden fences, benches and bins.
 * They never stop the car, they just cost it some speed and go flying.
 * Laid out from the map with a fixed rule, so the core and the renderer agree on every one.
 */
export const PROPS = Object.freeze({
  // radius px, share of speed the car loses, height of the launch
  lamp: { radius: 6, drag: 0.12, lift: 140 },
  fence: { radius: 10, drag: 0.05, lift: 90 },
  bench: { radius: 9, drag: 0.08, lift: 110 },
  bin: { radius: 6, drag: 0.03, lift: 160 },
  stall: { radius: 14, drag: 0.18, lift: 90 },    // street food stall
  scooter: { radius: 7, drag: 0.04, lift: 170 },  // parked hover scooter
  planter: { radius: 7, drag: 0.06, lift: 120 },  // pot with a glowing plant
  minSpeed: 25,
  downTime: 8,   // knocked props lie there this long, then get tidied away
});

/**
 * @typedef {'lamp' | 'fence' | 'bench' | 'bin' | 'stall' | 'scooter' | 'planter'} PropKind
 * @typedef {{ id: number, kind: PropKind, x: number, y: number, angle: number, color: number,
 *   state: 'stand' | 'flying' | 'down' | 'gone', z: number, vx: number, vy: number, vz: number, spin: number, timer: number }} Prop
 * @typedef {{ list: Prop[], buckets: Map<number, Prop[]>, cols: number, tile: number, moving: Set<Prop> }} Props
 */

const mix = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** @param {ZoneDef} def @returns {Props} */
export function createProps(def) {
  const { cols, rows, tile } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= cols || y >= rows ? GROUND.building : def.ground[y * cols + x]);
  /** @type {Prop[]} */
  const list = [];
  /** @param {PropKind} kind @param {number} x @param {number} y @param {number} angle @param {number} color */
  const add = (kind, x, y, angle, color = 0) =>
    list.push({ id: list.length, kind, x, y, angle, color, state: 'stand', z: 0, vx: 0, vy: 0, vz: 0, spin: 0, timer: 0 });
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const k = at(x, y);
      if (k === GROUND.sidewalk) {
        // Lamp every 4 tiles along the kerb, leaning over the road.
        const road = dirs.find(([dx, dy]) => at(x + dx, y + dy) === GROUND.road);
        if (road && (x + y) % 4 === 0) {
          add('lamp', (x + 0.5 + road[0] * 0.35) * tile, (y + 0.5 + road[1] * 0.35) * tile, Math.atan2(road[1], road[0]), Math.floor(mix(x, y) * 3));
        } else if (road && mix(x, y * 3) < 0.06) {
          add('bin', (x + 0.5 + road[0] * 0.2) * tile, (y + 0.5 + road[1] * 0.2) * tile, 0);
        } else if (road && mix(x * 7, y) < 0.05) {
          add('scooter', (x + 0.5 + road[0] * 0.15) * tile, (y + 0.5 + road[1] * 0.15) * tile, Math.atan2(road[0], road[1]), Math.floor(mix(y, x * 3) * 4));
        } else if (!road && mix(x * 5, y) < 0.04) {
          add('bench', (x + 0.5) * tile, (y + 0.5) * tile, mix(y, x) > 0.5 ? 0 : Math.PI / 2);
        } else if (!road && mix(x, y * 13) < 0.05) {
          add('planter', (x + 0.5) * tile, (y + 0.5) * tile, 0, Math.floor(mix(y * 5, x) * 4));
        }
      } else if (k === GROUND.plaza) {
        const r = mix(x, y * 7);
        if (r < 0.03) add('bench', (x + 0.5) * tile, (y + 0.5) * tile, mix(y, x) > 0.5 ? 0 : Math.PI / 2);
        else if (r < 0.06) add('stall', (x + 0.5) * tile, (y + 0.5) * tile, Math.floor(mix(y, x * 9) * 4) * (Math.PI / 2), Math.floor(mix(x * 9, y) * 4));
        else if (r < 0.075) add('planter', (x + 0.5) * tile, (y + 0.5) * tile, 0, Math.floor(mix(y * 5, x) * 4));
      } else if (k === GROUND.grass) {
        // A railing round the lake and the pond, and the odd bench on the lawn.
        for (const [dx, dy] of dirs) {
          if (at(x + dx, y + dy) !== GROUND.water) continue;
          add('fence', (x + 0.5 + dx * 0.45) * tile, (y + 0.5 + dy * 0.45) * tile, dx ? Math.PI / 2 : 0);
        }
        if (mix(x * 3, y * 5) < 0.02) add('bench', (x + 0.5) * tile, (y + 0.5) * tile, mix(y, x) > 0.5 ? 0 : Math.PI / 2);
      } else if (k === GROUND.yard) {
        // Low fence on every yard edge that faces the street side.
        for (const [dx, dy] of dirs) {
          if (at(x + dx, y + dy) !== GROUND.sidewalk) continue;
          add('fence', (x + 0.5 + dx * 0.45) * tile, (y + 0.5 + dy * 0.45) * tile, dx ? Math.PI / 2 : 0);
        }
      }
    }
  }
  /** @type {Map<number, Prop[]>} */
  const buckets = new Map();
  for (const p of list) {
    const i = Math.floor(p.y / tile) * cols + Math.floor(p.x / tile);
    const b = buckets.get(i);
    if (b) b.push(p);
    else buckets.set(i, [p]);
  }
  return { list, buckets, cols, tile, moving: new Set() };
}

/**
 * Knocks over whatever this car drives into.
 * @param {Props} props
 * @param {Car} car mutated: loses some speed per prop
 * @returns {Prop[]} props knocked this step
 */
export function smashProps(props, car) {
  const speed = Math.hypot(car.vx, car.vy);
  if (speed < PROPS.minSpeed) return [];
  /** @type {Prop[]} */
  const hit = [];
  const cx = Math.floor(car.x / props.tile), cy = Math.floor(car.y / props.tile);
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (const p of props.buckets.get(y * props.cols + x) ?? []) {
        if (p.state !== 'stand') continue;
        const spec = PROPS[p.kind];
        if (Math.hypot(p.x - car.x, p.y - car.y) > spec.radius + car.half) continue;
        p.state = 'flying';
        p.vx = car.vx * 1.15 + (p.x - car.x) * 2;
        p.vy = car.vy * 1.15 + (p.y - car.y) * 2;
        p.vz = spec.lift + speed * 0.3;
        car.vx *= 1 - spec.drag;
        car.vy *= 1 - spec.drag;
        props.moving.add(p);
        hit.push(p);
      }
    }
  }
  return hit;
}

/** Flying props arc, bounce once and lie down; after a while they're cleared. @param {Props} props @param {number} dt */
export function updateProps(props, dt) {
  for (const p of props.moving) {
    if (p.state === 'flying') {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= 900 * dt;
      p.spin += 9 * dt;
      p.vx *= 1 - dt;
      p.vy *= 1 - dt;
      if (p.z <= 0) {
        p.z = 0;
        if (p.vz < -150) {
          p.vz *= -0.3;
        } else {
          p.state = 'down';
          p.timer = PROPS.downTime;
        }
      }
    } else if (p.state === 'down') {
      p.timer -= dt;
      if (p.timer <= 0) p.state = 'gone';
    } else {
      props.moving.delete(p);
    }
  }
}
