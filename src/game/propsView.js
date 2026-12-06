// @ts-check
import * as THREE from 'three';
import { S } from './space.js';
import { C } from './palette.js';
import { radialGlow } from './textures.js';

/** @typedef {import('../core/props.js').Props} Props */
/** @typedef {import('../core/props.js').Prop} Prop */

const LAMP_COLORS = [C.ghost, C.amber, C.axiom];

/**
 * Draws the smashable street furniture with one instanced mesh per part.
 * Standing props never change; only the ones in flight get a new matrix each frame.
 * @param {THREE.Scene} scene
 * @param {Props} first
 */
export function createPropsView(scene, first) {
  /** @type {Record<import('../core/props.js').PropKind, Prop[]>} */
  const byKind = { lamp: [], fence: [], bench: [], bin: [], stall: [], scooter: [], planter: [] };
  for (const p of first.list) byKind[p.kind].push(p);
  /** Index of each prop inside its kind's instanced meshes. */
  const slot = new Map(first.list.map((p) => [p.id, byKind[p.kind].indexOf(p)]));

  const metal = new THREE.MeshStandardMaterial({ color: 0x1a1c2c, metalness: 0.9, roughness: 0.3 });
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} n */
  const inst = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
    m.count = n;
    scene.add(m);
    return m;
  };
  // Parts are modelled facing +x (towards the road for lamps), base at y = 0.
  const pole = new THREE.BoxGeometry(0.15, 5, 0.15).translate(0, 2.5, 0);
  const head = new THREE.BoxGeometry(1.4, 0.15, 0.4).translate(0.6, 5, 0);
  const pool = new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2).translate(2.5, 0.04, 0);
  const parts = {
    lamp: [
      inst(pole, metal, byKind.lamp.length),
      inst(head, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), byKind.lamp.length),
      inst(pool, new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }), byKind.lamp.length),
    ],
    fence: [
      inst(new THREE.BoxGeometry(0.12, 0.9, 3.6).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.9 }), byKind.fence.length),
      inst(new THREE.BoxGeometry(0.14, 0.06, 3.6).translate(0, 0.92, 0), new THREE.MeshBasicMaterial({ color: C.violet, toneMapped: false }), byKind.fence.length),
    ],
    bench: [
      inst(new THREE.BoxGeometry(2.2, 0.12, 0.7).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a2e44, metalness: 0.6, roughness: 0.4 }), byKind.bench.length),
      inst(new THREE.BoxGeometry(2.2, 0.06, 0.06).translate(0, 0.9, -0.32), new THREE.MeshBasicMaterial({ color: C.ghost, toneMapped: false }), byKind.bench.length),
    ],
    bin: [
      inst(new THREE.CylinderGeometry(0.35, 0.3, 1, 10).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2f5a4a, metalness: 0.5, roughness: 0.5 }), byKind.bin.length),
      inst(new THREE.TorusGeometry(0.33, 0.03, 6, 12).rotateX(Math.PI / 2).translate(0, 1, 0), new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false }), byKind.bin.length),
    ],
    stall: [
      // Counter, a striped-ish roof on poles, and a glowing menu board on top.
      inst(new THREE.BoxGeometry(3, 1.1, 1.4).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.7 }), byKind.stall.length),
      inst(new THREE.BoxGeometry(3.4, 0.15, 2).translate(0, 2.4, 0.2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), byKind.stall.length),
      inst(new THREE.BoxGeometry(0.08, 1.3, 0.08).translate(1.5, 1.75, 1), metal, byKind.stall.length),
      inst(new THREE.BoxGeometry(0.08, 1.3, 0.08).translate(-1.5, 1.75, 1), metal, byKind.stall.length),
      inst(new THREE.BoxGeometry(2.4, 0.6, 0.08).translate(0, 2.85, 1.1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), byKind.stall.length),
      inst(new THREE.PlaneGeometry(6, 5).rotateX(-Math.PI / 2).translate(0, 0.05, 1.5), new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }), byKind.stall.length),
    ],
    scooter: [
      inst(new THREE.BoxGeometry(1.5, 0.35, 0.45).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.5, roughness: 0.3 }), byKind.scooter.length),
      inst(new THREE.BoxGeometry(0.1, 0.8, 0.1).translate(0.6, 0.95, 0), metal, byKind.scooter.length),
      inst(new THREE.BoxGeometry(1.4, 0.05, 0.5).translate(0, 0.22, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), byKind.scooter.length),
    ],
    planter: [
      inst(new THREE.CylinderGeometry(0.6, 0.45, 0.7, 8).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ color: 0x2a2e3a, metalness: 0.4, roughness: 0.6 }), byKind.planter.length),
      inst(new THREE.OctahedronGeometry(0.7, 0).scale(0.8, 1.4, 0.8).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x101018, emissive: 0xffffff, emissiveIntensity: 0.8, flatShading: true }), byKind.planter.length),
    ],
  };
  const col = new THREE.Color();
  const STALL = [0xff6a5a, 0xffb547, 0x3ef0ff, 0x8affc1];
  const SCOOT = [0xff2e88, 0x3ef0ff, 0xffb547, 0x7a5cff];
  const PLANT = [0x8affc1, 0x3ef0ff, 0xff6aa8, 0xffb547];
  byKind.stall.forEach((p, i) => {
    col.set(STALL[p.color]);
    for (const k of [1, 4, 5]) parts.stall[k].setColorAt(i, col);
  });
  byKind.scooter.forEach((p, i) => {
    col.set(SCOOT[p.color]);
    parts.scooter[0].setColorAt(i, col);
    parts.scooter[2].setColorAt(i, col);
  });
  byKind.planter.forEach((p, i) => parts.planter[1].setColorAt(i, col.set(PLANT[p.color])));
  byKind.lamp.forEach((p, i) => {
    col.set(LAMP_COLORS[p.color]);
    parts.lamp[1].setColorAt(i, col);
    parts.lamp[2].setColorAt(i, col);
  });

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Vector3(0, 0, 0);
  /** @param {Prop} p */
  const place = (p) => {
    const i = /** @type {number} */ (slot.get(p.id));
    const list = parts[p.kind];
    pos.set(p.x * S, p.z * S, p.y * S);
    if (p.state === 'stand') e.set(0, -p.angle, 0);
    else if (p.state === 'flying') e.set(p.spin, -p.angle + p.spin * 0.5, p.spin * 0.7);
    else e.set(Math.PI / 2, -p.angle, 0); // lying on its side
    q.setFromEuler(e);
    list.forEach((mesh, k) => {
      // A knocked lamp's light goes out; a cleared prop disappears.
      const hide = p.state === 'gone' || (p.state !== 'stand' && ((p.kind === 'lamp' && k === 2) || (p.kind === 'stall' && k === 5)));
      mesh.setMatrixAt(i, m.compose(pos, q, hide ? zero : one));
      mesh.instanceMatrix.needsUpdate = true;
    });
    if (p.kind === 'lamp' && p.state !== 'stand') {
      parts.lamp[1].setColorAt(i, col.set(0x222233));
      if (parts.lamp[1].instanceColor) parts.lamp[1].instanceColor.needsUpdate = true;
    }
  };
  first.list.forEach(place);

  let current = first;
  return {
    /** @param {Props} props */
    sync(props) {
      if (props !== current) {
        // New run: every prop is back where it was.
        current = props;
        byKind.lamp.forEach((p, i) => parts.lamp[1].setColorAt(i, col.set(LAMP_COLORS[p.color])));
        if (parts.lamp[1].instanceColor) parts.lamp[1].instanceColor.needsUpdate = true;
        props.list.forEach(place);
        return;
      }
      for (const p of props.moving) place(p);
    },
  };
}
