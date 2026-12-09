// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { C } from './palette.js';
import { radialGlow } from './textures.js';
import { bake } from './robots.js';

/** @typedef {import('../core/escape.js').Escape} Escape */

const lit = (/** @type {number} */ color) => new THREE.MeshStandardMaterial({ color });
const glow = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color });

/**
 * AXIOM trooper: armoured, white and black, magenta visor, a rifle across the chest.
 * Taller than the civilian robots, so they read as a wall of police across the road.
 */
function createTrooperMesh() {
  const g = new THREE.Group();
  const white = lit(0xe4e8f2), black = lit(0x14141c), visor = glow(C.axiom), blue = glow(C.siren);
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} x @param {number} y @param {number} z */
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.22, 0.8, 0.22), black, 0, 0.4, s * 0.17);
    add(new THREE.BoxGeometry(0.34, 0.14, 0.26), white, 0.06, 0.07, s * 0.17);
    add(new THREE.BoxGeometry(0.24, 0.3, 0.24), white, 0.02, 0.62, s * 0.17); // knee pads
  }
  add(new THREE.BoxGeometry(0.42, 0.7, 0.62), white, 0, 1.2, 0);
  add(new THREE.BoxGeometry(0.44, 0.12, 0.64), black, 0, 0.92, 0);
  add(new THREE.BoxGeometry(0.05, 0.08, 0.5), visor, 0.22, 1.35, 0); // chest strip
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.3, 0.22, 0.26), white, 0, 1.52, s * 0.42); // shoulder
    add(new THREE.BoxGeometry(0.06, 0.06, 0.06), s > 0 ? visor : blue, 0.05, 1.66, s * 0.42); // shoulder light
    add(new THREE.BoxGeometry(0.16, 0.55, 0.16), black, 0.1, 1.2, s * 0.4);
  }
  // Rifle held forward.
  add(new THREE.BoxGeometry(0.8, 0.1, 0.1), black, 0.45, 1.15, 0.12);
  add(new THREE.BoxGeometry(0.06, 0.06, 0.06), visor, 0.86, 1.15, 0.12);
  // Helmet with a wide visor.
  add(new THREE.BoxGeometry(0.36, 0.34, 0.36), white, 0, 1.78, 0);
  add(new THREE.BoxGeometry(0.06, 0.1, 0.34), visor, 0.19, 1.8, 0);
  add(new THREE.BoxGeometry(0.03, 0.18, 0.03), black, -0.1, 2.02, 0.12);
  const out = bake(g);
  out.scale.setScalar(1.5);
  return out;
}

/** Helicopter: a fat body, tail boom, two rotors and a searchlight under the nose. */
function createHeliMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 3, 6, 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1a24, metalness: 0.7, roughness: 0.35 }));
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0a2a3a, metalness: 1, roughness: 0.05, emissive: 0x0a3a55 }));
  glass.rotation.y = -Math.PI / 2;
  glass.position.set(2, 0.2, 0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 0.5), body.material);
  tail.position.set(-4.2, 0.4, 0);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 0.15), body.material);
  fin.position.set(-6.5, 1, 0);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 2.9), new THREE.MeshBasicMaterial({ color: C.axiom, toneMapped: false }));
  stripe.position.y = -0.2;
  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.05, 24), new THREE.MeshBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.18, depthWrite: false }));
  rotor.position.y = 1.7;
  const tailRotor = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.05, 12).rotateX(Math.PI / 2), rotor.material);
  tailRotor.position.set(-6.6, 1, 0.3);
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: C.axiom, toneMapped: false }));
  red.position.set(-6.6, 1.8, 0);
  const blue = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: C.siren, toneMapped: false }));
  blue.position.set(0, -1.5, 0);
  g.add(body, glass, tail, fin, stripe, rotor, tailRotor, red, blue);
  g.scale.setScalar(1.2);
  return { group: g, rotor, tailRotor, red, blue };
}

/**
 * Troopers, their bolts, and the helicopter with its searchlight.
 * @param {THREE.Scene} scene
 */
