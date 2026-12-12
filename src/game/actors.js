// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { C } from './palette.js';
import { visionPolygon, DRONE } from '../core/drone.js';
import { radialGlow, hash } from './textures.js';
import { bake, createRobot, createRobotMesh } from './robots.js';
import { civRide } from '../core/traffic.js';

/** @typedef {import('../core/escape.js').Escape} Escape */

const glow = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color });

/** Light material that bloom picks up and tone mapping doesn't dull. */
const neon = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

/**
 * Low-poly hover car, facing +x, about 4.4 x 2 units. The body is a side profile
 * extruded across the width, so one list of points defines its silhouette.
 * The police version is white with a light bar and skips the real spotlight (too many lights get expensive).
 */
export function createCarMesh(police = false) {
  const car = new THREE.Group();
  const paint = police
    ? new THREE.MeshStandardMaterial({ color: 0xdfe5f2, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.2, emissive: 0x3a4258 })
    : new THREE.MeshStandardMaterial({ color: 0x141a33, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 });
  const accent = police ? C.siren : C.ghost;
  const dark = new THREE.MeshStandardMaterial({ color: 0x07080f, metalness: 0.6, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, metalness: 1, roughness: 0.02, emissive: 0x0a3a55, envMapIntensity: 2 });

  /** @param {number[][]} pts @param {number} width @param {THREE.Material} mat */
  const extrudeSide = (pts, width, mat) => {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 });
    geo.translate(0, 0, -width / 2);
    return new THREE.Mesh(geo, mat);
  };
  const body = extrudeSide([[-2.1, 0.3], [-2.15, 0.75], [-1.2, 0.85], [1.0, 0.8], [2.2, 0.55], [2.35, 0.35], [2.1, 0.22], [-1.9, 0.2]], 1.85, paint);
  const canopy = extrudeSide([[-1.3, 0.82], [-0.9, 1.25], [0.2, 1.28], [1.05, 0.82]], 1.4, glass);
  const skirt = extrudeSide([[-2.0, 0.12], [-2.05, 0.3], [2.1, 0.3], [2.0, 0.12]], 2.0, dark);

  // Rear wing on two struts.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 2.1), paint);
  wing.position.set(-1.95, 1.15, 0);
  const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.35, 0.06), dark);
  strutL.position.set(-1.9, 0.95, 0.6);
  const strutR = strutL.clone();
  strutR.position.z = -0.6;
  const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2.1), neon(C.axiom));
  wingEdge.position.set(-2.2, 1.15, 0);

  // Lights: two slim headlights, a full-width tail bar, neon along the sills.
  const headL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.55), neon(0xe8fbff));
  headL.position.set(2.27, 0.48, 0.55);
  const headR = headL.clone();
  headR.position.z = -0.55;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 1.8), neon(C.axiom));
  tail.position.set(-2.18, 0.62, 0);
  const sillL = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.05, 0.04), neon(accent));
  sillL.position.set(0.05, 0.3, 1.0);
  const sillR = sillL.clone();
  sillR.position.z = -1.0;

  // Hover pads instead of wheels, glowing underneath.
  const padGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.16, 20);
  const padRim = new THREE.CylinderGeometry(0.4, 0.4, 0.03, 20);
  for (const [x, z] of [[1.35, 0.85], [1.35, -0.85], [-1.35, 0.85], [-1.35, -0.85]]) {
    const pad = new THREE.Mesh(padGeo, dark);
    pad.position.set(x, 0.12, z);
    const rim = new THREE.Mesh(padRim, neon(accent));
    rim.position.set(x, 0.03, z);
    car.add(pad, rim);
  }

  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 4.5),
    new THREE.MeshBasicMaterial({ color: accent, map: radialGlow(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  under.rotation.x = -Math.PI / 2;
  under.position.y = -0.1;
  // Headlight wash on the road ahead.
  const wash = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 5),
    new THREE.MeshBasicMaterial({ color: 0xbfefff, map: radialGlow(), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  wash.rotation.x = -Math.PI / 2;
  wash.position.set(7, -0.1, 0);
  car.add(body, canopy, skirt, wing, strutL, strutR, wingEdge, headL, headR, tail, sillL, sillR, under, wash);
  car.userData.under = under;

  if (police) {
    // Light bar on the roof: magenta and blue halves that swap, plus a black stripe along the flanks.
    // Each half carries a big additive halo so the flashing reads from far away.
    const bar = (/** @type {number} */ color, /** @type {number} */ z) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.2, 0.75), neon(color));
      box.position.set(-0.35, 1.4, z);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: radialGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      halo.scale.setScalar(5);
      box.add(halo);
      return box;
    };
    const red = bar(C.axiom, 0.4);
    const blue = bar(C.siren, -0.4);
    // Glowing magenta stripe along the flanks: a patrol car is never a dark shape at night.
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 2.02), neon(C.axiom));
    stripe.position.set(0.1, 0.55, 0);
    car.add(red, blue, stripe);
    car.userData.bar = [red, blue];
    return car;
  }

  const lights = new THREE.SpotLight(0xcff6ff, 80, 45, 0.5, 0.6, 1.4);
  lights.position.set(2, 0.8, 0);
  lights.target.position.set(12, 0, 0);
  car.add(lights, lights.target);
  return car;
}

