// @ts-check
import { createCar, updateCar, speedOf, CAR } from './car.js';
import { moveBox } from './grid.js';
import { createDrone, updateDrone, hitDrone } from './drone.js';
import { createWeapon, updateTrigger, updateBolts } from './weapon.js';
import { createAlert, raiseAlert, alertLevel, droneBoost } from './alert.js';
import { distanceField, tileIndex } from './flow.js';
import { createCop, copControls, updateCop, hitCop, COP } from './cop.js';
import { isCovered } from './zone.js';
import { createTrooper, updateTrooper, updateShots, roadblockSpot, riderSpot, knock, TROOPER, RIDER } from './troopers.js';
import { createHeli, updateHeli, hitHeli, HELI } from './heli.js';
import { layRoadblock, smashPieces, updatePieces, BLOCK } from './roadblock.js';
import { createKits, updateKits, KITS } from './pickups.js';
import { createProps, smashProps, updateProps } from './props.js';
import { createTrafficMap, createCiv, createWalker, updateCiv, updateWalker, wreckCiv, flingCiv, spawnTile, TRAFFIC } from './traffic.js';

/** @typedef {import('./zone.js').ZoneDef} ZoneDef */
/** @typedef {import('./car.js').Car} Car */
/** @typedef {import('./cop.js').Cop} Cop */

/**
 * Endless escape: survive as long as you can. The wanted level climbs on its own
 * and faster when you fight back; every level sends more and faster patrol cars.
 * The run ends when your car is destroyed or the police box you in.
 */
export const ESCAPE = Object.freeze({
  hp: 100,
  heatPerSecond: 0.2,           // wanted level +1 about every 100 s on its own
  heatPerWreck: 6,
  heatPerDrone: 10,
  maxCops: [1, 2, 3, 4, 5, 6],   // by wanted level 0..5
  copSpeed: [0.66, 0.72, 0.78, 0.83, 0.87, 0.91], // share of your top speed
  spawnEvery: [8, 7, 6, 5, 4.2, 3.5],
  spawnMin: 14,                 // tiles away from you, so they never pop up in your face
  spawnMax: 26,
  radius: 13,                   // cars collide as circles
  ramDamage: 0.06,              // per px/s of closing speed above ramSafe
  ramSafe: 60,
  takedownSpeed: 230,           // ram a cop this hard and it takes a hit too
  wallDamage: 0.07,
  wallSafe: 110,
  droneZap: 8,
  heatPerWalker: 2.5,           // eight robots run over = one more star; one by accident barely shows
  heatPerCrash: 0.8,             // smashing into a civilian car hard
  civDamage: 0.5,               // civilian cars are softer than patrol cars
  repairDelay: 4,               // seconds without a scratch before the chassis starts to self-repair
  repairRate: 3,                // hp per second
  pinRadius: 46,
  pinTime: 2.5,                 // slower than pinSpeed with 2 cops on you this long = busted
  pinSpeed: 80,                 // being shoved around between them doesn't count as escaping
  score: { perSecond: 10, drift: 30, wreck: 250, drone: 120 },
  nitro: { burn: 2.5, recharge: 12 }, // seconds of boost, then seconds until it's ready again
});

