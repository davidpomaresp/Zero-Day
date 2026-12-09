// @ts-check

/** @typedef {import('./car.js').Car} Car */

/**
 * The AXIOM helicopter. It turns up at five stars and hangs over you with a
 * searchlight. While you're in the light, the patrol cars drive faster and the
 * heat keeps climbing. Tunnels hide you; shoot it enough and it goes down.
 */
export const HELI = Object.freeze({
  level: 5,           // wanted level it shows up at
  speed: 290,         // px/s: almost your top speed, so it really chases you
  lightRadius: 40,    // px on the ground
  lightOn: 5,         // the searchlight sweeps for this long...
  lightOff: 4,        // ...then goes dark for this long while it repositions
  lightLag: 3,        // how quickly the light catches up (1/s)
  hp: 10,
  downTime: 25,       // seconds before a new one comes
  altitude: 200,      // px, for drawing and for bolts: only bolts fired at it can hit
  hitRadius: 40,
  heatLit: 0.6,       // extra heat per second while lit
  copBoost: 0.08,     // share of top speed patrol cars gain while you're lit
  score: 600,
  heat: 15,
});

/**
 * @typedef {{ x: number, y: number, angle: number, lightX: number, lightY: number,
 *   hp: number, state: 'away' | 'hunt' | 'falling' | 'down', timer: number, lit: boolean, z: number, beam: boolean, beamFor: number }} Heli
 */

/** @returns {Heli} */
export function createHeli() {
  return { x: 0, y: 0, angle: 0, lightX: 0, lightY: 0, hp: HELI.hp, state: 'away', timer: 0, lit: false, z: HELI.altitude, beam: false, beamFor: 2 };
}

/**
 * @param {Heli} h mutated
 * @param {Car} car
 * @param {number} level wanted level
 * @param {boolean} hidden car under a roof
 * @param {{ x: number, y: number }} entry where it flies in from when it shows up
 * @param {number} dt
 * @returns {'arrived' | 'crashed' | 'lit' | 'lost' | null}
 */
export function updateHeli(h, car, level, hidden, entry, dt) {
  if (h.state === 'down') {
    h.timer -= dt;
    if (h.timer <= 0) h.state = 'away';
    return null;
  }
  if (h.state === 'falling') {
    h.z -= 160 * dt;
    h.angle += 4 * dt;
    if (h.z <= 0) {
      h.z = 0;
      h.state = 'down';
      h.timer = HELI.downTime;
      return 'crashed';
    }
    return null;
  }
  if (h.state === 'away') {
    if (level < HELI.level) return null;
    Object.assign(h, { x: entry.x, y: entry.y, lightX: entry.x, lightY: entry.y, hp: HELI.hp, state: 'hunt', z: HELI.altitude, lit: false, beam: false, beamFor: 2 });
    return 'arrived';
  }
  // Hunting: fly towards a point just ahead of the car.
  const tx = car.x + car.vx * 0.6, ty = car.y + car.vy * 0.6;
  const dx = tx - h.x, dy = ty - h.y;
  const d = Math.hypot(dx, dy);
  if (d > 1) {
    const step = Math.min(d, HELI.speed * dt);
    h.x += (dx / d) * step;
    h.y += (dy / d) * step;
    h.angle = Math.atan2(dy, dx);
  }
  // The searchlight comes and goes: on for a sweep, then dark for a while.
  h.beamFor -= dt;
  if (h.beamFor <= 0) {
    h.beam = !h.beam;
    h.beamFor = h.beam ? HELI.lightOn : HELI.lightOff;
  }
  // The light swings towards the car, but only within reach of the helicopter.
  const k = 1 - Math.exp(-HELI.lightLag * dt);
  if (!hidden) {
    h.lightX += (car.x - h.lightX) * k;
    h.lightY += (car.y - h.lightY) * k;
  }
  const reach = 160;
  const lx = h.lightX - h.x, ly = h.lightY - h.y;
  const ll = Math.hypot(lx, ly);
  if (ll > reach) {
    h.lightX = h.x + (lx / ll) * reach;
    h.lightY = h.y + (ly / ll) * reach;
  }
  const lit = h.beam && !hidden && Math.hypot(car.x - h.lightX, car.y - h.lightY) < HELI.lightRadius;
  const was = h.lit;
  h.lit = lit;
  if (lit && !was) return 'lit';
  if (!lit && was) return 'lost';
  return null;
}

/** @param {Heli} h @returns {boolean} true if this hit brought it down */
export function hitHeli(h) {
  if (h.state !== 'hunt') return false;
  h.hp -= 1;
  if (h.hp > 0) return false;
  h.state = 'falling';
  h.lit = false;
  return true;
}
