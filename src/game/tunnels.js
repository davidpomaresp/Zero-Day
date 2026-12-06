// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND } from '../core/zone.js';

/** Height of the tunnel ceiling in world units. The chase camera ducks under it. */
export const ROOF = 6.5;

/**
 * Covered streets: a concrete roof on walls, open wherever another road comes in,
 * with lines of amber lights inside and neon trim on the portals.
 * @param {THREE.Scene} scene
 * @param {import('../core/zone.js').ZoneDef} def
 * @param {number} tile world units per tile
 */
export function buildTunnels(scene, def, tile) {
  const { cols } = def.grid;
  const isRoad = (/** @type {number} */ x, /** @type {number} */ y) => def.ground[y * cols + x] === GROUND.road;
  /** @type {THREE.BufferGeometry[]} */ const concrete = [];
  /** @type {THREE.BufferGeometry[]} */ const lights = [];
  /** @type {THREE.BufferGeometry[]} */ const trim = [];
  /** @type {THREE.BufferGeometry[]} */ const shade = [];
  const box = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);

  for (const r of def.tunnels) {
    const x0 = r.x0 * tile, z0 = r.y0 * tile;
    const w = (r.x1 - r.x0 + 1) * tile, d = (r.y1 - r.y0 + 1) * tile;
    const cx = x0 + w / 2, cz = z0 + d / 2;
    concrete.push(box(w + 0.8, 0.9, d + 0.8, cx, ROOF + 0.45, cz));
    // Shade on the road so the inside reads darker than the street outside.
    shade.push(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(cx, 0.03, cz));

    // Walls on each side tile that doesn't open onto a road, pillars where it does.
    const along = w >= d; // runs east-west
    const len = along ? r.x1 - r.x0 + 1 : r.y1 - r.y0 + 1;
    for (let i = 0; i < len; i++) {
      for (const side of [-1, 1]) {
        const tx = along ? r.x0 + i : side < 0 ? r.x0 - 1 : r.x1 + 1;
        const ty = along ? (side < 0 ? r.y0 - 1 : r.y1 + 1) : r.y0 + i;
        const open = isRoad(tx, ty);
        const px = along ? x0 + (i + 0.5) * tile : side < 0 ? x0 : x0 + w;
        const pz = along ? (side < 0 ? z0 : z0 + d) : z0 + (i + 0.5) * tile;
        if (!open) concrete.push(along ? box(tile, ROOF, 0.6, px, ROOF / 2, pz) : box(0.6, ROOF, tile, px, ROOF / 2, pz));
        else if (i % 2 === 0) concrete.push(box(0.8, ROOF, 0.8, px, ROOF / 2, pz));
      }
      // Two lines of ceiling lights, one over each carriageway, one fitting per tile.
      for (const f of [0.3, 0.7]) {
        const lx = along ? x0 + (i + 0.5) * tile : x0 + w * f;
        const lz = along ? z0 + d * f : z0 + (i + 0.5) * tile;
        lights.push(along ? box(tile * 0.6, 0.12, 0.35, lx, ROOF - 0.08, lz) : box(0.35, 0.12, tile * 0.6, lx, ROOF - 0.08, lz));
      }
    }

    // Neon trim around the roof edge and across the two portals.
    trim.push(box(w + 0.9, 0.18, 0.18, cx, ROOF + 0.95, z0 - 0.4), box(w + 0.9, 0.18, 0.18, cx, ROOF + 0.95, z0 + d + 0.4));
    trim.push(box(0.18, 0.18, d + 0.9, x0 - 0.4, ROOF + 0.95, cz), box(0.18, 0.18, d + 0.9, x0 + w + 0.4, ROOF + 0.95, cz));
    if (along) trim.push(box(0.2, 0.3, d, x0 - 0.45, ROOF - 0.2, cz), box(0.2, 0.3, d, x0 + w + 0.45, ROOF - 0.2, cz));
    else trim.push(box(w, 0.3, 0.2, cx, ROOF - 0.2, z0 - 0.45), box(w, 0.3, 0.2, cx, ROOF - 0.2, z0 + d + 0.45));
  }
  if (!def.tunnels.length) return;

  scene.add(new THREE.Mesh(mergeGeometries(concrete), new THREE.MeshStandardMaterial({ color: 0x23242e, roughness: 0.9, metalness: 0.1 })));
  scene.add(new THREE.Mesh(mergeGeometries(lights), new THREE.MeshBasicMaterial({ color: 0xffc070, toneMapped: false })));
  scene.add(new THREE.Mesh(mergeGeometries(trim), new THREE.MeshBasicMaterial({ color: 0xff2e88, toneMapped: false })));
  scene.add(new THREE.Mesh(mergeGeometries(shade), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false })));
}
