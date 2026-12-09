// @ts-check
import * as THREE from 'three';
import { MURALS, muralTexture } from './murals.js';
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
  ['#e8f4ff', '#9fb4ff', '#ffffff'],
  ['#8affc1', '#2a6a5a', '#3ef0ff'],
];
const RIMS = [C.violet, C.ghost, C.axiom, C.amber];
const SIGN_COLORS = [0xff2e88, 0x3ef0ff, 0xffb547, 0x8affc1, 0xff5a3c, 0x7a5cff];
const SIGN_WORDS = ['ホテル', 'BAR', 'ラーメン', 'PACHI', '酒', 'カラオケ'];

/** Vertical neon sign: dark board, glowing border and stacked characters. */
function verticalSign(/** @type {string} */ word, /** @type {number} */ color) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const hex = '#' + color.toString(16).padStart(6, '0');
  g.fillStyle = '#0a0612';
  g.fillRect(0, 0, 64, 256);
  g.strokeStyle = hex;
  g.lineWidth = 5;
  g.strokeRect(4, 4, 56, 248);
  g.fillStyle = hex;
  g.shadowColor = hex;
  g.shadowBlur = 10;
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const chars = [...word];
  chars.forEach((ch, i) => g.fillText(ch, 32, 256 * ((i + 0.5) / chars.length)));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Cladding: base colour and how metallic. Mixed with every window palette, so no two districts match. */
const CLADDING = [
  { color: 0x0c0e1c, metal: 0.85 }, // black glass
  { color: 0x163056, metal: 0.8 },  // blue glass
  { color: 0x6a707c, metal: 0.3 },  // white concrete
  { color: 0x3a2814, metal: 0.7 },  // bronze
  { color: 0x0f3a3c, metal: 0.75 }, // teal glass
  { color: 0x2a1a30, metal: 0.6 },  // plum
];
const MIDRISE = [
  { color: 0x4a2420, metal: 0.05 }, // brick
  { color: 0x44464e, metal: 0.1 },  // concrete
  { color: 0x2e3e5c, metal: 0.15 }, // painted blue
  { color: 0x5a4420, metal: 0.1 },  // ochre
  { color: 0x1d5a58, metal: 0.1 },  // teal paint
  { color: 0x7a3422, metal: 0.05 }, // terracotta
  { color: 0x6a2a4e, metal: 0.1 },  // plum paint
  { color: 0x2f5a34, metal: 0.1 },  // bottle green
];
const HOUSES = [0x4a3a5a, 0x2e4a4a, 0x5a3a30, 0x3a3a50];

const ADS = [
  ['KAIJU COLA', '#ff2e88'], ['BYTE BURGER', '#ffb547'], ['SYNTH·OS', '#3ef0ff'], ['ZEN CHIP', '#8affc1'],
  ['NEXUS 9', '#7a5cff'], ['ORBITAL AIR', '#9fe8ff'], ['ROBO SUSHI', '#ff6a5a'], ['VOLT', '#3ef0ff'],
];

/** Neon ad board texture. */
function adTexture(/** @type {string} */ text, /** @type {string} */ color) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const grad = g.createLinearGradient(0, 0, 512, 192);
  grad.addColorStop(0, '#08040f');
  grad.addColorStop(1, '#1a0a2a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = color;
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 176);
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 24;
  g.font = 'bold 76px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Round tower with windows wrapped around it at the same size as on boxes. */
function facadeCylinder(/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r, /** @type {number} */ base, /** @type {number} */ h, /** @type {number} */ seed, top = r) {
  const geo = new THREE.CylinderGeometry(top, r, h, 20, 1, true);
  geo.translate(x, base + h / 2, z);
  const uv = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('uv'));
  const around = (2 * Math.PI * r) / FACADE_W;
  const off = [hash(seed, 1), hash(seed, 2)];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, off[0] + uv.getX(i) * Math.round(around), off[1] + (base + uv.getY(i) * h) / FACADE_H);
  return geo;
}

