// @ts-check
import * as THREE from 'three';
import { GROUND } from '../core/zone.js';
import { hash } from './textures.js';

/** @typedef {import('../core/zone.js').ZoneDef} ZoneDef */

const PX = 32; // canvas pixels per tile

/**
 * Paints the whole floor of the city into one canvas: wet asphalt with lane
 * markings, sidewalks with a neon kerb, grass, yards and plaza tiles.
 * One big texture is one draw call for the whole ground.
 * @param {ZoneDef} def
 */
export function groundTextures(def) {
  const { cols, rows } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= cols || y >= rows ? GROUND.building : def.ground[y * cols + x]);
  const road = (/** @type {number} */ x, /** @type {number} */ y) => at(x, y) === GROUND.road;
  const W = cols * PX;
  const H = rows * PX;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.fillStyle = '#0b0c16';
  g.fillRect(0, 0, W, H);
  // Asphalt grain, cheap: a small noise tile stamped everywhere.
  const grain = document.createElement('canvas');
  grain.width = grain.height = 128;
  const gg = /** @type {CanvasRenderingContext2D} */ (grain.getContext('2d'));
  for (let i = 0; i < 900; i++) {
    gg.fillStyle = `rgba(${90 + hash(i, 1) * 60},${90 + hash(i, 2) * 60},140,${hash(i, 3) * 0.1})`;
    gg.fillRect(hash(i, 4) * 128, hash(i, 5) * 128, 2, 2);
  }
  g.fillStyle = /** @type {CanvasPattern} */ (g.createPattern(grain, 'repeat'));
  g.fillRect(0, 0, W, H);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = at(x, y);
      const px = x * PX, py = y * PX;
      const n = hash(x, y);
      if (k === GROUND.sidewalk || k === GROUND.plaza) {
        // Paving slabs, a little lighter than the road, with joints.
        g.fillStyle = k === GROUND.plaza ? (((x + y) & 1) === 0 ? '#1c1836' : '#17142c') : '#16182c';
        g.fillRect(px, py, PX, PX);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(px, py, PX, 1);
        g.fillRect(px, py, 1, PX);
        if (k === GROUND.sidewalk) g.fillRect(px + PX / 2, py, 1, PX);
        if (k === GROUND.plaza && n > 0.85) {
          g.strokeStyle = 'rgba(62, 240, 255, 0.25)';
          g.strokeRect(px + 6, py + 6, PX - 12, PX - 12);
        }
      } else if (k === GROUND.grass || k === GROUND.yard) {
        g.fillStyle = k === GROUND.grass ? '#0a1f1c' : '#0f1d18';
        g.fillRect(px, py, PX, PX);
        // Glowing moss: the park is alive at night.
        for (let i = 0; i < 6; i++) {
          g.fillStyle = hash(x * 7 + i, y) > 0.8 ? 'rgba(62, 240, 255, 0.35)' : 'rgba(40, 120, 90, 0.4)';
          g.fillRect(px + hash(i, x * 3 + y) * PX, py + hash(y * 5 + i, x) * PX, 2, 2);
        }
      } else if (k === GROUND.water) {
        g.fillStyle = '#040810';
        g.fillRect(px, py, PX, PX);
      } else if (k !== GROUND.road) {
        // Under a building: never seen, keep it dark.
        g.fillStyle = '#0a0a12';
        g.fillRect(px, py, PX, PX);
      }
    }
  }

  // Neon kerb wherever pavement meets the road.
  g.fillStyle = 'rgba(122, 92, 255, 0.9)';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = at(x, y);
      if (k === GROUND.road || k === GROUND.water) continue;
      const px = x * PX, py = y * PX;
      if (road(x, y + 1)) g.fillRect(px, py + PX - 2, PX, 2);
      if (road(x, y - 1)) g.fillRect(px, py, PX, 2);
      if (road(x + 1, y)) g.fillRect(px + PX - 2, py, 2, PX);
      if (road(x - 1, y)) g.fillRect(px, py, 2, PX);
    }
  }

  // Lane markings. For each road tile, measure the road's width across it:
  // a centre line in amber, white dashes between lanes, zebras at the ends.
  const runY = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => { let n = 0; while (road(x, y + d * (n + 1))) n++; return n; };
  const runX = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => { let n = 0; while (road(x + d * (n + 1), y)) n++; return n; };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!road(x, y)) continue;
      const up = runY(x, y, -1), down = runY(x, y, 1), left = runX(x, y, -1), right = runX(x, y, 1);
      const wy = up + down + 1, wx = left + right + 1;
      const px = x * PX, py = y * PX;
      if (wy <= 8 && wx > wy * 2) {
        // Horizontal road: lines run along x, at tile edges inside it.
        const edge = py; // line on this tile's top edge, between lane `up - 1` and `up`
        if (up > 0 && up === Math.floor(wy / 2) && wy >= 4) {
          g.fillStyle = 'rgba(255, 181, 71, 0.7)';
          g.fillRect(px, edge - 2, PX, 1.5);
          g.fillRect(px, edge + 1, PX, 1.5);
        } else if (up > 0 && up % 1 === 0 && wy >= 3 && x % 2 === 0) {
          g.fillStyle = 'rgba(210, 220, 255, 0.55)';
          g.fillRect(px + 6, edge - 1, PX - 12, 2);
        }
      } else if (wx <= 8 && wy > wx * 2) {
        const edge = px;
        if (left > 0 && left === Math.floor(wx / 2) && wx >= 4) {
          g.fillStyle = 'rgba(255, 181, 71, 0.7)';
          g.fillRect(edge - 2, py, 1.5, PX);
          g.fillRect(edge + 1, py, 1.5, PX);
        } else if (left > 0 && wx >= 3 && y % 2 === 0) {
          g.fillStyle = 'rgba(210, 220, 255, 0.55)';
          g.fillRect(edge - 1, py + 6, 2, PX - 12);
        }
      } else if (wx <= 8 || wy <= 8) {
        continue;
      }
    }
  }
  // Zebra crossings: one tile into a road from where it opens onto a junction.
  g.fillStyle = 'rgba(220, 220, 255, 0.16)';
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (!road(x, y)) continue;
      const sideH = !road(x, y - 1) || !road(x, y + 1);
      const sideV = !road(x - 1, y) || !road(x + 1, y);
      if (sideH && !sideV && road(x + 1, y) && road(x, y - 1) === false && road(x + 1, y - 1)) {
        for (let k = 0; k < 4; k++) g.fillRect(x * PX + 2, y * PX + 3 + k * 8, PX - 4, 4);
      }
    }
  }

  // Painted AXIOM logos on a few avenue tiles.
  g.font = 'bold 18px sans-serif';
  g.fillStyle = 'rgba(255, 46, 136, 0.22)';
  for (let i = 0; i < 120; i++) {
    const x = Math.floor(hash(i, 7) * cols);
    const y = Math.floor(hash(7, i) * rows);
    if (road(x, y) && road(x + 1, y)) g.fillText('AXIOM', x * PX + 2, y * PX + 22);
  }

  // Roughness: puddles are smooth (dark), dry asphalt is rough (light), grass is matte.
  const rough = document.createElement('canvas');
  rough.width = W / 8;
  rough.height = H / 8;
  const r = /** @type {CanvasRenderingContext2D} */ (rough.getContext('2d'));
  r.fillStyle = '#b0b0b0';
  r.fillRect(0, 0, rough.width, rough.height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = at(x, y);
      if (k === GROUND.grass || k === GROUND.yard) {
        r.fillStyle = '#ffffff';
        r.fillRect(x * 4, y * 4, 4, 4);
      }
    }
  }
  for (let i = 0; i < 900; i++) {
    const cx = hash(i, 1) * rough.width;
    const cy = hash(1, i) * rough.height;
    if (!road(Math.floor(cx / 4), Math.floor(cy / 4))) continue;
    const rad = 2 + hash(i, i) * 8;
    const grad = r.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, '#101010');
    grad.addColorStop(1, 'rgba(16,16,16,0)');
    r.fillStyle = grad;
    r.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const roughnessMap = new THREE.CanvasTexture(rough);
  return { map, roughnessMap };
}