/**
 * @typedef {'running' | 'busted' | 'destroyed'} EscapePhase
 * @typedef {{
 *   def: ZoneDef, car: Car, hp: number, cops: Cop[], drones: import('./drone.js').Drone[],
 *   weapon: import('./weapon.js').Weapon, wanted: import('./alert.js').Alert,
 *   phase: EscapePhase, time: number, score: number, wrecks: number,
 *   spawnIn: number, pinned: number, calm: number, nextId: number, seed: number,
 *   field: import('./flow.js').Field, fieldTile: number, police: boolean,
 *   traffic: import('./traffic.js').TrafficMap | null, civs: import('./traffic.js').Civ[], walkers: import('./traffic.js').Walker[],
 *   props: import('./props.js').Props, covered: boolean, kits: import('./pickups.js').Kit[],
 *   troopers: import('./troopers.js').Trooper[], shots: import('./troopers.js').Shot[], blockIn: number, rideIn: number,
 *   heli: import('./heli.js').Heli, nitro: { burn: number, charge: number }, barriers: import('./roadblock.js').Piece[]
 * }} Escape
 * nitro.burn: seconds of boost left (0 = off); nitro.charge: 0..1, ready at 1
 *
 * @typedef {{ type: 'crash', speed: number } | { type: 'shot' } | { type: 'ram', speed: number, by: string }
 *   | { type: 'hit' | 'wrecked' | 'spawned' | 'takedown', by: string }
 *   | { type: 'droneHit' | 'droneDown' | 'zap' | 'alarm', by: string }
 *   | { type: 'level', level: number } | { type: 'busted' } | { type: 'destroyed' }
 *   | { type: 'crunch', speed: number, by: string } | { type: 'walkerHit' | 'dodged', by: string }
 *   | { type: 'smash', kind: string, x: number, y: number } | { type: 'tunnel', inside: boolean }
 *   | { type: 'repair', amount: number, x: number, y: number }
 *   | { type: 'roadblock', x: number, y: number } | { type: 'trooperShot' | 'trooperHit' | 'trooperDown', by: string }
 *   | { type: 'blasted' } | { type: 'rider', kind: 'scooter' | 'bike' } | { type: 'heli', what: 'arrived' | 'crashed' | 'lit' | 'lost' | 'hit' | 'down' }
 *   | { type: 'nitro', on: boolean }} EscapeEvent
 */

/** Lane rules are worked out once per map. @type {WeakMap<ZoneDef, import('./traffic.js').TrafficMap>} */
const trafficMaps = new WeakMap();

/**
 * @param {ZoneDef} def
 * @param {{ seed?: number, police?: boolean, traffic?: boolean }} [opts] police / traffic: false empties the city, for driving tests
 * @returns {Escape}
 */
export function createEscape(def, { seed = 1, police = true, traffic = true } = {}) {
  if (traffic && !trafficMaps.has(def)) trafficMaps.set(def, createTrafficMap(def));
  const car = createCar(def.spawn.x, def.spawn.y, def.spawn.angle);
  return {
    def,
    car,
    hp: ESCAPE.hp,
    cops: [],
    drones: police ? def.drones.map((d) => createDrone(d.id, d.path, d.loop)) : [],
    weapon: createWeapon(),
    wanted: createAlert(),
    phase: 'running',
    time: 0,
    score: 0,
    wrecks: 0,
    covered: false,
    kits: createKits(def),
    troopers: [],
    shots: [],
    blockIn: 4,
    rideIn: 6,
    heli: createHeli(),
    nitro: { burn: 0, charge: 1 },
    barriers: [],
    spawnIn: 2,
    pinned: 0,
    calm: 0,
    nextId: 1,
    seed,
    field: distanceField(def.grid, car),
    fieldTile: tileIndex(def.grid, car.x, car.y),
    police,
    traffic: traffic ? /** @type {import('./traffic.js').TrafficMap} */ (trafficMaps.get(def)) : null,
    civs: [],
    walkers: [],
    props: createProps(def),
  };
}

