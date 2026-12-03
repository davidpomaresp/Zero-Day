// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { C } from './palette.js';
import { visionPolygon, DRONE } from '../core/drone.js';

/** @typedef {import('../core/zone.js').Zone} Zone */

const glow = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color });

/** Soft round falloff, white in the middle and transparent at the edge. */
function radialGlow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Low-poly hover car built from boxes, facing +x. About 3.8 x 2 units. */
export function createCarMesh() {
  const car = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x12192e, metalness: 0.9, roughness: 0.25 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.6, 1.9), paint);
  body.position.y = 0.55;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.7), paint);
  nose.position.set(1.6, 0.45, 0);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.5, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x0a2a3a, metalness: 1, roughness: 0.05, emissive: 0x0b3b4a }),
  );
  cabin.position.set(-0.2, 1.05, 0);
  // Neon strips along the sides and lights front/back.
  const stripL = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.05), glow(C.ghost));
  stripL.position.set(0, 0.5, 0.97);
  const stripR = stripL.clone();
  stripR.position.z = -0.97;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.4), glow(0xffffff));
  head.position.set(2.2, 0.55, 0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 1.7), glow(C.axiom));
  tail.position.set(-1.92, 0.65, 0);
  // Under-glow: a soft cyan disc under the car.
  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 4),
    new THREE.MeshBasicMaterial({ color: C.ghost, map: radialGlow(), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.03;
  car.add(body, nose, cabin, stripL, stripR, head, tail, under);

  const lights = new THREE.SpotLight(0xcff6ff, 60, 40, 0.45, 0.6, 1.4);
  lights.position.set(2, 0.8, 0);
  lights.target.position.set(12, 0, 0);
  car.add(lights, lights.target);
  return car;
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
  const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.35, vertexColors: true, transparent: true, depthWrite: false }));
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
