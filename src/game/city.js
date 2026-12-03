// @ts-check
import * as THREE from 'three';
import { S } from './space.js';
import { C } from './palette.js';

/** @typedef {import('../core/grid.js').Grid} Grid */

/** Deterministic pseudo-random in [0, 1) from two ints: the city looks the same every run. */
const hash = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Window grid drawn on a canvas, used as the facade's emissive map. */
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 128; y += 8) {
    for (let x = 4; x < 64; x += 10) {
      const r = hash(x, y);
      if (r < 0.55) continue;
      g.fillStyle = r > 0.93 ? '#ffb547' : r > 0.8 ? '#7a5cff' : '#3a4a9a';
      g.fillRect(x, y, 6, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ground: asphalt with lane dashes, drawn once from the grid. */
function groundTexture(/** @type {Grid} */ grid) {
  const px = 16;
  const c = document.createElement('canvas');
  c.width = grid.cols * px;
  c.height = grid.rows * px;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#0a0b14';
  g.fillRect(0, 0, c.width, c.height);
  const solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= grid.cols || y >= grid.rows || grid.solid[y * grid.cols + x] === 1;
  g.fillStyle = '#2a2f55';
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (solid(x, y)) continue;
      // Dashes on the line between the two lanes of each 2-wide road.
      if (y % 6 === 1 && !solid(x, y - 1) && x % 2 === 0) g.fillRect(x * px + 2, y * px - 1, px - 4, 2);
      if (x % 7 === 1 && !solid(x - 1, y) && y % 2 === 0) g.fillRect(x * px - 1, y * px + 2, 2, px - 4);
    }
  }
  // Sidewalk glow where road meets building.
  g.fillStyle = 'rgba(122, 92, 255, 0.35)';
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x, y + 1)) g.fillRect(x * px, (y + 1) * px - 1, px, 2);
      if (!solid(x, y - 1)) g.fillRect(x * px, y * px - 1, px, 2);
      if (!solid(x + 1, y)) g.fillRect((x + 1) * px - 1, y * px, 2, px);
      if (!solid(x - 1, y)) g.fillRect(x * px - 1, y * px, 2, px);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Builds the static city. Buildings are instanced per height class so the
 * window texture can repeat by floors instead of stretching.
 * @param {THREE.Scene} scene
 * @param {Grid} grid
 */
export function buildCity(scene, grid) {
  const tile = grid.tile * S;
  const w = grid.cols * tile;
  const d = grid.rows * tile;

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: groundTexture(grid), roughness: 0.35, metalness: 0.6 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(w / 2, 0, d / 2);
  scene.add(ground);

  const heights = [6, 12, 20, 32];
  const windows = windowTexture();
  /** @type {{ x: number, z: number }[][]} */
  const byClass = heights.map(() => []);
  /** @type {number[]} */
  const edgePts = [];
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (!grid.solid[y * grid.cols + x]) continue;
      const border = x === 0 || y === 0 || x === grid.cols - 1 || y === grid.rows - 1;
      // Taller towers toward the middle of each block, low walls on the map border.
      const r = hash(x, y);
      const k = border ? 0 : r > 0.85 ? 3 : r > 0.5 ? 2 : r > 0.2 ? 1 : 0;
      byClass[k].push({ x: (x + 0.5) * tile, z: (y + 0.5) * tile });
      const h = heights[k];
      const x0 = x * tile, x1 = x0 + tile, z0 = y * tile, z1 = z0 + tile;
      edgePts.push(x0, h, z0, x1, h, z0, x1, h, z0, x1, h, z1, x1, h, z1, x0, h, z1, x0, h, z1, x0, h, z0);
    }
  }

  heights.forEach((h, k) => {
    const list = byClass[k];
    if (!list.length) return;
    const tex = windows.clone();
    tex.repeat.set(1, h / 8);
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({
      color: C.building, roughness: 0.8, metalness: 0.2,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.4,
    });
    const geo = new THREE.BoxGeometry(tile, h, tile);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    const m = new THREE.Matrix4();
    list.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, h / 2, p.z)));
    scene.add(mesh);
  });

  // Neon rim along every rooftop.
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  scene.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: C.violet, transparent: true, opacity: 0.5 })));

  addSigns(scene, grid, tile);
  return { width: w, depth: d };
}

/** Glowing signs on building faces that look onto a street. */
function addSigns(/** @type {THREE.Scene} */ scene, /** @type {Grid} */ grid, /** @type {number} */ tile) {
  const colors = [C.ghost, C.axiom, C.amber, C.violet];
  const solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= grid.cols || y >= grid.rows || grid.solid[y * grid.cols + x] === 1;
  for (let y = 1; y < grid.rows - 1; y++) {
    for (let x = 1; x < grid.cols - 1; x++) {
      if (!solid(x, y) || hash(x * 7, y * 13) > 0.12) continue;
      const faces = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]].filter(([dx, dy]) => !solid(x + dx, y + dy));
      if (!faces.length) continue;
      const [dx, dy, rot] = faces[0];
      const color = colors[Math.floor(hash(x, y * 3) * colors.length)];
      const tall = hash(y, x) > 0.5;
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(tall ? 1 : 2.6, tall ? 3.5 : 1),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
      );
      sign.position.set((x + 0.5 + dx * 0.52) * tile, 4 + hash(x, y + 1) * 4, (y + 0.5 + dy * 0.52) * tile);
      sign.rotation.y = rot;
      scene.add(sign);
    }
  }
}

/** Rain: short streaks that fall around the camera and wrap around. */
export function createRain(/** @type {THREE.Scene} */ scene, count = 1400) {
  const pos = new Float32Array(count * 6);
  const area = 60;
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * area, y = Math.random() * 30, z = (Math.random() - 0.5) * area;
    pos.set([x, y, z, x + 0.1, y + 0.9, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x8aa0ff, transparent: true, opacity: 0.25 }));
  rain.frustumCulled = false;
  scene.add(rain);
  return {
    /** @param {THREE.Vector3} center @param {number} dt */
    update(center, dt) {
      const p = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('position'));
      const a = /** @type {Float32Array} */ (p.array);
      for (let i = 0; i < count; i++) {
        const o = i * 6;
        let y = a[o + 1] - 38 * dt;
        if (y < 0) y += 30;
        a[o + 1] = y;
        a[o + 4] = y + 0.9;
      }
      p.needsUpdate = true;
      rain.position.set(center.x, 0, center.z);
    },
  };
}
