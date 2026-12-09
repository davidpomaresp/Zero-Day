// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S, yaw } from './space.js';
import { C } from './palette.js';

/** @typedef {import('../core/roadblock.js').Piece} Piece */

/**
 * Checkpoint barriers and cones. Shared geometry and materials, one mesh per piece:
 * there are never more than a few dozen on the street.
 * Barriers: red and white plastic water barriers with a reflective band and a
 * small amber lamp that breathes slowly (never a strobe).
 */
export function createRoadblockView(/** @type {THREE.Scene} */ scene) {
  // Water barrier: a wide foot, a tapered body and a rounded top, long side along x.
  const foot = new THREE.BoxGeometry(2.3, 0.35, 0.75).translate(0, 0.175, 0);
  const body = new THREE.CylinderGeometry(0.22, 0.34, 0.75, 4, 1).rotateY(Math.PI / 4).scale(2.3 / 0.48, 1, 1).translate(0, 0.72, 0);
  const top = new THREE.BoxGeometry(2.2, 0.12, 0.28).translate(0, 1.13, 0);
  const shell = mergeGeometries([foot, body, top]);
  const band = new THREE.BoxGeometry(2.32, 0.12, 0.62).translate(0, 0.52, 0);
  const lampGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.16, 10).translate(0.8, 1.27, 0);
  const red = new THREE.MeshStandardMaterial({ color: 0xc8202a, roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e8ee, roughness: 0.55 });
  const reflect = new THREE.MeshBasicMaterial({ color: 0xf4f4ff, toneMapped: false });
  const lampMat = new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false, transparent: true });
  // Cone: orange with two white bands on a square black foot.
  const coneGeo = new THREE.ConeGeometry(0.3, 0.95, 14).translate(0, 0.55, 0);
  const coneFoot = new THREE.BoxGeometry(0.62, 0.07, 0.62).translate(0, 0.035, 0);
  const coneBand = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.235, 0.12, 14).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.115, 0.15, 0.1, 14).translate(0, 0.76, 0)]);
  const orange = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.5, emissive: 0x401000 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111114 });

  /** @type {Map<string, THREE.Group>} */
  const meshes = new Map();

  /** @param {Piece} p */
  function make(p) {
    const g = new THREE.Group();
    if (p.kind === 'barrier') {
      const n = Number(p.id.replace(/\D/g, '')) || 0;
      g.add(new THREE.Mesh(shell, n % 2 ? red : white), new THREE.Mesh(band, reflect));
      if (n % 3 === 0) g.add(new THREE.Mesh(lampGeo, lampMat));
    } else {
      g.add(new THREE.Mesh(coneGeo, orange), new THREE.Mesh(coneFoot, black), new THREE.Mesh(coneBand, reflect));
    }
    return g;
  }

  return {
    /** @param {Piece[]} pieces @param {number} now */
    sync(pieces, now) {
      // About one slow pulse a second.
      lampMat.opacity = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now * 6.3));
      const alive = new Set();
      for (const p of pieces) {
        alive.add(p.id);
        let m = meshes.get(p.id);
        if (!m) {
          m = make(p);
          scene.add(m);
          meshes.set(p.id, m);
        }
        m.position.set(p.x * S, p.z * S, p.y * S);
        if (p.state === 'flying') m.rotation.set(p.spin, yaw(p.angle) + p.spin * 0.4, p.spin * 0.7);
        else if (p.state === 'down') m.rotation.set(p.kind === 'cone' ? Math.PI / 2 : 0.15, yaw(p.angle), p.kind === 'cone' ? 0 : Math.PI / 2 - 0.1);
        else m.rotation.set(0, yaw(p.angle), 0);
      }
      for (const [id, m] of meshes) {
        if (alive.has(id)) continue;
        scene.remove(m);
        meshes.delete(id);
      }
    },
  };
}