const UNDER_RED = new THREE.Color(C.axiom);

const CIV_PAINTS = [0xe8e8f0, 0x2a2e44, 0xffb547, 0x3ef0ff, 0xff6aa8, 0x8affc1, 0xc8202a, 0x5a4aff, 0x101014, 0xf2e85a];

/**
 * Civilian hover cars: five body styles, any colour, built from a seed and baked
 * into two meshes. Facing +x like the player's car.
 * @param {number} seed
 */
export function createCivMesh(seed) {
  const r = (/** @type {number} */ k) => hash(seed, k);
  if (civRide(seed)) return createCivRider(seed);
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: CIV_PAINTS[Math.floor(r(1) * CIV_PAINTS.length)] });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0a1a2a });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0c12 });
  const model = Math.floor(r(2) * 5); // 0 compact, 1 sedan, 2 van, 3 truck, 4 bubble
  /** @param {number} w @param {number} h @param {number} d @param {number} x @param {number} y @param {THREE.Material} m */
  const box = (w, h, d, x, y, m) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, 0);
    g.add(b);
    return b;
  };
  let len = 4, top = 1.2;
  if (model === 0) {
    len = 3.2;
    box(3.2, 0.7, 1.7, 0, 0.55, paint);
    box(1.8, 0.6, 1.5, -0.2, 1.2, glass);
    top = 1.5;
  } else if (model === 1) {
    box(4.2, 0.6, 1.8, 0, 0.5, paint);
    box(2.2, 0.55, 1.6, -0.3, 1.07, glass);
    box(0.5, 0.08, 1.8, -2, 1.0, paint);
  } else if (model === 2) {
    len = 4.6;
    box(4.6, 1.6, 2, 0, 1.05, paint);
    box(0.06, 0.7, 1.8, 2.31, 1.4, glass);
    top = 1.85;
  } else if (model === 3) {
    len = 6;
    box(1.6, 1.4, 2, 2.2, 0.95, paint);
    box(0.06, 0.6, 1.8, 3.01, 1.3, glass);
    box(4.2, 2, 2.1, -0.9, 1.25, new THREE.MeshStandardMaterial({ color: 0x3a3e52 }));
    top = 2.25;
  } else {
    len = 3;
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 10), paint);
    bubble.scale.set(1.4, 0.7, 0.85);
    bubble.position.y = 0.85;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.position.y = 1.2;
    g.add(bubble, dome);
    top = 1.9;
  }
  void top;
  // Lights: white headlights, red tail bar, coloured skirt glow.
  box(0.06, 0.12, 1.4, len / 2 + 0.02, 0.6, neon(0xe8fbff));
  box(0.06, 0.12, 1.5, -len / 2 - 0.02, 0.65, neon(0xff2040));
  box(len * 0.9, 0.06, 1.95, 0, 0.2, neon([C.violet, C.amber, C.ghost, 0x9dff6a][Math.floor(r(3) * 4)]));
  box(len * 0.85, 0.2, 1.8, 0, 0.18, dark);
  return bake(g);
}