/**
 * Every building in the city, merged into a handful of meshes (one per look),
 * so a city four times bigger still costs only a few draw calls.
 * Downtown blocks pick one of several shapes: setback towers, round towers,
 * twin towers with a sky bridge, stepped pyramids, slabs and twisting stacks.
 * @param {THREE.Scene} scene
 * @param {ZoneDef} def
 * @param {number} tile world size of a tile
 * @returns {{ beacons: THREE.Vector3[], facades: Block[] }}
 */
export function buildBuildings(scene, def, tile) {
  /** @type {{ tex: THREE.Texture, color: number, metal: number, glow: number }[]} */
  const looks = [];
  // Towers: every window palette on every cladding.
  const towerTex = TOWER_PALETTES.map((p, i) => facadeTexture(i * 17 + 3, p, { cols: 10, rows: 12, fill: 0.4 }));
  for (const tex of towerTex) for (const c of CLADDING) looks.push({ tex, color: c.color, metal: c.metal, glow: c.metal < 0.5 ? 1.1 : 1.6 });
  const TOWER_LOOKS = looks.length;
  const flats = facadeTexture(71, ['#ffcf8a', '#ffb547', '#9fe8ff'], { cols: 6, rows: 3, fill: 0.5, band: true });
  const MID0 = looks.length;
  for (const c of MIDRISE) looks.push({ tex: flats, color: c.color, metal: c.metal, glow: 1.2 });
  const homes = facadeTexture(73, ['#ff9a5a', '#ffcf8a'], { cols: 8, rows: 6, fill: 0.3 });
  const HOUSE0 = looks.length;
  for (const color of HOUSES) looks.push({ tex: homes, color, metal: 0.1, glow: 1.2 });
  const SHED = looks.length;
  looks.push({ tex: facadeTexture(75, ['#3ef0ff'], { cols: 2, rows: 6, fill: 0.08 }), color: 0x1e2028, metal: 0.4, glow: 2.5 });

  /** @type {THREE.BufferGeometry[][]} */
  const byLook = looks.map(() => []);
  /** @type {THREE.BufferGeometry[]} */
  const details = [];
  /** @type {THREE.BufferGeometry[]} */
  const roofs = [];
  /** @type {THREE.BufferGeometry[][]} */
  const ads = ADS.map(() => []);
  /** Vertical neon on tower corners: the clean downtown look. @type {THREE.BufferGeometry[][]} */
  const edges = RIMS.map(() => []);
  /** Hanging shop signs in the old blocks, one mesh per colour. @type {THREE.BufferGeometry[][]} */
  const hanging = SIGN_COLORS.map(() => []);
  /** Street clutter on the old blocks: AC units, fire escapes, pipes. @type {THREE.BufferGeometry[]} */
  const clutter = [];
  /** Cables with lanterns strung across alleys and streets. @type {number[]} */
  const cables = [];
  /** @type {THREE.BufferGeometry[]} */
  const lanterns = [];
  /** @type {THREE.BufferGeometry[]} */
  const holo = [];
  /** @type {number[][]} */
  const rims = RIMS.map(() => []);
  /** @type {THREE.Vector3[]} */
  const beacons = [];

  /** @param {number} x @param {number} z @param {number} w @param {number} d @param {number} y @param {number} rim */
  const rimAt = (x, z, w, d, y, rim) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    rims[rim % RIMS.length].push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
  };
  /** Something on top of a tower so the skyline isn't flat. @param {number} x @param {number} z @param {number} w @param {number} d @param {number} top @param {number} seed */
  const topper = (x, z, w, d, top, seed) => {
    const r = hash(seed, 90);
    const m = Math.min(w, d);
    if (r < 0.25) {
      // Spire with a beacon.
      const sp = new THREE.ConeGeometry(m * 0.12, 8 + hash(seed, 91) * 10, 6);
      sp.translate(x, top + (8 + hash(seed, 91) * 10) / 2, z);
      details.push(sp);
      beacons.push(new THREE.Vector3(x, top + 8 + hash(seed, 91) * 10, z));
    } else if (r < 0.4) {
      // Glass dome.
      const dome = new THREE.SphereGeometry(m * 0.35, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      dome.translate(x, top, z);
      roofs.push(dome);
    } else if (r < 0.55) {
      // Hologram ring floating over the roof.
      const ring = new THREE.TorusGeometry(m * 0.4, 0.15, 6, 32).rotateX(Math.PI / 2);
      ring.translate(x, top + 3 + hash(seed, 92) * 3, z);
      holo.push(ring);
      const ring2 = new THREE.TorusGeometry(m * 0.28, 0.12, 6, 32).rotateX(Math.PI / 2);
      ring2.translate(x, top + 5.5 + hash(seed, 92) * 3, z);
      holo.push(ring2);
    } else if (r < 0.8) {
      // Billboard on legs, facing a random side.
      const a = Math.floor(hash(seed, 93) * ADS.length);
      const bw = Math.min(14, Math.max(6, w * 0.8)), bh = bw * 0.375;
      const board = new THREE.PlaneGeometry(bw, bh);
      const side = Math.floor(hash(seed, 94) * 4);
      board.rotateY((side * Math.PI) / 2);
      const ox = side === 1 ? d / 2 : side === 3 ? -d / 2 : 0;
      const oz = side === 0 ? d / 2 : side === 2 ? -d / 2 : 0;
      board.translate(x + ox * 0.6, top + 1.5 + bh / 2, z + oz * 0.6);
      ads[a].push(board);
      details.push(plainBox(x + ox * 0.6, z + oz * 0.6, 0.3, 0.3, top, 1.5));
    } else {
      // Rooftop clutter: tanks and vents.
      details.push(plainBox(x + w * 0.2, z - d * 0.2, 2, 2, top, 1.6));
      details.push(plainBox(x - w * 0.2, z + d * 0.15, 3, 1.4, top, 1));
    }
  };

  /** Neon strips up the four corners of a tower. */
  const cornerStrips = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ base, /** @type {number} */ h, /** @type {number} */ look) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) edges[look % RIMS.length].push(plainBox(x + sx * (w / 2 + 0.05), z + sz * (d / 2 + 0.05), 0.18, 0.18, base, h));
  };

  /**
   * The old blocks get dense and lived-in: hanging neon signs, AC units, a fire escape,
   * drainpipes, and a cable with lanterns strung to the building across the street.
   */
  /** Painted murals on blank ground floors, one mesh per design. @type {THREE.BufferGeometry[][]} */
  const murals = MURALS.map(() => []);
  const dressOldBlock = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ h, /** @type {number} */ seed) => {
    // Each face: 0 +z, 1 -z, 2 +x, 3 -x. Things stick out of the wall by `out`.
    for (let f = 0; f < 4; f++) {
      const alongX = f < 2;
      const len = alongX ? w : d;
      const sgn = f % 2 === 0 ? 1 : -1;
      /** Point on face f at offset t along it, height y, out units from the wall. */
      const on = (/** @type {number} */ t, /** @type {number} */ out) =>
        alongX ? [x + t, z + sgn * (d / 2 + out)] : [x + sgn * (w / 2 + out), z + t];
      // AC units under windows.
      const n = Math.floor(len / 5);
      for (let i = 0; i < n; i++) {
        for (let fl = 1; fl < h / 2.8; fl++) {
          if (hash(seed + f * 7 + i, fl) > 0.3) continue;
          const [px, pz] = on(-len / 2 + (i + 0.5) * (len / n), 0.35);
          clutter.push(plainBox(px, pz, alongX ? 1 : 0.7, alongX ? 0.7 : 1, fl * 2.8 - 1.2, 0.6));
        }
      }
      // Hanging signs at street level, up to three per face.
      for (let k = 0; k < 3; k++) {
        if (hash(seed + k * 101, 40 + f) > 0.55) continue;
        const c = Math.floor(hash(seed + k * 101, 50 + f) * SIGN_COLORS.length);
        const t = (hash(seed + k * 101, 60 + f) - 0.5) * len * 0.8;
        const [px, pz] = on(t, 1.2);
        const sh = Math.min(Math.max(2, h - 3.2), 3 + hash(seed + k * 101, 70 + f) * 3);
        hanging[c].push(plainBox(px, pz, alongX ? 0.25 : 1.4, alongX ? 1.4 : 0.25, 2.8, sh));
        const [bx, bz] = on(t, 0.6);
        clutter.push(plainBox(bx, bz, alongX ? 0.1 : 1.2, alongX ? 1.2 : 0.1, 2.8 + sh - 0.3, 0.1));
        // A lit awning over the shop door under it, now and then.
        if (hash(seed + k, 75 + f) < 0.4) {
          const [ax, az] = on(t, 0.9);
          hanging[(c + 1) % SIGN_COLORS.length].push(plainBox(ax, az, alongX ? 3 : 1.8, alongX ? 1.8 : 3, 2.4, 0.12));
        }
      }
      // A mural across the ground floor on some faces: colour where there was a blank wall.
      if (hash(seed, 110 + f) < 0.3 && len > 7) {
        const mw = Math.min(len * 0.7, 12), mh = Math.min(h - 0.5, 5.5);
        const [px, pz] = on((hash(seed, 115 + f) - 0.5) * (len - mw) * 0.8, 0.07);
        const plane = new THREE.PlaneGeometry(mw, mh).rotateY([0, Math.PI, Math.PI / 2, -Math.PI / 2][f]).translate(px, mh / 2 + 0.2, pz);
        murals[Math.floor(hash(seed, 120 + f) * MURALS.length)].push(plane);
      }
      // Drainpipe down one corner.
      if (hash(seed, 80 + f) < 0.5) {
        const [px, pz] = on(len / 2 - 0.4, 0.2);
        clutter.push(plainBox(px, pz, 0.25, 0.25, 0, h));
      }
    }
    // Fire escape: landings and ladders up one face.
    if (hash(seed, 90) < 0.7 && h > 8) {
      const alongX = w >= d;
      const fx = alongX ? x : x + w / 2 + 0.7;
      const fz = alongX ? z + d / 2 + 0.7 : z;
      for (let fl = 1; fl < h / 2.8; fl++) {
        clutter.push(plainBox(fx, fz, alongX ? 4 : 1.2, alongX ? 1.2 : 4, fl * 2.8 - 0.1, 0.1));
        clutter.push(plainBox(fx + (alongX ? (fl % 2 ? 1.5 : -1.5) : 0), fz + (alongX ? 0 : (fl % 2 ? 1.5 : -1.5)), 0.6, 0.6, fl * 2.8 - 2.8, 2.8));
        clutter.push(plainBox(fx, fz + (alongX ? 0.55 : 0), alongX ? 4 : 0.05, alongX ? 0.05 : 4, fl * 2.8 + 0.8, 0.06));
      }
    }
    // A cable with lanterns to the next building over the street, sagging a bit.
    if (hash(seed, 95) < 0.6) {
      const alongX = hash(seed, 96) < 0.5;
      const sgn = hash(seed, 97) < 0.5 ? 1 : -1;
      const y0 = Math.min(h - 0.5, 5 + hash(seed, 98) * 4);
      const sx0 = alongX ? x + sgn * w / 2 : x, sz0 = alongX ? z : z + sgn * d / 2;
      const span = 14;
      const sx1 = alongX ? sx0 + sgn * span : sx0, sz1 = alongX ? sz0 : sz0 + sgn * span;
      const segs = 8;
      for (let i = 0; i < segs; i++) {
        const a = i / segs, b = (i + 1) / segs;
        const sag = (/** @type {number} */ t) => Math.sin(t * Math.PI) * 1.2;
        cables.push(sx0 + (sx1 - sx0) * a, y0 - sag(a), sz0 + (sz1 - sz0) * a, sx0 + (sx1 - sx0) * b, y0 - sag(b), sz0 + (sz1 - sz0) * b);
        if (i > 0) lanterns.push(new THREE.SphereGeometry(0.28, 6, 4).translate(sx0 + (sx1 - sx0) * a, y0 - sag(a) - 0.4, sz0 + (sz1 - sz0) * a));
      }
    }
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
        byLook[Math.floor(hash(s, seed) * TOWER_LOOKS)].push(facadeBox(cx, cz, along ? seg : w, along ? d : seg, 0, h, seed + s));
      }
      continue;
    }

    if (b.kind === GROUND.house) {
      // Small homes in four colours: two floors, a pitched or flat roof.
      const h = 3.2 + hash(seed, 1) * 2.4;
      byLook[HOUSE0 + Math.floor(hash(seed, 7) * HOUSES.length)].push(facadeBox(x, z, w * 0.94, d * 0.94, 0, h, seed));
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
      byLook[SHED].push(facadeBox(x, z, w, d, 0, h, seed));
      const along = w > d;
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4 - 0.5;
        details.push(plainBox(x + (along ? t * w : 0), z + (along ? 0 : t * d), along ? w * 0.08 : w * 0.7, along ? d * 0.7 : d * 0.08, h, 0.5));
      }
      for (let i = 0; i < 3; i++) details.push(plainBox(x + (hash(seed, 10 + i) - 0.5) * w * 0.6, z + (hash(seed, 20 + i) - 0.5) * d * 0.6, 1.2, 1.2, h, 2 + hash(seed, i) * 3));
      // Some sheds have a chimney stack.
      if (hash(seed, 30) > 0.6) details.push(new THREE.CylinderGeometry(0.8, 1.1, 18, 10).translate(x + w * 0.3, h + 9, z));
      rimAt(x, z, w, d, h, 3);
      continue;
    }

    if (b.kind === GROUND.midrise) {
      // Apartment blocks: brick, concrete, painted. Some step back on top, some have balconies.
      const look = MID0 + Math.floor(hash(seed, 6) * MIDRISE.length);
      const floors = 3 + Math.floor(hash(seed, 1) * 6);
      const h = floors * 2.8;
      byLook[look].push(facadeBox(x, z, w, d, 0, h, seed));
      if (hash(seed, 3) > 0.5) byLook[look].push(facadeBox(x, z, w * 0.7, d * 0.7, h, 2.8, seed + 5));
      if (hash(seed, 8) > 0.5) {
        // Balcony slabs along the longest side.
        const along = w >= d;
        for (let f = 1; f < floors; f++) {
          details.push(along ? plainBox(x, z + d / 2 + 0.4, w * 0.9, 0.8, f * 2.8 - 0.1, 0.15) : plainBox(x + w / 2 + 0.4, z, 0.8, d * 0.9, f * 2.8 - 0.1, 0.15));
        }
      }
      const top = hash(seed, 3) > 0.5 ? h + 2.8 : h;
      topper(x, z, w * 0.7, d * 0.7, top, seed + 3);
      rimAt(x, z, w, d, h, Math.floor(hash(seed, 4) * RIMS.length));
      dressOldBlock(x, z, w, d, h, seed);
      continue;
    }

    // Downtown: a podium over the footprint, then a tower in one of several shapes.
    const look = Math.floor(hash(seed, 5) * TOWER_LOOKS);
    const podium = 3 + hash(seed, 1) * 3;
    byLook[look].push(facadeBox(x, z, w, d, 0, podium, seed));
    rimAt(x, z, w, d, podium, look);
    // Dense, Blade Runner streets downtown too: the podium gets the same clutter as the old blocks.
    dressOldBlock(x, z, w, d, podium, seed);
    const shape = Math.floor(hash(seed, 9) * 6);
    const m = Math.min(w, d);
    const tl = Math.floor(hash(seed, 55) * TOWER_LOOKS);

    if (shape === 1 && m >= 14) {
      // Round tower, sometimes tapering.
      const r = m * 0.36, th = 30 + hash(seed, 50) * 60;
      byLook[tl].push(facadeCylinder(x, z, r, podium, th, seed, hash(seed, 51) > 0.5 ? r * 0.75 : r));
      const cap = new THREE.CircleGeometry(hash(seed, 51) > 0.5 ? r * 0.75 : r, 20).rotateX(-Math.PI / 2).translate(x, podium + th, z);
      roofs.push(cap);
      topper(x, z, r, r, podium + th, seed);
      continue;
    }
    if (shape === 2 && Math.max(w, d) >= 24) {
      // Twin towers joined by a sky bridge.
      const along = w >= d;
      const tw = along ? w * 0.3 : w * 0.6, td = along ? d * 0.6 : d * 0.3;
      const th = 40 + hash(seed, 50) * 40;
      for (const s of [-1, 1]) {
        const tx = x + (along ? s * w * 0.27 : 0), tz = z + (along ? 0 : s * d * 0.27);
        byLook[tl].push(facadeBox(tx, tz, tw, td, podium, th, seed + s));
        rimAt(tx, tz, tw, td, podium + th, tl);
        topper(tx, tz, tw, td, podium + th, seed + s * 5);
      }
      const by = podium + th * 0.7;
      byLook[tl].push(facadeBox(x, z, along ? w * 0.3 : tw * 0.4, along ? td * 0.4 : d * 0.3, by, 3, seed + 9));
      holo.push(new THREE.BoxGeometry(along ? w * 0.3 : 0.15, 0.15, along ? 0.15 : d * 0.3).translate(x, by - 0.1, z));
      continue;
    }
    if (shape === 3) {
      // Stepped "wedding cake": each tier smaller than the last.
      let tw = w * 0.85, td = d * 0.85, y = podium;
      const tiers = 3 + Math.floor(hash(seed, 50) * 3);
      for (let i = 0; i < tiers; i++) {
        const th = 8 + hash(seed, 60 + i) * 10;
        byLook[tl].push(facadeBox(x, z, tw, td, y, th, seed + i * 3));
        rimAt(x, z, tw, td, y + th, tl + i);
        y += th;
        tw *= 0.75;
        td *= 0.75;
      }
      topper(x, z, tw, td, y, seed);
      continue;
    }
    if (shape === 4) {
      // Twisting stack: boxes turned a little more on every floor group.
      const tw = m * 0.55, th = 6;
      const n = 6 + Math.floor(hash(seed, 50) * 8);
      for (let i = 0; i < n; i++) {
        const g = facadeBox(0, 0, tw, tw, 0, th, seed + i);
        g.rotateY(i * 0.12);
        g.translate(x, podium + i * th, z);
        byLook[tl].push(g);
      }
      topper(x, z, tw, tw, podium + n * th, seed);
      continue;
    }

    // Classic: 1-3 setback towers.
    const n = 1 + Math.floor(hash(seed, 2) * 3);
    for (let i = 0; i < n; i++) {
      const tw = w * (0.35 + hash(seed, 10 + i) * 0.35);
      const td = d * (0.35 + hash(seed, 20 + i) * 0.35);
      const tx = x - w / 2 + tw / 2 + 1 + hash(seed, 30 + i) * Math.max(0, w - tw - 2);
      const tz = z - d / 2 + td / 2 + 1 + hash(seed, 40 + i) * Math.max(0, d - td - 2);
      const th = 14 + Math.pow(hash(seed, 50 + i), 2) * 70;
      const ti = Math.floor(hash(seed, 55 + i) * TOWER_LOOKS);
      byLook[ti].push(facadeBox(tx, tz, tw, td, podium, th, seed + i * 7));
      rimAt(tx, tz, tw, td, podium + th, ti);
      if (hash(seed, 85 + i) < 0.3) cornerStrips(tx, tz, tw, td, podium, th, ti);
      // Huge vertical sign bolted to the tower, high above the street.
      if (hash(seed, 86 + i) < 0.6 && th > 20) {
        const c = Math.floor(hash(seed, 87 + i) * SIGN_COLORS.length);
        const side = hash(seed, 88 + i) < 0.5 ? 1 : -1;
        const sh = Math.min(th - 6, 10 + hash(seed, 89 + i) * 12);
        hanging[c].push(hash(seed, 84 + i) < 0.5
          ? plainBox(tx + side * (tw / 2 + 1.2), tz, 0.4, 2.4, podium + 4, sh)
          : plainBox(tx, tz + side * (td / 2 + 1.2), 2.4, 0.4, podium + 4, sh));
      }
      let top = podium + th;
      if (hash(seed, 60 + i) > 0.6) {
        const sh = 6 + hash(seed, 70 + i) * 14;
        byLook[ti].push(facadeBox(tx, tz, tw * 0.6, td * 0.6, top, sh, seed + i * 13));
        rimAt(tx, tz, tw * 0.6, td * 0.6, top + sh, ti);
        top += sh;
      }
      topper(tx, tz, tw * 0.6, td * 0.6, top, seed + i * 17);
    }
  }

  looks.forEach((look, i) => {
    if (!byLook[i].length) return;
    const mesh = new THREE.Mesh(
      mergeGeometries(byLook[i]),
      new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.45, metalness: look.metal, emissive: 0xffffff, emissiveMap: look.tex, emissiveIntensity: look.glow, side: THREE.DoubleSide }),
    );
    scene.add(mesh);
  });
  if (details.length) scene.add(new THREE.Mesh(mergeGeometries(details.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x23263a, metalness: 0.8, roughness: 0.4 })));
  if (roofs.length) scene.add(new THREE.Mesh(mergeGeometries(roofs.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x2a1e2e, metalness: 0.5, roughness: 0.3, emissive: 0x3ef0ff, emissiveIntensity: 0.05 })));
  if (holo.length) scene.add(new THREE.Mesh(mergeGeometries(holo.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshBasicMaterial({ color: 0x3ef0ff, toneMapped: false, transparent: true, opacity: 0.85 })));
  ads.forEach((geos, i) => {
    if (!geos.length) return;
    scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: adTexture(ADS[i][0], ADS[i][1]), toneMapped: false, side: THREE.DoubleSide })));
  });
  edges.forEach((geos, i) => {
    if (geos.length) scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ color: RIMS[i], toneMapped: false })));
  });
  hanging.forEach((geos, i) => {
    if (geos.length) scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ map: verticalSign(SIGN_WORDS[i], SIGN_COLORS[i]), toneMapped: false })));
  });
  murals.forEach((geos, i) => {
    if (!geos.length) return;
    const tex = muralTexture(MURALS[i], i);
    scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.32 })));
  });
  if (clutter.length) scene.add(new THREE.Mesh(mergeGeometries(clutter), new THREE.MeshStandardMaterial({ color: 0x3a3c48, metalness: 0.5, roughness: 0.6 })));
  if (cables.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(cables, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x0a0a10 })));
  }
  if (lanterns.length) scene.add(new THREE.Mesh(mergeGeometries(lanterns), new THREE.MeshBasicMaterial({ color: 0xffa860, toneMapped: false })));
  rims.forEach((pts, i) => {
    if (!pts.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: RIMS[i], transparent: true, opacity: 0.75 })));
  });
  return { beacons, facades: blocks };
}
