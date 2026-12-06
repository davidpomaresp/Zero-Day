// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND } from '../core/zone.js';
import { C } from './palette.js';
import { hash } from './textures.js';

/** @typedef {import('../core/zone.js').ZoneDef} ZoneDef */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number, kind: number }} Block  tile coords, inclusive */

/**
 * Window texture. One tile of it covers FACADE_W x FACADE_H world units, so
 * windows keep the same size on every building, whatever its dimensions.
 * @param {number} seed
 * @param {string[]} palette
 * @param {{ cols: number, rows: number, fill: number, band?: boolean }} look
 */
function facadeTexture(seed, palette, look) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const cw = 128 / look.cols, ch = 128 / look.rows;
  for (let r = 0; r < look.rows; r++) {
    const litFloor = hash(seed, r) > 0.92;
    for (let k = 0; k < look.cols; k++) {
      const v = hash(k + seed * 31, r);
      if (!litFloor && v > look.fill) continue;
      g.globalAlpha = litFloor ? 0.9 : 0.3 + hash(r, k) * 0.65;
      g.fillStyle = palette[Math.floor(hash(r, k + seed) * palette.length)];
      g.fillRect(k * cw + cw * 0.18, r * ch + ch * 0.25, cw * 0.64, ch * 0.5);
    }
    if (look.band) {
      // Balcony slab under each floor: a thin cold line.
      g.globalAlpha = 0.25;
      g.fillStyle = '#9fb4ff';
      g.fillRect(0, r * ch + ch - 2, 128, 1);
    }
  }
  g.globalAlpha = 1;
  // The top-left corner pixel stays black: roofs sample it.
  g.fillStyle = '#000';
  g.fillRect(0, 0, 2, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FACADE_W = 8;
const FACADE_H = 8.4; // three 2.8 floors per tile of texture

/**
 * Box with UVs in world units: windows tile at a fixed size, and the top and
 * bottom faces sample the black corner so roofs stay dark.
 * @param {number} x centre
 * @param {number} z centre
 * @param {number} w
 * @param {number} d
 * @param {number} base bottom height
 * @param {number} h
 * @param {number} seed shifts the windows so neighbours don't match
 */
function facadeBox(x, z, w, d, base, h, seed) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, base + h / 2, z);
  const uv = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('uv'));
  const off = [hash(seed, 1), hash(seed, 2)];
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z, 4 vertices each.
  const faceW = [d, d, 0, 0, w, w];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      if (f === 2 || f === 3) {
        uv.setXY(i, 0.002, 0.998);
      } else {
        uv.setXY(i, off[0] + (uv.getX(i) * faceW[f]) / FACADE_W, off[1] + (base + uv.getY(i) * h) / FACADE_H);
      }
    }
  }
  return geo;
}

/** Plain box for details (roofs, vents, antennas), no texture. */
function plainBox(/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ base, /** @type {number} */ h) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, base + h / 2, z);
  return geo;
}

/** Splits building tiles into rectangles of the same kind (the map draws every building as a rectangle). */
export function findBlocks(/** @type {ZoneDef} */ def) {
  const { cols, rows } = def.grid;
  const seen = new Uint8Array(cols * rows);
  /** @type {Block[]} */
  const blocks = [];
  const isB = (/** @type {number} */ k) => k === GROUND.building || k === GROUND.house || k === GROUND.shed || k === GROUND.midrise;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const kind = def.ground[i];
      if (seen[i] || !isB(kind)) continue;
      let x1 = x;
      while (x1 + 1 < cols && def.ground[y * cols + x1 + 1] === kind && !seen[y * cols + x1 + 1]) x1++;
      let y1 = y;
      const rowOk = (/** @type {number} */ yy) => {
        for (let xx = x; xx <= x1; xx++) if (def.ground[yy * cols + xx] !== kind || seen[yy * cols + xx]) return false;
        return true;
      };
      while (y1 + 1 < rows && rowOk(y1 + 1)) y1++;
      for (let yy = y; yy <= y1; yy++) for (let xx = x; xx <= x1; xx++) seen[yy * cols + xx] = 1;
      blocks.push({ x0: x, y0: y, x1, y1, kind });
    }
  }
  return blocks;
}

const TOWER_PALETTES = [
  ['#7a5cff', '#3a4a9a', '#ffb547'],
  ['#3ef0ff', '#1d4a6a', '#9fe8ff'],
  ['#ff2e88', '#5a2a6a', '#ffb547'],
  ['#ffb547', '#6a4a2a', '#7a5cff'],
];
const RIMS = [C.violet, C.ghost, C.axiom, C.amber];