/**
 * Water: one merged mesh over every water tile, a mirror-like surface that
 * reflects the neon environment, with a slow ripple scrolling over it.
 * @param {THREE.Scene} scene
 * @param {ZoneDef} def
 * @param {number} tile world size of a tile
 */
export function createWater(scene, def, tile) {
  const { cols, rows } = def.grid;
  /** @type {number[]} */
  const pos = [];
  /** @type {number[]} */
  const uv = [];
  // One quad per horizontal run of water tiles keeps the vertex count low.
  for (let y = 0; y < rows; y++) {
    let x = 0;
    while (x < cols) {
      if (def.ground[y * cols + x] !== GROUND.water) { x++; continue; }
      const x0 = x;
      while (x < cols && def.ground[y * cols + x] === GROUND.water) x++;
      const a = x0 * tile, b = x * tile, c = y * tile, d = (y + 1) * tile;
      pos.push(a, 0, c, a, 0, d, b, 0, c, b, 0, c, a, 0, d, b, 0, d);
      uv.push(a / 8, c / 8, a / 8, d / 8, b / 8, c / 8, b / 8, c / 8, a / 8, d / 8, b / 8, d / 8);
    }
  }
  if (!pos.length) return { update() {} };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();

  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(62, 240, 255, 0.5)';
  for (let i = 0; i < 24; i++) {
    g.lineWidth = 1 + hash(i, 2);
    g.beginPath();
    const x = hash(i, 3) * 128, y = hash(3, i) * 128, w = 10 + hash(i, 4) * 30;
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y - 3, x + w, y);
    g.stroke();
  }
  const ripple = new THREE.CanvasTexture(c);
  ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0x0a2440, metalness: 1, roughness: 0.06, envMapIntensity: 2.6,
    emissive: 0x7fdfff, emissiveMap: ripple, emissiveIntensity: 0.8,
  }));
  mesh.position.y = 0.03;
  scene.add(mesh);
  return {
    /** @param {number} now */
    update(now) {
      ripple.offset.set(now * 0.02, Math.sin(now * 0.3) * 0.05);
    },
  };
}
