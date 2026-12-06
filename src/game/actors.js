// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { C } from './palette.js';
import { visionPolygon, DRONE } from '../core/drone.js';
import { radialGlow } from './textures.js';

/** @typedef {import('../core/zone.js').Zone} Zone */

const glow = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color });

/** Light material that bloom picks up and tone mapping doesn't dull. */
const neon = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

/**
 * Low-poly hover car, facing +x, about 4.4 x 2 units. The body is a side profile
 * extruded across the width, so one list of points defines its silhouette.
 */
export function createCarMesh() {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x141a33, metalness: 1, roughness: 0.18, envMapIntensity: 1.5 });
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
  const sillL = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.05, 0.04), neon(C.ghost));
  sillL.position.set(0.05, 0.3, 1.0);
  const sillR = sillL.clone();
  sillR.position.z = -1.0;

  // Hover pads instead of wheels, glowing underneath.
  const padGeo = new THREE.CylinderGeometry(0.38, 0.42, 0.16, 20);
  const padRim = new THREE.CylinderGeometry(0.4, 0.4, 0.03, 20);
  for (const [x, z] of [[1.35, 0.85], [1.35, -0.85], [-1.35, 0.85], [-1.35, -0.85]]) {
    const pad = new THREE.Mesh(padGeo, dark);
    pad.position.set(x, 0.12, z);
    const rim = new THREE.Mesh(padRim, neon(C.ghost));
    rim.position.set(x, 0.03, z);
    car.add(pad, rim);
  }

  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 4.5),
    new THREE.MeshBasicMaterial({ color: C.ghost, map: radialGlow(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }),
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

  const lights = new THREE.SpotLight(0xcff6ff, 80, 45, 0.5, 0.6, 1.4);
  lights.position.set(2, 0.8, 0);
  lights.target.position.set(12, 0, 0);
  car.add(lights, lights.target);
  return car;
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
 * @param {Zone} zone
 */
export function createActors(scene, zone) {
  const car = createCarMesh();
  scene.add(car);
  const trails = createTrails(scene);

  const drones = zone.drones.map(() => {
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

  // Objective beacon: a tall amber column of light.
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.8, 60, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: C.amber, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }),
  );
  scene.add(beacon);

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

    /** @param {Zone} z @param {number} dt @param {number} now seconds @param {number} boost */
    sync(z, dt, now, boost) {
      const c = z.car;
      car.position.set(c.x * S, 0.15 + Math.sin(now * 3) * 0.04, c.y * S);
      car.rotation.y = yaw(c.angle);
      // Lean into turns and drifts.
      const side = c.vx * -Math.sin(c.angle) + c.vy * Math.cos(c.angle);
      car.rotation.x = THREE.MathUtils.clamp(side * 0.002, -0.18, 0.18);
      car.updateMatrixWorld();
      trails.update(car, Math.hypot(c.vx, c.vy));

      z.drones.forEach((d, i) => {
        const m = drones[i];
        const down = d.state === 'downed';
        const hover = down ? 0.5 : 5 + Math.sin(now * 2 + i) * 0.3;
        m.group.position.set(d.x * S, hover, d.y * S);
        m.group.rotation.set(down ? 0.6 : 0, yaw(d.facing), down ? 0.4 : 0);
        m.rotors.forEach((r) => (r.rotation.y += (down ? 0 : 40) * dt));
        const chase = d.state === 'chase';
        const flash = Math.sin(now * 18) > 0;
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

      const goal = z.phase === 'toNode' ? z.def.node : z.def.spawn;
      beacon.visible = z.phase !== 'done';
      beacon.position.set(goal.x * S, 30, goal.y * S);
      /** @type {THREE.MeshBasicMaterial} */ (beacon.material).opacity = 0.18 + Math.sin(now * 4) * 0.07;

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
