// @ts-check
import * as THREE from 'three';
import { S } from './space.js';
import { radialGlow } from './textures.js';

const GREEN = 0x3dff9a;

/**
 * Repair kits: a spinning green cross over a glowing ring, with a beam of light
 * tall enough to spot from a few streets away. A taken kit leaves only a faint ring.
 * @param {THREE.Scene} scene
 * @param {import('../core/pickups.js').Kit[]} kits
 */
export function createKitsView(scene, kits) {
  const n = kits.length;
  const cross = new THREE.InstancedMesh(
    (() => {
      const a = new THREE.BoxGeometry(1.4, 0.45, 0.45);
      const b = new THREE.BoxGeometry(0.45, 1.4, 0.45);
      const g = new THREE.BufferGeometry();
      const pos = [...a.getAttribute('position').array, ...b.getAttribute('position').array];
      const nor = [...a.getAttribute('normal').array, ...b.getAttribute('normal').array];
      const idx = [...(a.index?.array ?? []), ...(b.index?.array ?? []).map((i) => i + a.getAttribute('position').count)];
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      return g;
    })(),
    new THREE.MeshBasicMaterial({ color: GREEN, toneMapped: false }),
    n,
  );
  const beamMat = new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.9, 30, 10, 1, true).translate(0, 15, 0), beamMat, n);
  const ring = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(0, 0.05, 0),
    new THREE.MeshBasicMaterial({ color: GREEN, map: radialGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    n,
  );
  for (const m of [cross, beam, ring]) {
    m.frustumCulled = false;
    scene.add(m);
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Vector3(0.0001, 0.0001, 0.0001);
  const faint = new THREE.Vector3(0.5, 1, 0.5);
  const p = new THREE.Vector3();

  return {
    /** @param {import('../core/pickups.js').Kit[]} list @param {number} now */
    sync(list, now) {
      list.forEach((k, i) => {
        const ready = k.readyIn === 0;
        p.set(k.x * S, 1.6 + Math.sin(now * 2 + i) * 0.25, k.y * S);
        q.setFromAxisAngle(up, now * 1.5 + i);
        cross.setMatrixAt(i, m4.compose(p, q, ready ? one : none));
        p.y = 0;
        beam.setMatrixAt(i, m4.compose(p, q.identity(), ready ? one : none));
        ring.setMatrixAt(i, m4.compose(p, q, ready ? one : faint));
      });
      cross.instanceMatrix.needsUpdate = true;
      beam.instanceMatrix.needsUpdate = true;
      ring.instanceMatrix.needsUpdate = true;
    },
  };
}
