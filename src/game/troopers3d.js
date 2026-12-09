// @ts-check
import * as THREE from 'three';
import { bake } from './robots.js';
import { hash } from './textures.js';
import { S, yaw } from './space.js';

/** @typedef {import('../core/troopers.js').Trooper} Trooper */

/**
 * AXIOM troopers, rebuilt as rigs: hips, knees, shoulders and head move on their own,
 * so they walk, breathe, raise the rifle and lean into corners on their scooters and
 * bikes. Dark armour, silver trim, red light. Each one is built from a seed, so a
 * squad mixes builds, helmets and paint.
 */
const PAINT = [
  { armour: 0x17171d, under: 0x0b0b0f, trim: 0xb9bec9, light: 0xff1f3d },  // black and silver
  { armour: 0xb4b9c4, under: 0x121217, trim: 0x2b2b33, light: 0xff2a2a },  // silver
  { armour: 0x3a3d47, under: 0x101013, trim: 0x8e101e, light: 0xff3a4e },  // gunmetal and crimson
  { armour: 0x7d0d19, under: 0x0d0d10, trim: 0xc9ced8, light: 0xff6a5a },  // red officer
  { armour: 0x24252c, under: 0x0b0b0f, trim: 0x9c1424, light: 0xff4030 },  // graphite
];
const BUILDS = [
  { name: 'enforcer', chest: [0.5, 0.62, 0.68], legW: 0.2, armW: 0.17, head: 0.36 },
  { name: 'ranger', chest: [0.36, 0.6, 0.5], legW: 0.15, armW: 0.13, head: 0.3 },
  { name: 'sentinel', chest: [0.44, 0.52, 0.58], legW: 0.18, armW: 0.15, head: 0.32 },
];
const HIP = 0.92;
const SCALE = 1.5;

const lit = (/** @type {number} */ color, metal = 0.7) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: 0.35 });
const glow = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color });

/**
 * @param {THREE.Group} g
 * @returns {(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => THREE.Mesh}
 */
const adder = (g) => (geo, mat, x, y, z) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
  return m;
};

/** A pivot whose child is a baked part. @param {THREE.Group} part @param {number} x @param {number} y @param {number} z */
function pivot(part, x, y, z) {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  p.add(bake(part));
  return p;
}