/** Deterministic random in [0, 1): same seed, same run. Mulberry32. */
function random(/** @type {Escape} */ e) {
  let t = (e.seed = (e.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const wantedLevel = (/** @type {Escape} */ e) => alertLevel(e.wanted);
export const activeCops = (/** @type {Escape} */ e) => e.cops.filter((c) => c.state === 'chase').length;

/**
 * Picks a street tile between spawnMin and spawnMax steps from the player.
 * @param {Escape} e
 * @returns {Cop | null}
 */
function spawnCop(e) {
  const { grid } = e.def;
  /** @type {number[]} */
  const options = [];
  e.field.dist.forEach((d, i) => {
    if (d >= ESCAPE.spawnMin && d <= ESCAPE.spawnMax) options.push(i);
  });
  for (let tries = 0; tries < 8 && options.length; tries++) {
    const i = options[Math.floor(random(e) * options.length)];
    const cx = i % grid.cols;
    const x = (cx + 0.5) * grid.tile;
    const y = ((i - cx) / grid.cols + 0.5) * grid.tile;
    if (e.cops.some((c) => Math.hypot(c.car.x - x, c.car.y - y) < ESCAPE.radius * 4)) continue;
    const cop = createCop(`cop${e.nextId++}`, x, y, Math.atan2(e.car.y - y, e.car.x - x));
    e.cops.push(cop);
    return cop;
  }
  return null;
}

/**
 * Pushes two overlapping cars apart (never into walls) and bounces their velocities.
 * @param {Car} a
 * @param {Car} b
 * @param {import('./grid.js').Grid} grid
 * @returns {number} closing speed at impact, 0 if they don't touch
 */
export function collideCars(a, b, grid) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = ESCAPE.radius * 2;
  if (d >= min) return 0;
  const nx = d > 0 ? dx / d : 1;
  const ny = d > 0 ? dy / d : 0;
  const push = (min - d) / 2;
  moveBox(grid, a, -nx * push, -ny * push);
  moveBox(grid, b, nx * push, ny * push);
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return 0;
  // Equal masses, a bit of bounce.
  const j = closing * 0.8;
  a.vx -= nx * j;
  a.vy -= ny * j;
  b.vx += nx * j;
  b.vy += ny * j;
  return closing;
}

/** @param {Escape} e @param {number} amount @param {EscapeEvent[]} events */
function damage(e, amount, events) {
  if (amount <= 0 || e.phase !== 'running') return;
  e.calm = 0;
  e.hp = Math.max(0, e.hp - amount);
  if (e.hp === 0) {
    e.phase = 'destroyed';
    events.push({ type: 'destroyed' });
  }
}

/**
 * Advances the run by one fixed step.
 * @param {Escape} e mutated
 * @param {import('./car.js').Controls} ctl
 * @param {number} dt
 * @returns {EscapeEvent[]}
 */
export function stepEscape(e, ctl, dt) {
  /** @type {EscapeEvent[]} */
  const events = [];
  const { grid } = e.def;
  const over = e.phase !== 'running';
  // When the run is over the world keeps moving, but you no longer drive.
  const you = over ? { throttle: 0, steer: 0, handbrake: true } : ctl;
  const levelBefore = wantedLevel(e);
  const covered = isCovered(e.def, e.car.x, e.car.y);
  if (covered !== e.covered) {
    e.covered = covered;
    events.push({ type: 'tunnel', inside: covered });
  }

  if (!over) {
    e.time += dt;
    // Under a tunnel roof nobody up there sees you, so the heat stops climbing.
    if (e.police && !covered) raiseAlert(e.wanted, ESCAPE.heatPerSecond * dt);
  }

  // Nitro: hold it to fire it when the gauge is full; it burns for a couple of seconds, then refills.
  const n = e.nitro;
  if (n.burn > 0) {
    n.burn = Math.max(0, n.burn - dt);
    if (n.burn === 0) events.push({ type: 'nitro', on: false });
  } else if (n.charge < 1) n.charge = Math.min(1, n.charge + dt / ESCAPE.nitro.recharge);
  else if (!over && ctl.boost) {
    n.burn = ESCAPE.nitro.burn;
    n.charge = 0;
    events.push({ type: 'nitro', on: true });
  }
  const impact = updateCar(e.car, { ...you, boost: n.burn > 0, throttle: n.burn > 0 ? Math.max(you.throttle, 0.6) : you.throttle }, grid, dt);
  if (impact > 60) events.push({ type: 'crash', speed: impact });
  damage(e, (impact - ESCAPE.wallSafe) * ESCAPE.wallDamage, events);

  // Shooting: bolts hit cops and drones alike.
  if (!over && updateTrigger(e.weapon, e.car, Boolean(ctl.fire), dt)) events.push({ type: 'shot' });
  // The helicopter flies over the street: any bolt that passes under it hits it.
  if (e.heli.state === 'hunt') {
    const h = e.heli;
    e.weapon.bolts = e.weapon.bolts.filter((b) => {
      if (Math.hypot(b.x - h.x, b.y - h.y) > HELI.hitRadius) return true;
      events.push({ type: 'heli', what: 'hit' });
      if (hitHeli(h)) {
        events.push({ type: 'heli', what: 'down' });
        e.score += HELI.score;
        raiseAlert(e.wanted, HELI.heat);
      }
      return false;
    });
  }
  /** @type {({ x: number, y: number, cop?: Cop, drone?: import('./drone.js').Drone, trooper?: import('./troopers.js').Trooper })[]} */
  const targets = [
    ...e.troopers.filter((t) => t.state === 'guard').map((trooper) => ({ x: trooper.x, y: trooper.y, trooper })),
    ...e.cops.filter((c) => c.state === 'chase').map((cop) => ({ x: cop.car.x, y: cop.car.y, cop })),
    ...e.drones.filter((d) => d.state !== 'downed').map((drone) => ({ x: drone.x, y: drone.y, drone })),
  ];
  for (const t of updateBolts(e.weapon, grid, targets, () => true, dt)) {
    if (t.trooper) {
      knock(t.trooper, { x: t.trooper.x - 1, y: t.trooper.y, vx: 120, vy: 0 });
      events.push({ type: 'trooperDown', by: t.trooper.id });
      e.score += TROOPER.score;
    } else if (t.cop) {
      events.push({ type: 'hit', by: t.cop.id });
      if (hitCop(t.cop)) wreck(e, t.cop, events);
    } else if (t.drone) {
      events.push({ type: 'droneHit', by: t.drone.id });
      if (hitDrone(t.drone, e.car) === 'downed') {
        events.push({ type: 'droneDown', by: t.drone.id });
        e.score += ESCAPE.score.drone;
        raiseAlert(e.wanted, ESCAPE.heatPerDrone);
      }
    }
  }

  // The distance field only changes when you change tile.
  const tileNow = tileIndex(grid, e.car.x, e.car.y);
  if (tileNow !== e.fieldTile) {
    e.field = distanceField(grid, e.car);
    e.fieldTile = tileNow;
  }

  const level = wantedLevel(e);
  const topSpeed = CAR.maxSpeed * Math.min(1.05, ESCAPE.copSpeed[level] + (e.heli.lit ? HELI.copBoost : 0));
  for (const cop of e.cops) {
    if (cop.state !== 'parked') continue;
    // The checkpoint car pulls out after you once you're on top of it, or gets bored waiting.
    cop.wreckFor -= dt;
    if (cop.wreckFor <= 0 || Math.hypot(cop.car.x - e.car.x, cop.car.y - e.car.y) < 90) {
      cop.state = 'chase';
      cop.wreckFor = 0;
      cop.cooldown = 1;
    }
  }
  e.cops = e.cops.filter((cop) => {
    const ctlCop = over ? { throttle: 0, steer: 0, handbrake: true } : copControls(cop, e.car, e.field, grid, topSpeed, dt);
    return !updateCop(cop, ctlCop, grid, dt);
  });

  // Car to car contacts.
  for (let i = 0; i < e.cops.length; i++) {
    const cop = e.cops[i];
    // Measured before the bounce: were you driving nose first into them?
    const yours = e.car.vx * Math.cos(e.car.angle) + e.car.vy * Math.sin(e.car.angle);
    const closing = collideCars(e.car, cop.car, grid);
    if (closing > ESCAPE.ramSafe && cop.cooldown <= 0) {
      cop.cooldown = COP.ramCooldown;
      events.push({ type: 'ram', speed: closing, by: cop.id });
      damage(e, (closing - ESCAPE.ramSafe) * ESCAPE.ramDamage, events);
      // Hitting them nose first at full speed hurts them too.
      if (closing > ESCAPE.takedownSpeed && yours > 0 && hitCop(cop, COP.hp)) {
        events.push({ type: 'takedown', by: cop.id });
        wreck(e, cop, events);
      }
    }
    for (let j = i + 1; j < e.cops.length; j++) collideCars(cop.car, e.cops[j].car, grid);
  }

  if (e.traffic) stepTraffic(e, e.traffic, events, dt);

  // Lamps, fences, benches and bins: you, the police and wrecks all knock them flying.
  for (const p of smashProps(e.props, e.car)) events.push({ type: 'smash', kind: p.kind, x: p.x, y: p.y });
  for (const cop of e.cops) smashProps(e.props, cop.car);
  for (const p of smashPieces(e.barriers, e.car)) {
    events.push({ type: 'smash', kind: p.kind, x: p.x, y: p.y });
    damage(e, BLOCK[p.kind].damage, events);
  }
  for (const cop of e.cops) smashPieces(e.barriers, cop.car);
  e.barriers = updatePieces(e.barriers, e.car, TROOPER.despawn * grid.tile, dt);
  updateProps(e.props, dt);

  const kit = updateKits(e.kits, e.car, e.phase === 'running' && e.hp < ESCAPE.hp, dt);
  if (kit) {
    const amount = Math.min(KITS.heal, ESCAPE.hp - e.hp);
    e.hp += amount;
    events.push({ type: 'repair', amount, x: kit.x, y: kit.y });
  }

  const boost = droneBoost(e.wanted);
  for (const d of e.drones) {
    const ev = updateDrone(d, e.car, grid, dt, boost, covered);
    if (ev === 'alarm') events.push({ type: 'alarm', by: d.id });
    if (ev === 'caught') {
      // Drones can't stop you on their own: they zap you, recharge a moment and keep following.
      d.glued = -1.5;
      events.push({ type: 'zap', by: d.id });
      damage(e, ESCAPE.droneZap, events);
    }
  }

  if (e.police) stepPoliceExtras(e, covered, level, over, events, dt);

  if (!over && e.police) {
    e.spawnIn -= dt;
    if (e.spawnIn <= 0 && activeCops(e) < ESCAPE.maxCops[level]) {
      const cop = spawnCop(e);
      if (cop) events.push({ type: 'spawned', by: cop.id });
      e.spawnIn = ESCAPE.spawnEvery[level];
    }
  }

  if (e.phase === 'running') {
    const near = e.cops.filter((c) => c.state === 'chase' && Math.hypot(c.car.x - e.car.x, c.car.y - e.car.y) < ESCAPE.pinRadius).length;
    e.pinned = near >= 2 && speedOf(e.car) < ESCAPE.pinSpeed ? e.pinned + dt : Math.max(0, e.pinned - dt);
    if (e.pinned >= ESCAPE.pinTime) {
      e.phase = 'busted';
      events.push({ type: 'busted' });
    }
    // Shake them off and the car patches itself up: rewards escaping, not just surviving hits.
    e.calm += dt;
    if (e.calm > ESCAPE.repairDelay && e.hp < ESCAPE.hp) e.hp = Math.min(ESCAPE.hp, e.hp + ESCAPE.repairRate * dt);
    e.score += ESCAPE.score.perSecond * (1 + level) * dt;
    if (e.car.drifting && speedOf(e.car) > 150) e.score += ESCAPE.score.drift * dt;
  }

  const levelAfter = wantedLevel(e);
  if (levelAfter !== levelBefore) events.push({ type: 'level', level: levelAfter });
  return events;
}

/**
 * Troopers on foot, their shots, and the helicopter.
 * @param {Escape} e @param {boolean} covered @param {number} level @param {boolean} over @param {EscapeEvent[]} events @param {number} dt
 */
function stepPoliceExtras(e, covered, level, over, events, dt) {
  const { grid } = e.def;
  // Roadblocks ahead of you, from two stars up.
  if (!over && TROOPER.max[level] > 0) {
    e.blockIn -= dt;
    const standing = e.troopers.filter((t) => t.state === 'guard' && t.ride === 'foot').length;
    if (e.blockIn <= 0 && standing + TROOPER.squad[level] <= TROOPER.max[level]) {
      const spot = roadblockSpot(e.field, grid, e.car, () => random(e));
      if (spot) {
        events.push({ type: 'roadblock', x: spot.x, y: spot.y });
        // Barriers across the street, cones in front, a patrol car behind, troopers in cover.
        const a = Math.atan2(e.car.y - spot.y, e.car.x - spot.x);
        const lay = layRoadblock(grid, spot, a, () => random(e), level >= 5, () => `bar${e.nextId++}`);
        e.barriers.push(...lay.pieces);
        if (lay.car && !e.cops.some((c) => Math.hypot(c.car.x - spot.x, c.car.y - spot.y) < 60)) {
          const cop = createCop(`cop${e.nextId++}`, lay.car.x, lay.car.y, lay.car.angle);
          cop.state = 'parked';
          cop.wreckFor = 30;
          e.cops.push(cop);
        }
        for (const g of lay.guards.slice(0, TROOPER.squad[level])) {
          if (!isSolidAtGrid(grid, g.x, g.y)) e.troopers.push(createTrooper(`trooper${e.nextId++}`, g.x, g.y, a));
        }
      }
      e.blockIn = TROOPER.every[level];
    }
  }
  // Riders come in from behind on e-scooters and cyber-bikes.
  if (!over && RIDER.max[level] > 0) {
    e.rideIn -= dt;
    const riding = e.troopers.filter((t) => t.ride !== 'foot' && t.state === 'guard').length;
    if (e.rideIn <= 0 && riding < RIDER.max[level]) {
      const spot = riderSpot(e.field, grid, e.car, () => random(e));
      if (spot) {
        const kind = random(e) < RIDER.bikeShare[level] ? 'bike' : 'scooter';
        const t = createTrooper(`trooper${e.nextId++}`, spot.x, spot.y, Math.atan2(e.car.y - spot.y, e.car.x - spot.x), kind);
        t.speed = kind === 'bike' ? 150 : 90;
        e.troopers.push(t);
        events.push({ type: 'rider', kind });
      }
      e.rideIn = RIDER.every[level];
    }
  }
  const far = TROOPER.despawn * grid.tile;
  e.troopers = e.troopers.filter((t) => {
    const hidden = covered && !isCovered(e.def, t.x, t.y);
    const r = over ? null : updateTrooper(t, e.car, grid, hidden, level, e.shots, dt, e.field);
    if (r === 'hit') {
      events.push({ type: 'trooperHit', by: t.id });
      raiseAlert(e.wanted, TROOPER.heatRunOver);
      e.score += TROOPER.score;
    }
    if (r === 'shot') events.push({ type: 'trooperShot', by: t.id });
    // Patrol cars knock their own troopers over too.
    if (t.state === 'guard' && t.ride === 'foot') for (const c of e.cops) if (Math.hypot(c.car.x - t.x, c.car.y - t.y) < TROOPER.hitRadius + c.car.half && Math.hypot(c.car.vx, c.car.vy) > 60) knock(t, c.car);
    return r !== 'gone' && Math.hypot(t.x - e.car.x, t.y - e.car.y) < far;
  });
  const hits = updateShots(e.shots, e.car, grid, dt);
  for (let i = 0; i < hits; i++) {
    events.push({ type: 'blasted' });
    damage(e, TROOPER.shotDamage, events);
  }

  // Helicopter: comes in from behind you, close enough to be on your tail in a few seconds.
  const back = Math.atan2(-e.car.vy || -Math.sin(e.car.angle), -e.car.vx || -Math.cos(e.car.angle));
  const entry = { x: e.car.x + Math.cos(back) * 700, y: e.car.y + Math.sin(back) * 700 };
  const ev = updateHeli(e.heli, e.car, over ? 0 : level, covered, entry, dt);
  if (ev) events.push({ type: 'heli', what: ev });
  if (e.heli.lit && !over) raiseAlert(e.wanted, HELI.heatLit * dt);
}

const isSolidAtGrid = (/** @type {import('./grid.js').Grid} */ g, /** @type {number} */ x, /** @type {number} */ y) => {
  const cx = Math.floor(x / g.tile), cy = Math.floor(y / g.tile);
  return cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows || g.solid[cy * g.cols + cx] === 1;
};

/** @param {Escape} e @param {Cop} cop @param {EscapeEvent[]} events */
function wreck(e, cop, events) {
  events.push({ type: 'wrecked', by: cop.id });
  e.wrecks++;
  e.score += ESCAPE.score.wreck * (1 + wantedLevel(e));
  raiseAlert(e.wanted, ESCAPE.heatPerWreck);
}

/**
 * Civilian cars and pedestrians: move them, crash them, keep a crowd around the player.
 * @param {Escape} e
 * @param {import('./traffic.js').TrafficMap} m
 * @param {EscapeEvent[]} events
 * @param {number} dt
 */
function stepTraffic(e, m, events, dt) {
  const { grid } = e.def;
  const rnd = () => random(e);
  const obstacles = [e.car, ...e.cops.map((c) => c.car), ...e.civs.map((v) => v.car)];
  e.civs = e.civs.filter((v) => updateCiv(v, m, grid, obstacles, rnd, dt));

  for (const v of e.civs) {
    if (v.ride) {
      // Two wheels don't stop a car: anything that hits them sends them flying.
      if (v.state !== 'drive') continue;
      const hitBy = [e.car, ...e.cops.map((c) => c.car)].find((c) => Math.hypot(c.x - v.car.x, c.y - v.car.y) < TRAFFIC.hitRadius + c.half && Math.hypot(c.vx, c.vy) > 40);
      if (!hitBy) continue;
      flingCiv(v, hitBy);
      if (hitBy === e.car) {
        events.push({ type: 'walkerHit', by: v.id });
        if (e.police) raiseAlert(e.wanted, ESCAPE.heatPerWalker);
      }
      continue;
    }
    const closing = collideCars(e.car, v.car, grid);
    if (closing > 40) {
      const fresh = v.state === 'drive';
      wreckCiv(v);
      if (fresh) {
        events.push({ type: 'crunch', speed: closing, by: v.id });
        damage(e, (closing - ESCAPE.ramSafe) * ESCAPE.ramDamage * ESCAPE.civDamage, events);
        if (closing > 120 && e.police) raiseAlert(e.wanted, ESCAPE.heatPerCrash);
      }
    }
    // Patrol cars plough through traffic too.
    for (const cop of e.cops) if (collideCars(cop.car, v.car, grid) > 60) wreckCiv(v);
  }
  for (let i = 0; i < e.civs.length; i++) {
    if (e.civs[i].ride) continue;
    for (let j = i + 1; j < e.civs.length; j++) if (!e.civs[j].ride) collideCars(e.civs[i].car, e.civs[j].car, grid);
  }

  e.walkers = e.walkers.filter((w) => {
    const r = updateWalker(w, m, e.car, rnd, dt);
    if (r === 'hit') {
      events.push({ type: 'walkerHit', by: w.id });
      if (e.police) raiseAlert(e.wanted, ESCAPE.heatPerWalker);
    }
    if (r === 'dodged') events.push({ type: 'dodged', by: w.id });
    return r !== 'gone';
  });

  // Keep the street busy around the player: drop what's far, add one of each per step.
  const far = TRAFFIC.despawn * m.tile;
  const near = (/** @type {{ x: number, y: number }} */ p) => Math.hypot(p.x - e.car.x, p.y - e.car.y) < far;
  e.civs = e.civs.filter((v) => near(v.car));
  e.walkers = e.walkers.filter((w) => near(w));
  if (e.civs.length < TRAFFIC.cars) {
    const i = spawnTile(m, e.car, (k) => m.road[k] === 1, rnd, obstacles);
    const v = i >= 0 ? createCiv(m, i, `civ${e.nextId++}`, rnd) : null;
    if (v) e.civs.push(v);
  }
  if (e.walkers.length < TRAFFIC.walkers) {
    const i = spawnTile(m, e.car, (k) => m.walk[k] === 1, rnd, e.walkers.slice(-8), TRAFFIC.walkerNear);
    if (i >= 0) e.walkers.push(createWalker(m, i, `bot${e.nextId++}`, rnd));
  }
}