/**
 * A civilian robot on a bike or an e-scooter. The bikes are kept very simple, the way
 * minimal arcade bike games draw them: one low wedge, two neon rings for wheels.
 * @param {number} seed
 */
function createCivRider(seed) {
  const r = (/** @type {number} */ k) => hash(seed, k);
  const g = new THREE.Group();
  const neonColor = [C.ghost, C.amber, 0x9dff6a, C.violet, 0xff6aa8][Math.floor(r(13) * 5)];
  const paint = new THREE.MeshStandardMaterial({ color: CIV_PAINTS[Math.floor(r(1) * CIV_PAINTS.length)] });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0c12 });
  const ring = neon(neonColor);
  const bike = civRide(seed) === 'bike';
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} m @param {number} x @param {number} y */
  const add = (geo, m, x, y) => {
    const b = new THREE.Mesh(geo, m);
    b.position.set(x, y, 0);
    g.add(b);
    return b;
  };
  const wheel = bike ? 0.55 : 0.22;
  for (const x of bike ? [1.1, -1.1] : [0.55, -0.5]) {
    add(new THREE.TorusGeometry(wheel, bike ? 0.1 : 0.06, 6, 20), dark, x, wheel);
    add(new THREE.TorusGeometry(wheel - 0.05, 0.03, 4, 20), ring, x, wheel);
  }
  let seat = 0.3;
  if (bike) {
    add(new THREE.BoxGeometry(2.3, 0.35, 0.45), paint, 0, 0.85).rotation.z = 0.06;
    add(new THREE.BoxGeometry(0.9, 0.3, 0.5), paint, 0.8, 1.05).rotation.z = -0.35;
    add(new THREE.BoxGeometry(2.1, 0.04, 0.47), ring, 0, 0.66);
    seat = 1.0;
  } else {
    add(new THREE.BoxGeometry(1.15, 0.08, 0.36), dark, 0, 0.24);
    add(new THREE.BoxGeometry(1.05, 0.03, 0.38), ring, 0, 0.2);
    add(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), paint, 0.58, 0.82).rotation.z = 0.2;
    add(new THREE.BoxGeometry(0.06, 0.06, 0.7), dark, 0.46, 1.4);
  }
  add(new THREE.BoxGeometry(0.06, 0.1, 0.3), neon(0xe8fbff), bike ? 1.2 : 0.62, bike ? 1.0 : 0.5);
  add(new THREE.BoxGeometry(0.06, 0.1, 0.3), neon(0xff2040), bike ? -1.18 : -0.58, bike ? 0.95 : 0.3);
  // Only robots with legs and a body sit on a bike: no spiders or orbs.
  let rs = seed * 31;
  while (![0, 1, 2, 4].includes(Math.floor(hash(rs, 3) * 10))) rs++;
  const robot = createRobotMesh(rs);
  robot.scale.multiplyScalar(0.8);
  robot.position.set(bike ? -0.3 : 0, seat - (bike ? 0.35 : 0), 0);
  if (bike) robot.rotation.z = -0.3;
  g.add(robot);
  const out = bake(g);
  out.userData.rider = true;
  out.rotation.order = 'YXZ'; // roll about its own length when it falls over
  return out;
}

/**
 * Light trails behind the tail lights: two ribbons through the last N positions,
 * brighter at the car and fading out. Additive, so bloom turns them into streaks.
 * @param {THREE.Scene} scene
 */
function createTrails(scene, n = 12) {
  const make = () => {
    const pos = new Float32Array(n * 2 * 3);
    const col = new Float32Array(n * 2 * 3);
    const idx = [];
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { pos, col, geo, hist: /** @type {THREE.Vector3[]} */ ([]) };
  };
  const ribbons = [make(), make()];
  const base = new THREE.Color(C.axiom);
  return {
    /** @param {THREE.Object3D} car @param {number} speed px/s */
    update(car, speed) {
      const strength = THREE.MathUtils.clamp((speed - 120) / 160, 0, 1);
      ribbons.forEach((r, side) => {
        const p = new THREE.Vector3(-2.2, 0.62, side ? 0.75 : -0.75).applyMatrix4(car.matrixWorld);
        r.hist.unshift(p);
        if (r.hist.length > n) r.hist.pop();
        for (let i = 0; i < n; i++) {
          const q = r.hist[Math.min(i, r.hist.length - 1)];
          r.pos.set([q.x, q.y - 0.12, q.z, q.x, q.y + 0.12, q.z], i * 6);
          const f = (1 - i / n) * strength;
          r.col.set([base.r * f, base.g * f, base.b * f, base.r * f, base.g * f, base.b * f], i * 6);
        }
        r.geo.attributes.position.needsUpdate = true;
        r.geo.attributes.color.needsUpdate = true;
      });
    },
  };
}