/** @param {number} seed @param {'foot' | 'scooter' | 'bike'} ride */
export function createTrooperRig(seed, ride) {
  const r = (/** @type {number} */ k) => hash(seed, k);
  const paint = PAINT[Math.floor(r(1) * PAINT.length)];
  const build = BUILDS[Math.floor(r(2) * BUILDS.length)];
  const armour = lit(paint.armour), under = lit(paint.under, 0.5), trim = lit(paint.trim, 0.9), light = glow(paint.light);
  const [cd, ch, cw] = build.chest;

  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);
  const body = new THREE.Group();
  lean.add(body);

  // Pelvis and torso: one piece that bobs and breathes.
  const torsoParts = new THREE.Group();
  const t = adder(torsoParts);
  t(new THREE.BoxGeometry(cd * 0.8, 0.2, cw * 0.75), under, 0, 0.02, 0);
  t(new THREE.BoxGeometry(cd * 0.7, 0.22, cw * 0.6), under, 0, 0.2, 0); // waist
  t(new THREE.BoxGeometry(cd, ch, cw), armour, 0, 0.3 + ch / 2, 0);
  t(new THREE.BoxGeometry(0.04, ch * 0.5, cw * 0.55), trim, cd / 2 + 0.01, 0.38 + ch / 2, 0); // chest plate edge
  t(new THREE.BoxGeometry(0.03, 0.05, cw * 0.5), light, cd / 2 + 0.03, 0.32 + ch * 0.72, 0);
  t(new THREE.BoxGeometry(cd * 0.9, 0.06, cw + 0.02), trim, 0, 0.3, 0); // belt
  t(new THREE.BoxGeometry(0.2, ch * 0.7, cw * 0.6), under, -cd / 2 - 0.08, 0.3 + ch / 2, 0); // power pack
  t(new THREE.BoxGeometry(0.03, ch * 0.4, 0.04), light, -cd / 2 - 0.19, 0.3 + ch / 2, cw * 0.18);
  if (build.name === 'enforcer') {
    // Heavy collar.
    t(new THREE.BoxGeometry(cd * 0.9, 0.12, cw * 0.7), trim, 0, 0.32 + ch, 0);
  }
  if (r(3) < 0.4) {
    // A short tabard hanging at the front, in the trim colour.
    t(new THREE.BoxGeometry(0.03, 0.34, cw * 0.4), trim, cd * 0.42, -0.12, 0);
  }
  const torso = pivot(torsoParts, 0, HIP - 0.05, 0);
  body.add(torso);
  const top = HIP - 0.05 + 0.3 + ch;

  // Head on a neck pivot, so it can track you.
  const headParts = new THREE.Group();
  const h = adder(headParts);
  const hs = build.head;
  const helmet = Math.floor(r(4) * 4);
  if (helmet === 0) {
    // Dome with a wraparound visor.
    h(new THREE.SphereGeometry(hs * 0.55, 14, 10), armour, 0, hs * 0.5, 0);
    h(new THREE.TorusGeometry(hs * 0.5, 0.035, 4, 18, Math.PI * 1.1).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.55), light, 0, hs * 0.48, 0);
  } else if (helmet === 1) {
    // Long crested helmet, visor slit.
    h(new THREE.BoxGeometry(hs * 1.25, hs * 0.9, hs * 0.85), armour, -0.03, hs * 0.48, 0);
    h(new THREE.BoxGeometry(hs * 1.1, 0.08, 0.05), trim, -0.04, hs * 0.98, 0);
    h(new THREE.BoxGeometry(0.03, 0.05, hs * 0.75), light, hs * 0.6, hs * 0.5, 0);
  } else if (helmet === 2) {
    // Flat wedge head with a single horizontal slit, very machine.
    h(new THREE.BoxGeometry(hs * 0.95, hs * 0.6, hs * 1.15), armour, 0, hs * 0.4, 0);
    h(new THREE.BoxGeometry(hs * 0.6, hs * 0.3, hs * 0.9), under, -0.05, hs * 0.78, 0);
    h(new THREE.BoxGeometry(0.03, 0.04, hs * 1.05), light, hs * 0.48, hs * 0.42, 0);
  } else {
    // Round helmet with one big red eye.
    h(new THREE.CylinderGeometry(hs * 0.48, hs * 0.5, hs * 0.85, 14), armour, 0, hs * 0.45, 0);
    h(new THREE.CylinderGeometry(hs * 0.5, hs * 0.5, 0.05, 14), trim, 0, hs * 0.9, 0);
    h(new THREE.SphereGeometry(0.075, 10, 8), light, hs * 0.45, hs * 0.48, 0);
  }
  h(new THREE.BoxGeometry(0.1, 0.1, 0.12), under, 0, 0.02, 0); // neck
  if (r(5) < 0.45) h(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 4), trim, -0.08, hs + 0.1, hs * 0.25); // antenna
  const head = pivot(headParts, build.name === 'sentinel' ? 0.06 : 0, top, 0);
  body.add(head);

  // Legs: thigh on the hip, shin on the knee, so the knee actually bends.
  /** @param {number} side */
  const leg = (side) => {
    const thighParts = new THREE.Group();
    const a = adder(thighParts);
    a(new THREE.BoxGeometry(build.legW, 0.44, build.legW), under, 0, -0.22, 0);
    a(new THREE.BoxGeometry(build.legW + 0.06, 0.24, build.legW + 0.04), armour, 0.02, -0.17, 0);
    const thigh = pivot(thighParts, 0, HIP, side * cw * 0.26);
    const shinParts = new THREE.Group();
    const b = adder(shinParts);
    b(new THREE.BoxGeometry(build.legW * 0.9, 0.42, build.legW * 0.9), under, 0, -0.21, 0);
    b(new THREE.BoxGeometry(build.legW + 0.05, 0.28, build.legW + 0.03), armour, 0.03, -0.18, 0); // greave
    b(new THREE.BoxGeometry(0.1, 0.1, build.legW + 0.06), trim, 0.06, 0.0, 0); // knee cap
    b(new THREE.BoxGeometry(0.34, 0.09, build.legW + 0.06), armour, 0.06, -0.44, 0); // boot
    const shin = pivot(shinParts, 0, -0.44, 0);
    thigh.add(shin);
    body.add(thigh);
    return { thigh, shin };
  };
  const legs = [leg(-1), leg(1)];

  // Arms: the right one carries the rifle, pointing along the arm.
  const shoulderY = top - 0.12;
  /** @param {number} side */
  const arm = (side) => {
    const parts = new THREE.Group();
    const a = adder(parts);
    a(new THREE.BoxGeometry(build.armW + 0.1, 0.2, build.armW + 0.12), side > 0 && build.name !== 'ranger' ? trim : armour, 0, 0.0, 0); // pauldron
    a(new THREE.BoxGeometry(build.armW, 0.6, build.armW), under, 0, -0.32, 0);
    a(new THREE.BoxGeometry(build.armW + 0.04, 0.26, build.armW + 0.04), armour, 0, -0.45, 0); // gauntlet
    if (side > 0) {
      a(new THREE.BoxGeometry(0.1, 0.9, 0.1), under, 0.06, -0.78, -side * 0.06); // rifle, along the arm
      a(new THREE.BoxGeometry(0.14, 0.3, 0.12), trim, 0.06, -0.6, -side * 0.06);
      a(new THREE.BoxGeometry(0.05, 0.05, 0.05), light, 0.06, -1.24, -side * 0.06); // muzzle
    }
    const p = pivot(parts, 0, shoulderY, side * (cw / 2 + build.armW / 2));
    body.add(p);
    return p;
  };
  const arms = [arm(-1), arm(1)];

  // The ride, if any.
  /** @type {THREE.Group | null} */
  let vehicle = null;
  /** @type {THREE.Object3D[]} */
  const wheels = [];
  if (ride !== 'foot') {
    const vg = new THREE.Group();
    const v = adder(vg);
    const frame = lit(0x111116, 0.8), chrome = lit(0xc8ccd6, 1);
    if (ride === 'scooter') {
      v(new THREE.BoxGeometry(1.1, 0.08, 0.34), frame, 0, 0.2, 0);
      v(new THREE.BoxGeometry(1.0, 0.03, 0.06), light, 0, 0.16, 0.17);
      v(new THREE.BoxGeometry(1.0, 0.03, 0.06), light, 0, 0.16, -0.17);
      v(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), chrome, 0.55, 0.8, 0).rotation.z = 0.2;
      v(new THREE.BoxGeometry(0.06, 0.06, 0.7), frame, 0.44, 1.38, 0);
      v(new THREE.BoxGeometry(0.05, 0.08, 0.14), glow(0xffeedd), 0.66, 0.5, 0);
    } else {
      // Cyber-bike: long low fairing over two hubless glowing rings.
      v(new THREE.BoxGeometry(2.4, 0.42, 0.5), frame, 0, 0.78, 0).rotation.z = 0.04;
      v(new THREE.BoxGeometry(1.1, 0.3, 0.56), lit(paint.armour), 0.75, 0.98, 0).rotation.z = -0.25; // tank
      v(new THREE.BoxGeometry(0.8, 0.12, 0.4), under, -0.45, 1.02, 0); // seat
      v(new THREE.BoxGeometry(0.6, 0.35, 0.52), lit(paint.armour), 1.35, 0.95, 0).rotation.z = -0.5; // nose
      v(new THREE.BoxGeometry(2.2, 0.04, 0.04), light, 0.05, 0.6, 0.26);
      v(new THREE.BoxGeometry(2.2, 0.04, 0.04), light, 0.05, 0.6, -0.26);
      v(new THREE.BoxGeometry(0.05, 0.1, 0.42), light, -1.2, 0.92, 0); // tail light
      v(new THREE.BoxGeometry(0.05, 0.08, 0.3), glow(0xffeedd), 1.62, 0.95, 0);
      v(new THREE.BoxGeometry(0.1, 0.08, 0.9), chrome, 0.9, 1.25, 0); // bars
    }
    vehicle = bake(vg);
    // Wheels stay separate so they can spin.
    const ringR = ride === 'bike' ? 0.5 : 0.18;
    for (const x of ride === 'bike' ? [1.05, -1.05] : [0.5, -0.45]) {
      const w = new THREE.Group();
      const wa = adder(w);
      wa(new THREE.TorusGeometry(ringR, ride === 'bike' ? 0.12 : 0.06, 8, 20), frame, 0, 0, 0);
      wa(new THREE.TorusGeometry(ringR - (ride === 'bike' ? 0.1 : 0.04), 0.025, 4, 20), light, 0, 0, 0.0);
      if (ride === 'scooter') wa(new THREE.BoxGeometry(0.3, 0.04, 0.04), chrome, 0, 0, 0);
      const wb = bake(w);
      wb.position.set(x, ringR + (ride === 'bike' ? 0.08 : 0.02), 0);
      vehicle.add(wb);
      wheels.push(wb);
    }
    lean.add(vehicle);
    if (ride === 'bike') {
      body.position.set(-0.45, 0.25, 0);
    } else {
      body.position.set(-0.05, 0.25, 0);
    }
  }

  root.scale.setScalar(SCALE);
  root.userData.materials = [armour, under, trim, light];

  let lastFacing = NaN;
  let roll = 0;
  let raise = 0;
  const wheelR = ride === 'bike' ? 0.58 : 0.2;

  return {
    group: root,
    /**
     * @param {Trooper} k
     * @param {{ x: number, y: number }} car
     * @param {number} dt
     * @param {number} now
     */
    update(k, car, dt, now) {
      root.position.set(k.x * S, k.z * S, k.y * S);
      const off = hash(seed, 9) * 6;
      if (k.state === 'flung') {
        root.rotation.set(k.spin, k.spin * 0.6 + yaw(k.facing), k.spin * 1.3);
        // Limbs flail.
        for (let i = 0; i < 2; i++) {
          legs[i].thigh.rotation.z = Math.sin(now * 17 + i * 2) * 0.9;
          arms[i].rotation.z = Math.sin(now * 13 + i * 3) * 1.4 + 1;
          arms[i].rotation.x = (i ? 1 : -1) * 0.8;
        }
        return;
      }
      if (k.state === 'down') {
        root.rotation.set(0, yaw(k.facing), 0);
        lean.rotation.set(Math.PI / 2 * (hash(seed, 7) < 0.5 ? 1 : -1), 0, 0);
        root.position.y = 0.25;
        return;
      }
      lean.rotation.set(0, 0, 0);
      root.rotation.set(0, yaw(k.facing), 0);
      const aiming = k.aim > 0 ? 1 : 0;
      raise += (aiming - raise) * Math.min(1, dt * 6);
      // Head tracks the car, within what a neck can do.
      const toCar = Math.atan2(car.y - k.y, car.x - k.x);
      let look = toCar - k.facing;
      look = Math.atan2(Math.sin(look), Math.cos(look));
      head.rotation.y = -Math.max(-1, Math.min(1, look));

      if (ride === 'foot') {
        const moving = k.walk - (root.userData.walk ?? k.walk);
        root.userData.walk = k.walk;
        root.userData.stride = (root.userData.stride ?? 0) * Math.exp(-dt * 5) + (moving > 0 ? 1 : 0) * (1 - Math.exp(-dt * 5));
        const stride = root.userData.stride;
        const ph = k.walk * 0.18 + off;
        const swing = Math.sin(ph) * 0.55 * stride;
        legs[0].thigh.rotation.z = swing;
        legs[1].thigh.rotation.z = -swing;
        legs[0].shin.rotation.z = -Math.max(0, Math.sin(ph - 1.2)) * 0.9 * stride - 0.05;
        legs[1].shin.rotation.z = -Math.max(0, -Math.sin(ph - 1.2)) * 0.9 * stride - 0.05;
        // Standing guard: weight on one leg, a slow breath, the odd glance around.
        const breathe = Math.sin(now * 1.7 + off) * 0.012;
        torso.position.y = HIP - 0.05 + Math.abs(Math.cos(ph)) * 0.05 * stride + breathe;
        torso.rotation.y = Math.sin(ph) * 0.08 * stride;
        torso.rotation.z = -0.05 * raise;
        if (!aiming) head.rotation.y += Math.sin(now * 0.6 + off) * 0.35 * (1 - stride);
        // Left arm swings, the rifle arm comes up to shoulder when they aim.
        arms[0].rotation.z = -swing * 0.6 + raise * 1.2 + 0.15;
        arms[0].rotation.x = raise * 0.45;
        arms[1].rotation.z = 0.35 + swing * 0.3 * (1 - raise) + raise * 1.2 + Math.sin(now * 1.7 + off) * 0.02;
        arms[1].rotation.x = -raise * 0.05;
        return;
      }

      // Riding: lean into turns, wheels spin, knees bent.
      const rate = Number.isNaN(lastFacing) ? 0 : Math.atan2(Math.sin(k.facing - lastFacing), Math.cos(k.facing - lastFacing)) / Math.max(dt, 1e-3);
      lastFacing = k.facing;
      const want = Math.max(-0.5, Math.min(0.5, rate * (ride === 'bike' ? 0.22 : 0.12) * Math.min(1, k.speed / 150)));
      roll += (want - roll) * Math.min(1, dt * 5);
      lean.rotation.x = roll;
      for (const w of wheels) w.rotation.z -= (k.speed * S / wheelR) * dt;
      if (ride === 'bike') {
        // Tucked in: sitting, leaning over the tank, gun arm out when aiming.
        torso.position.y = HIP - 0.05;
        torso.rotation.z = -0.75 + raise * 0.3;
        head.position.set(0.55 - raise * 0.15, HIP + 0.55 + raise * 0.12, 0);
        for (let i = 0; i < 2; i++) {
          legs[i].thigh.rotation.z = 1.35;
          legs[i].shin.rotation.z = -1.7;
        }
        arms[0].rotation.z = 1.6;
        arms[1].rotation.z = raise ? 1.6 + Math.sin(now * 2) * 0.02 : 1.35;
        arms[1].rotation.x = -raise * Math.max(-0.9, Math.min(0.9, look));
      } else {
        // Standing on the deck, one hand on the bar.
        torso.position.y = HIP - 0.05 + Math.sin(now * 9 + off) * 0.008 * Math.min(1, k.speed / 80);
        torso.rotation.z = -0.15;
        for (let i = 0; i < 2; i++) {
          legs[i].thigh.rotation.z = (i ? -0.25 : 0.25) + 0.2;
          legs[i].shin.rotation.z = -0.4;
        }
        arms[0].rotation.z = 1.05;
        arms[1].rotation.z = 0.4 + raise * 1.1;
        arms[1].rotation.x = -raise * Math.max(-0.9, Math.min(0.9, look));
      }
    },
    dispose() {
      root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    },
  };
}
