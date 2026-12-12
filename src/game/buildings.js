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
 * @param {{ cols: number, rows: number, fill: number, band?: boolean, style?: 'dots' | 'ribbon' | 'slit' | 'office' }} look
 */
function facadeTexture(seed, palette, look) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const cw = 128 / look.cols, ch = 128 / look.rows;
  const style = look.style ?? 'dots';
  const pick = (/** @type {number} */ r, /** @type {number} */ k) => palette[Math.floor(hash(r, k + seed) * palette.length)];
  for (let r = 0; r < look.rows; r++) {
    const litFloor = hash(seed, r) > 0.92;
    if (style === 'ribbon') {
      // Continuous strip windows: a dim glass band per floor, with lit stretches along it.
      g.globalAlpha = 0.16;
      g.fillStyle = palette[0];
      g.fillRect(0, r * ch + ch * 0.3, 128, ch * 0.42);
      let k = 0;
      while (k < look.cols) {
        const run = 1 + Math.floor(hash(k + seed * 7, r) * 4);
        if (litFloor || hash(k + seed * 31, r + 9) < look.fill) {
          g.globalAlpha = litFloor ? 0.9 : 0.45 + hash(r, k) * 0.5;
          g.fillStyle = pick(r, k);
          g.fillRect(k * cw + 1, r * ch + ch * 0.32, run * cw - 2, ch * 0.38);
        }
        k += run;
      }
      continue;
    }
    if (style === 'office') {
      // Glass office floors: every bay faintly lit, mullions between, whole floors on at night.
      for (let k = 0; k < look.cols; k++) {
        const on = litFloor || hash(k + seed * 31, r) < look.fill;
        g.globalAlpha = on ? 0.55 + hash(r, k) * 0.4 : 0.1;
        g.fillStyle = on ? pick(r, k) : palette[0];
        g.fillRect(k * cw + 1, r * ch + 2, cw - 2, ch - 4);
      }
      continue;
    }
    for (let k = 0; k < look.cols; k++) {
      const v = hash(k + seed * 31, r);
      if (!litFloor && v > look.fill) continue;
      g.globalAlpha = litFloor ? 0.9 : 0.3 + hash(r, k) * 0.65;
      g.fillStyle = pick(r, k);
      // Slits: tall and narrow, art deco. Dots: the usual punched windows.
      if (style === 'slit') g.fillRect(k * cw + cw * 0.35, r * ch + ch * 0.12, cw * 0.3, ch * 0.76);
      else g.fillRect(k * cw + cw * 0.18, r * ch + ch * 0.25, cw * 0.64, ch * 0.5);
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
 * Straight-sided tower on a regular polygon (3 = wedge, 6 = hex, 8 = octagon): flat faces,
 * windows at the usual size, optionally narrowing towards the top.
 * @param {number} x @param {number} z @param {number} r corner radius @param {number} sides
 * @param {number} base @param {number} h @param {number} seed @param {number} rot @param {number} [top] radius at the top
 */
function facadePrism(x, z, r, sides, base, h, seed, rot, top = r) {
  /** @type {number[]} */ const pos = [];
  /** @type {number[]} */ const nor = [];
  /** @type {number[]} */ const uv = [];
  /** @type {number[]} */ const idx = [];
  const off = [hash(seed, 1), hash(seed, 2)];
  for (let i = 0; i < sides; i++) {
    const a0 = rot + (i / sides) * Math.PI * 2, a1 = rot + ((i + 1) / sides) * Math.PI * 2;
    const p = [[Math.cos(a0) * r, 0, Math.sin(a0) * r], [Math.cos(a1) * r, 0, Math.sin(a1) * r], [Math.cos(a1) * top, h, Math.sin(a1) * top], [Math.cos(a0) * top, h, Math.sin(a0) * top]];
    const am = (a0 + a1) / 2;
    const n = new THREE.Vector3(Math.cos(am), (r - top) / h, Math.sin(am)).normalize();
    const faceW = Math.hypot(p[1][0] - p[0][0], p[1][2] - p[0][2]);
    const v0 = pos.length / 3;
    p.forEach(([px, py, pz], k) => {
      pos.push(x + px, base + py, z + pz);
      nor.push(n.x, n.y, n.z);
      uv.push(off[0] + i * 0.37 + ((k === 1 || k === 2 ? 1 : 0) * faceW) / FACADE_W, off[1] + (base + py) / FACADE_H);
    });
    idx.push(v0, v0 + 2, v0 + 1, v0, v0 + 3, v0 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Flat polygon roof for a prism. @param {number} x @param {number} z @param {number} r @param {number} sides @param {number} y @param {number} rot */
function prismCap(x, z, r, sides, y, rot) {
  return new THREE.CircleGeometry(r, sides, -rot, Math.PI * 2).rotateX(-Math.PI / 2).translate(x, y, z);
}

/** A thin box from a to b (world), for struts and bracing. @param {number[]} a @param {number[]} b @param {number} t thickness */
function strut(a, b, t) {
  const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const geo = new THREE.BoxGeometry(t, v.length(), t);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()));
  geo.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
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
  // Other facade styles, each on the claddings that suit it.
  /** @param {THREE.Texture[]} texs @param {number[]} clads @returns {{ start: number, n: number }} */
  const family = (texs, clads) => {
    const start = looks.length;
    for (const tex of texs) for (const ci of clads) looks.push({ tex, color: CLADDING[ci].color, metal: CLADDING[ci].metal, glow: CLADDING[ci].metal < 0.5 ? 1.1 : 1.5 });
    return { start, n: looks.length - start };
  };
  const RIBBON = family([['#9fe8ff', '#3ef0ff', '#e8f4ff'], ['#ffcf8a', '#ffb547', '#fff1c9'], ['#ff6aa8', '#7a5cff', '#ffcf8a']].map((p, i) => facadeTexture(101 + i * 7, p, { cols: 12, rows: 12, fill: 0.45, style: 'ribbon' })), [0, 1, 2, 4]);
  const SLIT = family([['#ffcf8a', '#ffb547'], ['#e8f4ff', '#9fb4ff'], ['#8affc1', '#3ef0ff']].map((p, i) => facadeTexture(131 + i * 7, p, { cols: 16, rows: 6, fill: 0.5, style: 'slit' })), [3, 2, 5]);
  const OFFICE = family([['#1d3a5a', '#cfe8ff', '#e8f4ff', '#9fd8ff'], ['#2a2a3a', '#fff1c9', '#ffcf8a', '#e8f4ff']].map((p, i) => facadeTexture(151 + i * 7, p, { cols: 8, rows: 12, fill: 0.35, style: 'office' })), [0, 1, 4]);
  const pickIn = (/** @type {{ start: number, n: number }} */ f, /** @type {number} */ seed, /** @type {number} */ k) => f.start + Math.floor(hash(seed, k) * f.n);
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
  /** Bare concrete: fins, floor slabs, crowns. @type {THREE.BufferGeometry[]} */
  const concrete = [];
  /** Dark steel: exoskeletons, struts, frames. @type {THREE.BufferGeometry[]} */
  const steel = [];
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
      // The old blocks: a row of separate buildings along the block, each its own height,
      // paint, roof and frontage, so a street reads as many houses and not one box.
      const along = w >= d;
      const len = along ? w : d;
      /** @type {number[]} */
      const cuts = [0];
      while (cuts[cuts.length - 1] < len) cuts.push(Math.min(len, cuts[cuts.length - 1] + 7 + hash(seed, cuts.length) * 7));
      if (len - cuts[cuts.length - 2] < 5 && cuts.length > 2) cuts.splice(cuts.length - 2, 1);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const ls = seed * 7 + i * 13;
        const L = cuts[i + 1] - cuts[i];
        const lx = along ? x - w / 2 + cuts[i] + L / 2 : x, lz = along ? z : z - d / 2 + cuts[i] + L / 2;
        const lw = along ? L - 0.15 : w, ld = along ? d : L - 0.15;
        const look = MID0 + Math.floor(hash(ls, 6) * MIDRISE.length);
        const floors = 2 + Math.floor(hash(ls, 1) * 7);
        const h = floors * 2.8;
        byLook[look].push(facadeBox(lx, lz, lw, ld, 0, h, ls));
        // Cornice and a shopfront band: depth at the top and the bottom.
        concrete.push(plainBox(lx, lz, lw + 0.5, ld + 0.5, h - 0.3, 0.45));
        if (hash(ls, 9) < 0.6) concrete.push(plainBox(lx, lz, lw + 0.3, ld + 0.3, 2.9, 0.3));
        // Bay windows stacked up the front on some.
        if (hash(ls, 8) < 0.4 && floors >= 3) {
          for (const side of [-1, 1]) {
            const bx = along ? lx : lx + side * (lw / 2 + 0.45), bz = along ? lz + side * (ld / 2 + 0.45) : lz;
            byLook[look].push(facadeBox(bx, bz, along ? Math.min(3, lw * 0.4) : 0.9, along ? 0.9 : Math.min(3, ld * 0.4), 2.8, h - 3.4, ls + 3));
          }
        } else if (hash(ls, 8) < 0.7) {
          // Balcony slabs with railings.
          for (let f = 1; f < floors; f++) {
            for (const side of [-1, 1]) {
              details.push(along ? plainBox(lx, lz + side * (ld / 2 + 0.4), lw * 0.85, 0.8, f * 2.8 - 0.1, 0.15) : plainBox(lx + side * (lw / 2 + 0.4), lz, 0.8, ld * 0.85, f * 2.8 - 0.1, 0.15));
              clutter.push(along ? plainBox(lx, lz + side * (ld / 2 + 0.78), lw * 0.85, 0.05, f * 2.8, 0.9) : plainBox(lx + side * (lw / 2 + 0.78), lz, 0.05, ld * 0.85, f * 2.8, 0.9));
            }
          }
        }
        // Roofs: water tower, pitched, a stepped-back floor, or clutter and signs.
        const rr = hash(ls, 3);
        if (rr < 0.22) {
          const tx = lx + (hash(ls, 4) - 0.5) * lw * 0.4, tz = lz + (hash(ls, 5) - 0.5) * ld * 0.4;
          for (const [ox, oz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) steel.push(plainBox(tx + ox, tz + oz, 0.15, 0.15, h, 2.2));
          details.push(new THREE.CylinderGeometry(1.2, 1.2, 2.2, 12).translate(tx, h + 3.3, tz), new THREE.ConeGeometry(1.35, 0.9, 12).translate(tx, h + 4.85, tz));
        } else if (rr < 0.42) {
          const roof = new THREE.CylinderGeometry(1, 1, 1, 3);
          roof.rotateZ(Math.PI / 2);
          roof.rotateX(Math.PI / 6);
          const ra = lw >= ld;
          if (!ra) roof.rotateY(Math.PI / 2);
          roof.scale(ra ? lw : ld * 0.62, 2.4, ra ? ld * 0.62 : lw);
          roof.translate(lx, h + 1, lz);
          roofs.push(roof);
        } else if (rr < 0.62) {
          byLook[look].push(facadeBox(lx, lz, lw * 0.7, ld * 0.7, h, 2.8, ls + 5));
          topper(lx, lz, lw * 0.7, ld * 0.7, h + 2.8, ls + 3);
        } else topper(lx, lz, lw * 0.8, ld * 0.8, h, ls + 3);
        if (hash(ls, 7) < 0.5) rimAt(lx, lz, lw, ld, h, Math.floor(hash(ls, 4) * RIMS.length));
        dressOldBlock(lx, lz, lw, ld, h, ls);
      }
      continue;
    }

    // Downtown: a podium over the footprint, then a tower in one of several shapes.
    const look = Math.floor(hash(seed, 5) * TOWER_LOOKS);
    const podium = 3 + hash(seed, 1) * 3;
    byLook[look].push(facadeBox(x, z, w, d, 0, podium, seed));
    rimAt(x, z, w, d, podium, look);
    // Dense, Blade Runner streets downtown too: the podium gets the same clutter as the old blocks.
    dressOldBlock(x, z, w, d, podium, seed);
    const shape = Math.floor(hash(seed, 9) * 12);
    const m = Math.min(w, d);
    const tl = Math.floor(hash(seed, 55) * TOWER_LOOKS);

    if (shape === 1 && m >= 14) {
      // Round tower in strip windows, sometimes tapering, with a concrete ring every few floors.
      const r = m * 0.36, th = 30 + hash(seed, 50) * 60;
      const top = hash(seed, 51) > 0.5 ? r * 0.75 : r;
      const rl = pickIn(RIBBON, seed, 56);
      byLook[rl].push(facadeCylinder(x, z, r, podium, th, seed, top));
      for (let y = 8.4; y < th - 2; y += 8.4) {
        const rr = r + (top - r) * (y / th) + 0.5;
        concrete.push(new THREE.CylinderGeometry(rr, rr, 0.5, 24).translate(x, podium + y, z));
      }
      roofs.push(new THREE.CircleGeometry(top, 20).rotateX(-Math.PI / 2).translate(x, podium + th, z));
      topper(x, z, top, top, podium + th, seed);
      continue;
    }
    if (shape === 2 && Math.max(w, d) >= 24) {
      // Twin glass office towers joined by a sky bridge.
      const along = w >= d;
      const tw = along ? w * 0.3 : w * 0.6, td = along ? d * 0.6 : d * 0.3;
      const th = 40 + hash(seed, 50) * 40;
      const ol = pickIn(OFFICE, seed, 56);
      for (const sd of [-1, 1]) {
        const tx = x + (along ? sd * w * 0.27 : 0), tz = z + (along ? 0 : sd * d * 0.27);
        byLook[ol].push(facadeBox(tx, tz, tw, td, podium, th, seed + sd));
        rimAt(tx, tz, tw, td, podium + th, tl);
        cornerStrips(tx, tz, tw, td, podium, th, tl);
        topper(tx, tz, tw, td, podium + th, seed + sd * 5);
      }
      const by = podium + th * 0.7;
      byLook[ol].push(facadeBox(x, z, along ? w * 0.3 : tw * 0.4, along ? td * 0.4 : d * 0.3, by, 3, seed + 9));
      holo.push(new THREE.BoxGeometry(along ? w * 0.3 : 0.15, 0.15, along ? 0.15 : d * 0.3).translate(x, by - 0.1, z));
      continue;
    }
    if (shape === 3) {
      // Stepped "wedding cake" in tall slit windows, a concrete cornice on every tier.
      let tw = w * 0.85, td = d * 0.85, y = podium;
      const tiers = 3 + Math.floor(hash(seed, 50) * 3);
      const sl = pickIn(SLIT, seed, 56);
      for (let i = 0; i < tiers; i++) {
        const th = 8 + hash(seed, 60 + i) * 10;
        byLook[sl].push(facadeBox(x, z, tw, td, y, th, seed + i * 3));
        concrete.push(plainBox(x, z, tw + 0.6, td + 0.6, y + th - 0.2, 0.6));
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
      const rl = hash(seed, 57) < 0.5 ? pickIn(RIBBON, seed, 56) : tl;
      for (let i = 0; i < n; i++) {
        const g = facadeBox(0, 0, tw, tw, 0, th, seed + i);
        g.rotateY(i * 0.12);
        g.translate(x, podium + i * th, z);
        byLook[rl].push(g);
        const slab = plainBox(0, 0, tw + 0.5, tw + 0.5, th - 0.25, 0.25);
        slab.rotateY(i * 0.12);
        slab.translate(x, podium + i * th, z);
        concrete.push(slab);
      }
      topper(x, z, tw, tw, podium + n * th, seed);
      continue;
    }
    if (shape === 5 && m >= 12) {
      // Hex or octagon tower, glass, steel mullions on every corner.
      const sides = hash(seed, 52) < 0.5 ? 6 : 8;
      const r = m * 0.4, th = 40 + hash(seed, 50) * 55, rot = hash(seed, 53) * Math.PI;
      const top = hash(seed, 54) < 0.4 ? r * 0.82 : r;
      const pl = hash(seed, 57) < 0.5 ? pickIn(OFFICE, seed, 56) : tl;
      byLook[pl].push(facadePrism(x, z, r, sides, podium, th, seed, rot, top));
      for (let i = 0; i < sides; i++) {
        const a = rot + (i / sides) * Math.PI * 2;
        steel.push(strut([x + Math.cos(a) * (r + 0.1), podium, z + Math.sin(a) * (r + 0.1)], [x + Math.cos(a) * (top + 0.1), podium + th, z + Math.sin(a) * (top + 0.1)], 0.3));
      }
      roofs.push(prismCap(x, z, top, sides, podium + th, rot));
      // A slimmer crown on top.
      byLook[pl].push(facadePrism(x, z, top * 0.6, sides, podium + th, 6 + hash(seed, 58) * 8, seed + 3, rot + Math.PI / sides));
      topper(x, z, top * 0.6, top * 0.6, podium + th + 6 + hash(seed, 58) * 8, seed + 1);
      continue;
    }
    if (shape === 6 && m >= 14) {
      // Top-heavy: a slim concrete core carrying a wide glass block, on diagonal struts.
      const core = m * 0.34, H = 45 + hash(seed, 50) * 40;
      const ch = H * 0.62;
      byLook[tl].push(facadeBox(x, z, core, core, podium, ch, seed));
      const along = w >= d;
      const uw = along ? w * 0.78 : m * 0.6, ud = along ? m * 0.6 : d * 0.78;
      const uh = H - ch;
      const ul = pickIn(RIBBON, seed, 56);
      byLook[ul].push(facadeBox(x, z, uw, ud, podium + ch, uh, seed + 4));
      concrete.push(plainBox(x, z, uw + 0.4, ud + 0.4, podium + ch - 0.6, 0.6));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        steel.push(strut([x + sx * core / 2, podium + ch * 0.55, z + sz * core / 2], [x + sx * (uw / 2 - 0.6), podium + ch - 0.6, z + sz * (ud / 2 - 0.6)], 0.5));
      }
      rimAt(x, z, uw, ud, podium + H, tl);
      topper(x, z, uw * 0.7, ud * 0.7, podium + H, seed);
      continue;
    }
    if (shape === 7) {
      // Kowloon stack: rooms piled on rooms, no two the same, cluttered all over.
      const n = 10 + Math.floor(hash(seed, 50) * 10);
      /** @type {number[][]} */
      const placed = [];
      for (let i = 0; i < n; i++) {
        const bw = w * (0.25 + hash(seed, 200 + i) * 0.35), bd = d * (0.25 + hash(seed, 300 + i) * 0.35);
        const bx = x + (hash(seed, 400 + i) - 0.5) * (w - bw) * 0.95, bz = z + (hash(seed, 500 + i) - 0.5) * (d - bd) * 0.95;
        // Sit on whatever is already under it.
        const under = placed.filter(([px, pz, pw, pd]) => Math.abs(px - bx) < (pw + bw) / 2 && Math.abs(pz - bz) < (pd + bd) / 2).reduce((y, q) => Math.max(y, q[4]), podium);
        const bh = 5.6 + Math.floor(hash(seed, 600 + i) * 4) * 2.8;
        byLook[MID0 + Math.floor(hash(seed, 700 + i) * MIDRISE.length)].push(facadeBox(bx, bz, bw, bd, under, bh, seed + i * 11));
        placed.push([bx, bz, bw, bd, under + bh]);
        if (hash(seed, 800 + i) < 0.5) rimAt(bx, bz, bw, bd, under + bh, i);
        if (hash(seed, 850 + i) < 0.35) details.push(plainBox(bx + bw * 0.2, bz, 1.4, 1.4, under + bh, 1.8));
        if (hash(seed, 900 + i) < 0.3 && under + bh > 12) {
          const c = Math.floor(hash(seed, 950 + i) * SIGN_COLORS.length);
          hanging[c].push(plainBox(bx + bw / 2 + 0.6, bz, 0.3, 2, under + 1, Math.min(8, bh - 1)));
        }
      }
      continue;
    }
    if (shape === 8 && m >= 12) {
      // Art deco: slit windows between concrete ribs, two setbacks, a stepped crown and a spire.
      let tw = m * 0.62, y = podium;
      const sl = pickIn(SLIT, seed, 56);
      for (const [hk, shrink] of [[0.55, 0.78], [0.3, 0.7], [0.15, 0.6]]) {
        const th = (40 + hash(seed, 50) * 40) * hk;
        byLook[sl].push(facadeBox(x, z, tw, tw, y, th, seed + y));
        const ribs = Math.max(3, Math.floor(tw / 2.2));
        for (let i = 0; i <= ribs; i++) {
          const t = -tw / 2 + (i / ribs) * tw;
          concrete.push(plainBox(x + t, z + tw / 2 + 0.15, 0.4, 0.3, y, th), plainBox(x + t, z - tw / 2 - 0.15, 0.4, 0.3, y, th));
          concrete.push(plainBox(x + tw / 2 + 0.15, z + t, 0.3, 0.4, y, th), plainBox(x - tw / 2 - 0.15, z + t, 0.3, 0.4, y, th));
        }
        concrete.push(plainBox(x, z, tw + 1, tw + 1, y + th, 0.8));
        y += th + 0.8;
        tw *= shrink;
      }
      const spire = 10 + hash(seed, 59) * 12;
      details.push(new THREE.ConeGeometry(tw * 0.35, spire, 4).rotateY(Math.PI / 4).translate(x, y + spire / 2, z));
      beacons.push(new THREE.Vector3(x, y + spire, z));
      cornerStrips(x, z, m * 0.62, m * 0.62, podium, 6, tl);
      continue;
    }
    if (shape === 9 && Math.max(w, d) >= 20) {
      // Slab with an exoskeleton: big steel X-braces across the broad faces.
      const along = w >= d;
      const sw = along ? w * 0.82 : m * 0.4, sd = along ? m * 0.4 : d * 0.82;
      const H = 40 + hash(seed, 50) * 35;
      const ol = pickIn(OFFICE, seed, 56);
      byLook[ol].push(facadeBox(x, z, sw, sd, podium, H, seed));
      const span = along ? sw : sd;
      const bays = Math.max(2, Math.round(span / 12));
      const bayH = H / Math.max(2, Math.round(H / 14));
      for (const side of [-1, 1]) {
        /** @param {number} t @param {number} y */
        const P = (t, y) => (along ? [x - sw / 2 + t, podium + y, z + side * (sd / 2 + 0.5)] : [x + side * (sw / 2 + 0.5), podium + y, z - sd / 2 + t]);
        for (let b = 0; b < bays; b++) {
          const t0 = (b / bays) * span, t1 = ((b + 1) / bays) * span;
          for (let y = 0; y < H - 0.1; y += bayH) {
            steel.push(strut(P(t0, y), P(t1, y + bayH), 0.45), strut(P(t1, y), P(t0, y + bayH), 0.45));
            steel.push(strut(P(t0, y + bayH), P(t1, y + bayH), 0.35));
          }
          steel.push(strut(P(t0, 0), P(t0, H), 0.5));
        }
        steel.push(strut(P(span, 0), P(span, H), 0.5));
      }
      rimAt(x, z, sw, sd, podium + H, tl);
      topper(x, z, sw * 0.6, sd * 0.8, podium + H, seed);
      continue;
    }
    if (shape === 10 && m >= 12) {
      // Wedge: a three-sided blade, the top cut to a point on one side.
      const r = m * 0.5, H = 35 + hash(seed, 50) * 50, rot = hash(seed, 53) * Math.PI * 2;
      const rl = pickIn(RIBBON, seed, 56);
      byLook[rl].push(facadePrism(x, z, r, 3, podium, H, seed, rot));
      byLook[rl].push(facadePrism(x, z, r, 3, podium + H, 12, seed + 2, rot, r * 0.25));
      roofs.push(prismCap(x, z, r * 0.25, 3, podium + H + 12, rot));
      for (let i = 0; i < 3; i++) {
        const a = rot + (i / 3) * Math.PI * 2;
        edges[tl % RIMS.length].push(strut([x + Math.cos(a) * (r + 0.1), podium, z + Math.sin(a) * (r + 0.1)], [x + Math.cos(a) * (r + 0.1), podium + H, z + Math.sin(a) * (r + 0.1)], 0.18));
      }
      beacons.push(new THREE.Vector3(x, podium + H + 12, z));
      continue;
    }
    if (shape === 11) {
      // Brutalist: deep concrete floor plates with the glass set well back, piers at the corners.
      const tw = w * 0.72, td = d * 0.72;
      const floors = 8 + Math.floor(hash(seed, 50) * 10);
      let y = podium;
      for (let f = 0; f < floors; f++) {
        concrete.push(plainBox(x, z, tw + 1.2, td + 1.2, y, 0.8));
        byLook[tl].push(facadeBox(x, z, tw - 0.6, td - 0.6, y + 0.8, 2.2, seed + f));
        y += 3;
      }
      concrete.push(plainBox(x, z, tw + 1.2, td + 1.2, y, 1.2));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) concrete.push(plainBox(x + sx * (tw / 2 + 0.2), z + sz * (td / 2 + 0.2), 1.4, 1.4, podium, y - podium + 1.2));
      topper(x, z, tw, td, y + 1.2, seed);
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
      const fam = hash(seed, 54 + i);
      const ti = fam < 0.25 ? pickIn(RIBBON, seed, 55 + i) : fam < 0.45 ? pickIn(OFFICE, seed, 55 + i) : Math.floor(hash(seed, 55 + i) * TOWER_LOOKS);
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
  if (concrete.length) scene.add(new THREE.Mesh(mergeGeometries(concrete.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x5e6270, metalness: 0.15, roughness: 0.75 })));
  if (steel.length) scene.add(new THREE.Mesh(mergeGeometries(steel.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x15161e, metalness: 0.9, roughness: 0.35 })));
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