/**
 * Every building in the city, merged into a handful of meshes (one per look),
 * so a city four times bigger still costs only a few draw calls.
 * @param {THREE.Scene} scene
 * @param {ZoneDef} def
 * @param {number} tile world size of a tile
 * @returns {{ beacons: THREE.Vector3[], facades: Block[] }}
 */
export function buildBuildings(scene, def, tile) {
  const looks = [
    ...TOWER_PALETTES.map((p, i) => facadeTexture(i * 17 + 3, p, { cols: 10, rows: 12, fill: 0.4 })),
    facadeTexture(71, ['#ffcf8a', '#ffb547', '#9fe8ff'], { cols: 6, rows: 3, fill: 0.5, band: true }), // 4: mid-rise flats
    facadeTexture(73, ['#ff9a5a', '#ffcf8a'], { cols: 8, rows: 6, fill: 0.3 }), // 5: houses
    facadeTexture(75, ['#3ef0ff'], { cols: 2, rows: 6, fill: 0.08 }), // 6: sheds: almost no windows
  ];
  /** @type {THREE.BufferGeometry[][]} */
  const byLook = looks.map(() => []);
  /** @type {THREE.BufferGeometry[]} */
  const details = [];
  /** @type {THREE.BufferGeometry[]} */
  const roofs = [];
  /** @type {number[][]} */
  const rims = RIMS.map(() => []);
  /** @type {THREE.Vector3[]} */
  const beacons = [];

  /** @param {number} x @param {number} z @param {number} w @param {number} d @param {number} y @param {number} rim */
  const rimAt = (x, z, w, d, y, rim) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    rims[rim].push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
  };

  // Landmarks bring their own buildings.
  const inLandmark = (/** @type {Block} */ b) => def.landmarks.some((l) => b.x0 >= l.x0 && b.x1 <= l.x1 && b.y0 >= l.y0 && b.y1 <= l.y1);
  const blocks = findBlocks(def).filter((b) => !inLandmark(b));
  for (const b of blocks) {
    const seed = b.x0 * 977 + b.y0 * 131 + b.kind;
    const w = (b.x1 - b.x0 + 1) * tile, d = (b.y1 - b.y0 + 1) * tile;
    const x = b.x0 * tile + w / 2, z = b.y0 * tile + d / 2;
    const edge = b.x0 === 0 || b.y0 === 0 || b.x1 === def.grid.cols - 1 || b.y1 === def.grid.rows - 1;

    if (edge) {
      // Map border: a chunky wall of mid buildings in steps, so it never reads as a flat wall.
      const along = w > d;
      const len = along ? w : d;
      for (let s = 0; s < len; s += 12) {
        const seg = Math.min(12, len - s);
        const h = 10 + hash(seed, s) * 22;
        const cx = along ? b.x0 * tile + s + seg / 2 : x;
        const cz = along ? z : b.y0 * tile + s + seg / 2;
        byLook[Math.floor(hash(s, seed) * 4)].push(facadeBox(cx, cz, along ? seg : w, along ? d : seg, 0, h, seed + s));
      }
      continue;
    }

    if (b.kind === GROUND.house) {
      // Small homes: two floors, a pitched or flat roof, sometimes a garage box.
      const h = 3.2 + hash(seed, 1) * 2.4;
      byLook[5].push(facadeBox(x, z, w * 0.94, d * 0.94, 0, h, seed));
      if (hash(seed, 2) > 0.4) {
        const roof = new THREE.CylinderGeometry(1, 1, 1, 3);
        roof.rotateZ(Math.PI / 2);
        roof.rotateX(Math.PI / 6);
        const along = w >= d;
        if (!along) roof.rotateY(Math.PI / 2);
        roof.scale(along ? w * 0.98 : d * 0.62, 2.2, along ? d * 0.62 : w * 0.98);
        roof.translate(x, h + 0.9, z);
        roofs.push(roof);
      } else {
        // Flat roof with solar panels.
        for (let i = 0; i < 3; i++) details.push(plainBox(x - w * 0.25 + i * w * 0.25, z, w * 0.18, d * 0.5, h, 0.12));
      }
      continue;
    }

    if (b.kind === GROUND.shed) {
      // Industrial sheds: low, long, with roof skylights and big vents.
      const h = 7 + hash(seed, 1) * 5;
      byLook[6].push(facadeBox(x, z, w, d, 0, h, seed));
      const along = w > d;
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4 - 0.5;
        details.push(plainBox(x + (along ? t * w : 0), z + (along ? 0 : t * d), along ? w * 0.08 : w * 0.7, along ? d * 0.7 : d * 0.08, h, 0.5));
      }
      for (let i = 0; i < 3; i++) details.push(plainBox(x + (hash(seed, 10 + i) - 0.5) * w * 0.6, z + (hash(seed, 20 + i) - 0.5) * d * 0.6, 1.2, 1.2, h, 2 + hash(seed, i) * 3));
      rimAt(x, z, w, d, h, 3);
      continue;
    }

    if (b.kind === GROUND.midrise) {
      // Apartment blocks: one volume, sometimes with a recessed top floor and water tanks.
      const floors = 3 + Math.floor(hash(seed, 1) * 6);
      const h = floors * 2.8;
      byLook[4].push(facadeBox(x, z, w, d, 0, h, seed));
      if (hash(seed, 3) > 0.5) byLook[4].push(facadeBox(x, z, w * 0.7, d * 0.7, h, 2.8, seed + 5));
      const top = hash(seed, 3) > 0.5 ? h + 2.8 : h;
      details.push(plainBox(x + w * 0.25, z - d * 0.2, 1.4, 1.4, top, 1.8));
      details.push(plainBox(x - w * 0.2, z + d * 0.2, 2.2, 1.2, top, 0.8));
      rimAt(x, z, w, d, h, Math.floor(hash(seed, 4) * RIMS.length));
      continue;
    }

    // Downtown: a podium over the footprint, then 1-3 setback towers.
    const look = Math.floor(hash(seed, 5) * 4);
    const podium = 3 + hash(seed, 1) * 3;
    byLook[look].push(facadeBox(x, z, w, d, 0, podium, seed));
    rimAt(x, z, w, d, podium, look);
    const n = 1 + Math.floor(hash(seed, 2) * 3);
    for (let i = 0; i < n; i++) {
      const tw = w * (0.35 + hash(seed, 10 + i) * 0.35);
      const td = d * (0.35 + hash(seed, 20 + i) * 0.35);
      const tx = x - w / 2 + tw / 2 + 1 + hash(seed, 30 + i) * Math.max(0, w - tw - 2);
      const tz = z - d / 2 + td / 2 + 1 + hash(seed, 40 + i) * Math.max(0, d - td - 2);
      const th = 14 + Math.pow(hash(seed, 50 + i), 2) * 70;
      const tl = Math.floor(hash(seed, 55 + i) * 4);
      byLook[tl].push(facadeBox(tx, tz, tw, td, podium, th, seed + i * 7));
      rimAt(tx, tz, tw, td, podium + th, tl);
      let top = podium + th;
      if (hash(seed, 60 + i) > 0.6) {
        const sh = 6 + hash(seed, 70 + i) * 14;
        byLook[tl].push(facadeBox(tx, tz, tw * 0.6, td * 0.6, top, sh, seed + i * 13));
        rimAt(tx, tz, tw * 0.6, td * 0.6, top + sh, tl);
        top += sh;
      }
      if (hash(seed, 3 + i) > 0.5) {
        const ah = 3 + hash(seed, 4 + i) * 6;
        details.push(plainBox(tx, tz, 0.15, 0.15, top, ah));
        beacons.push(new THREE.Vector3(tx, top + ah, tz));
      }
    }
  }

  looks.forEach((tex, i) => {
    if (!byLook[i].length) return;
    const mesh = new THREE.Mesh(
      mergeGeometries(byLook[i]),
      new THREE.MeshStandardMaterial({ color: i === 5 ? 0x1a1420 : 0x0c0e1c, roughness: 0.45, metalness: i === 5 ? 0.2 : 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: i === 6 ? 2.5 : i >= 4 ? 1.3 : 1.6 }),
    );
    scene.add(mesh);
  });
  if (details.length) scene.add(new THREE.Mesh(mergeGeometries(details), new THREE.MeshStandardMaterial({ color: 0x23263a, metalness: 0.8, roughness: 0.4 })));
  if (roofs.length) scene.add(new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshStandardMaterial({ color: 0x2a1e2e, metalness: 0.3, roughness: 0.6 })));
  rims.forEach((pts, i) => {
    if (!pts.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: RIMS[i], transparent: true, opacity: 0.75 })));
  });
  return { beacons, facades: blocks };
}