export function createPoliceView(scene) {
  /** @type {Map<string, THREE.Group>} */
  const troopers = new Map();

  const shotMat = new THREE.MeshBasicMaterial({ color: 0xff3a6a, toneMapped: false });
  const shotGeo = new THREE.BoxGeometry(1.6, 0.18, 0.18);
  /** @type {THREE.Mesh[]} */
  const shots = [];

  const heli = createHeliMesh();
  heli.group.visible = false;
  scene.add(heli.group);
  // Searchlight: a cone from the helicopter to the ground, and a bright disc where it lands.
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1, 1, 20, 1, true).translate(0, -0.5, 0), beamMat);
  const disc = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xcfe0ff, map: radialGlow(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  beam.visible = disc.visible = false;
  scene.add(beam, disc);
  const discMat = /** @type {THREE.MeshBasicMaterial} */ (disc.material);
  // The light fades in and out over half a second: it never pops or strobes.
  let fade = 0;
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();

  return {
    /** @param {Escape} z @param {number} dt @param {number} now */
    sync(z, dt, now) {
      const alive = new Set();
      for (const t of z.troopers) {
        alive.add(t.id);
        let m = troopers.get(t.id);
        if (!m) {
          m = createTrooperMesh();
          scene.add(m);
          troopers.set(t.id, m);
        }
        m.position.set(t.x * S, t.z * S, t.y * S);
        if (t.state === 'flung') m.rotation.set(t.spin, t.spin * 0.6, t.spin * 1.3);
        else if (t.state === 'down') {
          m.rotation.set(Math.PI / 2, yaw(t.facing), 0);
          m.position.y = 0.3;
        } else m.rotation.set(0, yaw(t.facing), 0);
      }
      for (const [id, m] of troopers) {
        if (alive.has(id)) continue;
        scene.remove(m);
        m.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
        troopers.delete(id);
      }

      while (shots.length < z.shots.length) {
        const s = new THREE.Mesh(shotGeo, shotMat);
        scene.add(s);
        shots.push(s);
      }
      shots.forEach((m, i) => {
        const s = z.shots[i];
        m.visible = Boolean(s);
        if (!s) return;
        m.position.set(s.x * S, 1.6, s.y * S);
        m.rotation.y = yaw(Math.atan2(s.vy, s.vx));
      });

      const h = z.heli;
      const flying = h.state === 'hunt' || h.state === 'falling';
      heli.group.visible = flying || h.state === 'down';
      if (heli.group.visible) {
        const y = Math.max(0.8, h.z * S * 0.18 + (h.state === 'hunt' ? 18 : 0));
        heli.group.position.set(h.x * S, h.state === 'hunt' ? 17 + Math.sin(now) * 0.5 : y, h.y * S);
        heli.group.rotation.set(h.state === 'down' ? 0.4 : 0.08, yaw(h.angle), h.state === 'down' ? 0.5 : 0);
        heli.rotor.rotation.y += (h.state === 'down' ? 0 : 30) * dt;
        heli.tailRotor.rotation.z += (h.state === 'down' ? 0 : 40) * dt;
        const flash = Math.sin(now * 5) > 0;
        heli.red.visible = flash;
        heli.blue.visible = !flash;
      }
      const want = h.state === 'hunt' && h.beam ? 1 : 0;
      fade += Math.sign(want - fade) * Math.min(Math.abs(want - fade), dt * 2);
      beam.visible = disc.visible = fade > 0.01;
      if (beam.visible) {
        const from = heli.group.position;
        const to = new THREE.Vector3(h.lightX * S, 0, h.lightY * S);
        dir.subVectors(from, to);
        const len = dir.length();
        beam.position.copy(from);
        beam.quaternion.setFromUnitVectors(up, dir.normalize());
        beam.scale.set(3, len, 3);
        disc.position.set(to.x, 0.07, to.z);
        const r = 40 * S * 2.2;
        disc.scale.set(r, 1, r);
        beamMat.opacity = 0.05 * fade;
        discMat.opacity = 0.35 * fade;
      }
    },
  };
}
