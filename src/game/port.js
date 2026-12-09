// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND } from '../core/zone.js';
import { radialGlow, hash } from './textures.js';
import { C } from './palette.js';

const CONTAINER_COLORS = [0x8a2a1e, 0x1e4a8a, 0xc89a1e, 0x1e7a6a, 0xd8dce4, 0x6a1e5a, 0x2a2e36, 0xb85a1e];

/** Corrugated steel: vertical ribs, a dark band at top and bottom. */
function ribs() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 32);
  for (let x = 0; x < 64; x += 4) {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(x, 0, 1.5, 32);
  }
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(0, 0, 64, 2);
  g.fillRect(0, 30, 64, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The port: stacks of shipping containers, gantry cranes along the quay,
 * ships moored at the piers and tall floodlight masts over the yard.
 * @param {THREE.Scene} scene
 * @param {import('../core/zone.js').ZoneDef} def
 * @param {number} tile world units per tile
 * @returns {{ update(now: number): void }}
 */
export function buildPort(scene, def, tile) {
  const { cols, rows } = def.grid;
  // Containers: 12 long, 2.4 wide, 2.6 tall, stacked one to four high on every container tile row.
  /** @type {THREE.Matrix4[]} */
  const mats = [];
  /** @type {number[]} */
  const colors = [];
  const m4 = new THREE.Matrix4();
  const seen = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (seen[i] || def.ground[i] !== GROUND.container) continue;
      let x1 = x;
      while (x1 + 1 < cols && def.ground[y * cols + x1 + 1] === GROUND.container) x1++;
      let y1 = y;
      while (y1 + 1 < rows && def.ground[(y1 + 1) * cols + x] === GROUND.container) y1++;
      for (let yy = y; yy <= y1; yy++) for (let xx = x; xx <= x1; xx++) seen[yy * cols + xx] = 1;
      const w = (x1 - x + 1) * tile, d = (y1 - y + 1) * tile;
      const along = w >= d;
      const len = 12, wide = 2.45;
      const nLong = Math.max(1, Math.floor((along ? w : d) / len));
      const nWide = Math.max(1, Math.floor((along ? d : w) / (wide + 0.15)));
      for (let a = 0; a < nLong; a++) {
        for (let b = 0; b < nWide; b++) {
          const h = 1 + Math.floor(hash(x * 31 + a, y * 17 + b) * 4);
          for (let k = 0; k < h; k++) {
            const u = x * tile + (along ? (a + 0.5) * (w / nLong) : (b + 0.5) * (w / nWide));
            const v = y * tile + (along ? (b + 0.5) * (d / nWide) : (a + 0.5) * (d / nLong));
            const jitter = (hash(a + k, b + x) - 0.5) * 0.3;
            m4.compose(
              new THREE.Vector3(u + jitter, 1.3 + k * 2.62, v),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), along ? 0 : Math.PI / 2),
              new THREE.Vector3(len - 0.3, 2.6, wide),
            );
            mats.push(m4.clone());
            colors.push(CONTAINER_COLORS[Math.floor(hash(a * 7 + k, b * 13 + y) * CONTAINER_COLORS.length)]);
          }
        }
      }
    }
  }
  if (mats.length) {
    const boxes = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: ribs(), metalness: 0.4, roughness: 0.6, emissive: 0x181420 }),
      mats.length,
    );
    const col = new THREE.Color();
    mats.forEach((m, i) => {
      boxes.setMatrixAt(i, m);
      boxes.setColorAt(i, col.setHex(colors[i]));
    });
    scene.add(boxes);
  }

  /** @type {THREE.BufferGeometry[]} */
  const steel = [];
  /** @type {THREE.BufferGeometry[]} */
  const orange = [];
  /** @type {THREE.BufferGeometry[]} */
  const lights = [];
  /** @type {THREE.BufferGeometry[]} */
  const pools = [];
  /** @type {THREE.Mesh[]} */
  const blinkers = [];
  const box = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);

  // Gantry cranes: four legs straddling the quay, a long boom out over the water.
  for (const c of def.cranes) {
    const x = (c.x + 0.5) * tile, z = (c.y + 0.5) * tile;
    const H = 26, span = 12, deep = 8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) orange.push(box(0.8, H, 0.8, x + sx * span / 2, H / 2, z + sz * deep / 2));
    for (const sz of [-1, 1]) orange.push(box(span + 1, 1.2, 1, x, H, z + sz * deep / 2));
    orange.push(box(span + 34, 1.6, 2.2, x + 14, H + 2, z)); // boom
    orange.push(box(span - 2, 1, deep, x, H - 6, z));        // cross brace
    steel.push(box(3, 2.4, 3, x + 4, H - 1, z));             // cabin
    steel.push(box(0.15, 14, 0.15, x + 22, H - 5, z - 0.6), box(0.15, 14, 0.15, x + 22, H - 5, z + 0.6)); // cables
    steel.push(box(3, 0.6, 2.6, x + 22, H - 12, z));         // spreader
    lights.push(box(2.6, 0.5, 0.1, x + 4, H - 0.5, z + 1.55)); // lit cabin window
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2030, toneMapped: false }));
    red.position.set(x + 31, H + 3.2, z);
    blinkers.push(red);
    scene.add(red);
  }

  // Ships at the piers: hull with a red waterline, containers on deck, a bridge with lit windows.
  for (const s of def.ships) {
    const x = s.x * tile, z = (s.y + 0.5) * tile;
    const L = s.len * tile, Wd = 3 * tile;
    const cx = x + L / 2;
    steel.push(box(L, 5, Wd, cx, 1.5, z));
    steel.push(new THREE.ConeGeometry(Wd / 2, 6, 4).rotateZ(-Math.PI / 2).rotateX(Math.PI / 4).scale(1, 0.7, 1).translate(x + L + 2.5, 2, z));
    lights.push(box(L, 0.3, Wd + 0.05, cx, -0.6, z)); // waterline
    steel.push(box(6, 9, Wd - 2, x + 4, 8, z));        // bridge
    lights.push(box(0.1, 1, Wd - 3, x + 7.05, 10.5, z));
    for (let k = 0; k < Math.floor((L - 12) / 6); k++) {
      const n = 1 + Math.floor(hash(k, s.y) * 3);
      for (let j = 0; j < n; j++) orange.push(box(5.5, 2.4, Wd - 3, x + 12 + k * 6, 5.2 + j * 2.5, z));
    }
  }

  // Floodlight masts over the container yard and along the quay.
  for (let y = 4; y < rows - 4; y += 10) {
    for (let x = 0; x < cols; x++) {
      const k = def.ground[y * cols + x];
      if (k !== GROUND.road && k !== GROUND.plaza) continue;
      const nearBox = def.ground[y * cols + x + 2] === GROUND.container || def.ground[(y + 2) * cols + x] === GROUND.container;
      const quay = k === GROUND.plaza && x > cols - 60 && (x % 9 === 0);
      if (!nearBox && !quay) continue;
      if ((x + y) % 7 !== 0 && !quay) continue;
      const px = (x + 0.5) * tile, pz = (y + 0.5) * tile;
      steel.push(box(0.4, 18, 0.4, px, 9, pz));
      lights.push(box(2.4, 0.5, 1.2, px, 18, pz));
      pools.push(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2).translate(px, 0.06, pz));
    }
  }

  const add = (/** @type {THREE.BufferGeometry[]} */ list, /** @type {THREE.Material} */ mat) => {
    if (list.length) scene.add(new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), mat));
  };
  add(steel, new THREE.MeshStandardMaterial({ color: 0x2a2e3a, metalness: 0.7, roughness: 0.4 }));
  add(orange, new THREE.MeshStandardMaterial({ color: 0xd86a1e, metalness: 0.5, roughness: 0.5, emissive: 0x2a1004 }));
  add(lights, new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: false }));
  add(pools, new THREE.MeshBasicMaterial({ color: 0xffe0a8, map: radialGlow(), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));

  return {
    update(now) {
      const on = Math.sin(now * 2.5) > 0.3;
      for (const b of blinkers) b.visible = on;
    },
  };
}
