// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { C } from './palette.js';
import { radialGlow } from './textures.js';
import { createTrooperRig } from './troopers3d.js';

/** @typedef {import('../core/escape.js').Escape} Escape */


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
  /** @type {Map<string, ReturnType<typeof createTrooperRig>>} */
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
          m = createTrooperRig(Number(t.id.replace(/\D/g, '')) || 1, t.ride);
          scene.add(m.group);
          troopers.set(t.id, m);
        }
        m.update(t, z.car, dt, now);
      }
      for (const [id, m] of troopers) {
        if (alive.has(id)) continue;
        scene.remove(m.group);
        m.dispose();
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