/** Robot police drone: a magenta core, four rotors and a siren light. */
function createDroneMesh() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x2a1236, metalness: 0.7, roughness: 0.3, emissive: 0x4a0a32 });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), shell);
  core.scale.set(1.3, 0.6, 1);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), glow(C.axiom));
  eye.position.set(0.95, 0, 0);
  g.add(core, eye);
  /** @type {THREE.Mesh[]} */
  const rotors = [];
  for (const [x, z] of [[0.9, 0.9], [0.9, -0.9], [-0.9, 0.9], [-0.9, -0.9]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), shell);
    arm.position.set(x, 0.1, z);
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.03, 16),
      new THREE.MeshBasicMaterial({ color: C.axiom, transparent: true, opacity: 0.35 }),
    );
    rotor.position.set(x, 0.18, z);
    rotors.push(rotor);
    g.add(arm, rotor);
  }
  // Searchlight pool on the street under the drone.
  const spot = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 6),
    new THREE.MeshBasicMaterial({ color: C.axiom, map: radialGlow(), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = -3.4;
  g.add(spot);
  const siren = new THREE.PointLight(C.axiom, 0, 18, 1.5);
  siren.position.y = 1;
  g.add(siren);
  g.scale.setScalar(1.4);
  return { group: g, eye, rotors, siren };
}

/**
 * Everything that moves. `sync` copies the core state into meshes each frame.
 * @param {THREE.Scene} scene
 * @param {Escape} run
 */
export function createActors(scene, run) {
  const car = createCarMesh();
  scene.add(car);
  const trails = createTrails(scene);

  /** Police cars come and go, so their meshes live in a map by id. @type {Map<string, THREE.Group>} */
  const cops = new Map();
  /** @type {Map<string, THREE.Group>} */
  const civs = new Map();
  /** @type {Map<string, THREE.Group>} */
  const walkers = new Map();
  /**
   * Adds meshes for new ids and removes those whose id is gone.
   * Civilians share baked materials, so only their geometry is freed.
   * @param {Map<string, THREE.Group>} pool @param {{ id: string, look: number }[]} list @param {(seed: number) => THREE.Group} make
   */
  const syncPool = (pool, list, make) => {
    const alive = new Set();
    for (const o of list) {
      alive.add(o.id);
      if (!pool.has(o.id)) {
        const m = make(o.look);
        scene.add(m);
        pool.set(o.id, m);
      }
    }
    for (const [id, m] of pool) {
      if (alive.has(id)) continue;
      scene.remove(m);
      m.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      pool.delete(id);
    }
  };

  const drones = run.drones.map(() => {
    const m = createDroneMesh();
    scene.add(m.group);
    // Vision fan on the ground, rebuilt every frame from the same polygon the core uses.
    const fan = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: C.axiom, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
    );
    fan.position.y = 0.05;
    scene.add(fan);
    return { ...m, fan };
  });

  const boltGeo = new THREE.BoxGeometry(1.6, 0.12, 0.12);
  const boltMat = glow(C.ghost);
  /** @type {THREE.Mesh[]} */
  const bolts = [];

  /** Sparks: a fixed pool of points. */
  const sparkMax = 300;
  const sparkPos = new Float32Array(sparkMax * 3);
  const sparkCol = new Float32Array(sparkMax * 3);
  /** @type {{ v: THREE.Vector3, life: number }[]} */
  const sparkState = Array.from({ length: sparkMax }, () => ({ v: new THREE.Vector3(), life: 0 }));
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.6, map: radialGlow(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let nextSpark = 0;

  return {
    car,
    /** @param {number} x @param {number} y @param {number} h @param {number} color @param {number} n */
    burst(x, y, h, color, n) {
      const c = new THREE.Color(color);
      for (let i = 0; i < n; i++) {
        const k = nextSpark++ % sparkMax;
        sparkPos.set([x * S, h, y * S], k * 3);
        sparkCol.set([c.r, c.g, c.b], k * 3);
        sparkState[k].v.set((Math.random() - 0.5) * 16, Math.random() * 10, (Math.random() - 0.5) * 16);
        sparkState[k].life = 0.4 + Math.random() * 0.5;
      }
    },

    /** @param {Escape} z @param {number} dt @param {number} now seconds @param {number} boost */
    sync(z, dt, now, boost) {
      const c = z.car;
      car.position.set(c.x * S, 0.15 + Math.sin(now * 3) * 0.04, c.y * S);
      car.rotation.y = yaw(c.angle);
      // Lean into turns and drifts.
      const side = c.vx * -Math.sin(c.angle) + c.vy * Math.cos(c.angle);
      car.rotation.x = THREE.MathUtils.clamp(side * 0.002, -0.18, 0.18);
      if (z.phase === 'destroyed') {
        // Dead on the ground, smoking.
        car.position.y = 0;
        car.rotation.x = 0.3;
        if (Math.random() < 0.5) this.burst(c.x, c.y, 1.2, Math.random() < 0.3 ? C.amber : 0x444a66, 1);
      }
      // Nitro: a jet of hot sparks out of the back while it burns.
      if (z.nitro.burn > 0) {
        const bx = c.x - Math.cos(c.angle) * 20, by = c.y - Math.sin(c.angle) * 20;
        this.burst(bx, by, 0.5, Math.random() < 0.5 ? C.amber : 0xfff1c9, 3);
      }
      car.updateMatrixWorld();
      trails.update(car, Math.hypot(c.vx, c.vy));

      const alive = new Set();
      for (const cop of z.cops) {
        alive.add(cop.id);
        let m = cops.get(cop.id);
        if (!m) {
          m = createCarMesh(true);
          scene.add(m);
          cops.set(cop.id, m);
        }
        const wrecked = cop.state === 'wrecked';
        const k = cop.car;
        m.position.set(k.x * S, wrecked ? 0 : 0.15 + Math.sin(now * 3 + k.x) * 0.04, k.y * S);
        m.rotation.set(wrecked ? 0.25 : 0, yaw(k.angle), wrecked ? 0.12 : 0);
        // Light bar swaps colour under 2 times a second, and the glow under the car blends
        // smoothly instead of strobing: nothing on screen flashes faster than 3 Hz.
        const phase = Math.sin(now * 9 + k.y);
        const [red, blue] = m.userData.bar;
        red.visible = !wrecked && phase > 0;
        blue.visible = !wrecked && phase <= 0;
        /** @type {THREE.MeshBasicMaterial} */ (m.userData.under.material).color.set(wrecked ? 0x000000 : C.siren).lerp(UNDER_RED, wrecked ? 0 : (phase + 1) / 2);
        if (wrecked && Math.random() < 0.3) this.burst(k.x, k.y, 1.2, Math.random() < 0.3 ? C.amber : 0x444a66, 1);
      }
      for (const [id, m] of cops) {
        if (alive.has(id)) continue;
        scene.remove(m);
        // Each cop owns its geometry and materials: free them or a long run leaks GPU memory.
        m.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          o.geometry.dispose();
          /** @type {THREE.Material} */ (o.material).dispose();
        });
        cops.delete(id);
      }

      syncPool(civs, z.civs, createCivMesh);
      for (const v of z.civs) {
        const m = /** @type {THREE.Group} */ (civs.get(v.id));
        const wreck = v.state === 'wreck';
        if (v.ride) {
          // Scooters and bikes: tumbling through the air, then lying on their side.
          m.position.set(v.car.x * S, v.z * S, v.car.y * S);
          if (v.state === 'flung') m.rotation.set(v.spin, yaw(v.car.angle) + v.spin * 0.5, v.spin * 1.4);
          else m.rotation.set(wreck ? 1.35 : 0, yaw(v.car.angle), 0);
          continue;
        }
        m.position.set(v.car.x * S, wreck ? 0.05 : 0.18 + Math.sin(now * 3 + v.look) * 0.03, v.car.y * S);
        m.rotation.set(wreck ? 0.2 : 0, yaw(v.car.angle), wreck ? -0.15 : 0);
        if (wreck && Math.random() < 0.15) this.burst(v.car.x, v.car.y, 1, 0x444a66, 1);
      }
      syncPool(walkers, z.walkers, createRobot);
      for (const w of z.walkers) {
        const m = /** @type {THREE.Group} */ (walkers.get(w.id));
        m.position.set(w.x * S, w.z * S, w.y * S);
        if (w.state === 'flung') {
          m.rotation.set(w.spin, w.spin * 0.6, w.spin * 1.3);
        } else if (w.state === 'down') {
          m.rotation.set(Math.PI / 2, 0, 0);
          m.position.y = 0.2;
        } else {
          m.rotation.set(0, yaw((w.dir * Math.PI) / 2), 0);
          // A little bob as they walk.
          m.position.y = Math.abs(Math.sin(now * 8 + w.look)) * 0.08;
        }
      }

      z.drones.forEach((d, i) => {
        const m = drones[i];
        const down = d.state === 'downed';
        const hover = down ? 0.5 : 5 + Math.sin(now * 2 + i) * 0.3;
        m.group.position.set(d.x * S, hover, d.y * S);
        m.group.rotation.set(down ? 0.6 : 0, yaw(d.facing), down ? 0.4 : 0);
        m.rotors.forEach((r) => (r.rotation.y += (down ? 0 : 40) * dt));
        const chase = d.state === 'chase';
        const flash = Math.sin(now * 10) > 0;
        /** @type {THREE.MeshBasicMaterial} */ (m.eye.material).color.set(down ? 0x333344 : chase && flash ? C.siren : d.state === 'suspicious' ? C.amber : C.axiom);
        m.siren.intensity = chase ? 40 : 0;
        m.siren.color.set(flash ? C.axiom : C.siren);

        m.fan.visible = !down && !chase;
        if (m.fan.visible) {
          const poly = visionPolygon(d, z.def.grid, boost);
          const pts = [];
          for (let k = 1; k < poly.length - 1; k++) {
            pts.push(poly[0].x * S, 0, poly[0].y * S, poly[k].x * S, 0, poly[k].y * S, poly[k + 1].x * S, 0, poly[k + 1].y * S);
          }
          m.fan.geometry.dispose();
          m.fan.geometry = new THREE.BufferGeometry();
          m.fan.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
          const mat = /** @type {THREE.MeshBasicMaterial} */ (m.fan.material);
          mat.color.set(d.state === 'patrol' ? C.axiom : C.amber);
          mat.opacity = d.state === 'patrol' ? 0.16 : 0.25 + d.suspicion * 0.3;
        }
        if (down && Math.random() < 0.2) this.burst(d.x, d.y, 0.8, 0x555b7a, 1);
      });

      while (bolts.length < z.weapon.bolts.length) {
        const b = new THREE.Mesh(boltGeo, boltMat);
        scene.add(b);
        bolts.push(b);
      }
      bolts.forEach((m, i) => {
        const b = z.weapon.bolts[i];
        m.visible = Boolean(b);
        if (!b) return;
        m.position.set(b.x * S, 0.9, b.y * S);
        m.rotation.y = yaw(Math.atan2(b.vy, b.vx));
      });

      for (let k = 0; k < sparkMax; k++) {
        const s = sparkState[k];
        if (s.life <= 0) {
          sparkPos[k * 3 + 1] = -10;
          continue;
        }
        s.life -= dt;
        s.v.y -= 20 * dt;
        sparkPos[k * 3] += s.v.x * dt;
        sparkPos[k * 3 + 1] = Math.max(0.05, sparkPos[k * 3 + 1] + s.v.y * dt);
        sparkPos[k * 3 + 2] += s.v.z * dt;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
    },
  };
}

export { DRONE };
