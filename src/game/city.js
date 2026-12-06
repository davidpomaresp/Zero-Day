// @ts-check
import * as THREE from 'three';
import { S } from './space.js';
import { C } from './palette.js';
import { radialGlow } from './textures.js';

/** @typedef {import('../core/grid.js').Grid} Grid */
/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Rect  tile coords, inclusive */

/** Deterministic pseudo-random in [0, 1) from two ints: the city looks the same every run. */
export const hash = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Facade texture: window rows with lit, dim and dark windows, plus a few lit floors.
 * One texture per style; towers pick a style and a random offset so they don't repeat.
 * @param {number} seed
 * @param {string[]} palette
 */
function facadeTexture(seed, palette) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 8) {
    const litFloor = hash(seed, y) > 0.93;
    for (let x = 2; x < 128; x += 8) {
      const r = hash(x + seed * 31, y);
      if (!litFloor && r < 0.5) continue;
      g.globalAlpha = litFloor ? 0.9 : 0.35 + r * 0.6;
      g.fillStyle = palette[Math.floor(hash(y, x + seed) * palette.length)];
      g.fillRect(x, y + 2, 5, 4);
    }
  }
  // Vertical light strip on some styles: reads as a lit edge / elevator shaft.
  if (seed % 2 === 0) {
    g.globalAlpha = 0.8;
    g.fillStyle = palette[0];
    g.fillRect(124, 0, 4, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Advertising panels: invented brands, scrolled by updating the texture offset. */
function adTexture(/** @type {string} */ text, /** @type {string} */ color, /** @type {boolean} */ vertical) {
  const c = document.createElement('canvas');
  c.width = vertical ? 64 : 256;
  c.height = vertical ? 256 : 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#05030a';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.fillStyle = color;
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (vertical) {
    [...text.replace(/\s/g, '')].slice(0, 6).forEach((ch, i) => g.fillText(ch, 32, 30 + i * 40));
  } else {
    g.fillText(text, 128, 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Wet asphalt: dark base, lane dashes, crossings and puddle-ish roughness. */
function groundTextures(/** @type {Grid} */ grid) {
  const px = 32;
  const W = grid.cols * px;
  const H = grid.rows * px;
  const solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= grid.cols || y >= grid.rows || grid.solid[y * grid.cols + x] === 1;

  const color = document.createElement('canvas');
  color.width = W;
  color.height = H;
  const g = /** @type {CanvasRenderingContext2D} */ (color.getContext('2d'));
  g.fillStyle = '#0b0c16';
  g.fillRect(0, 0, W, H);
  // Asphalt grain.
  for (let i = 0; i < W * H * 0.02; i++) {
    g.fillStyle = `rgba(${90 + Math.random() * 60},${90 + Math.random() * 60},140,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      if (solid(x, y)) {
        // Sidewalk: slightly lighter slab with a neon kerb toward the street.
        g.fillStyle = '#14152a';
        g.fillRect(x * px, y * px, px, px);
        g.fillStyle = 'rgba(122, 92, 255, 0.9)';
        if (!solid(x, y + 1)) g.fillRect(x * px, (y + 1) * px - 2, px, 2);
        if (!solid(x, y - 1)) g.fillRect(x * px, y * px, px, 2);
        if (!solid(x + 1, y)) g.fillRect((x + 1) * px - 2, y * px, 2, px);
        if (!solid(x - 1, y)) g.fillRect(x * px, y * px, 2, px);
        continue;
      }
      // Lane dashes down the middle tile of each 3-wide road.
      g.fillStyle = 'rgba(200, 210, 255, 0.35)';
      const horiz = solid(x, y - 2) && !solid(x, y - 1) && !solid(x, y + 1) && solid(x, y + 2);
      const vert = solid(x - 2, y) && !solid(x - 1, y) && !solid(x + 1, y) && solid(x + 2, y);
      if (horiz && x % 2 === 0) g.fillRect(x * px + 4, y * px + px / 2 - 1, px - 8, 2);
      if (vert && y % 2 === 0) g.fillRect(x * px + px / 2 - 1, y * px + 4, 2, px - 8);
      // Zebra crossings where a road meets an intersection.
      const zebraH = !solid(x, y - 1) && !solid(x, y + 1) && solid(x - 1, y - 2) === false && (solid(x - 1, y) || solid(x + 1, y));
      if (zebraH && hash(x, y) > 0.7) {
        g.fillStyle = 'rgba(220, 220, 255, 0.18)';
        for (let k = 0; k < 4; k++) g.fillRect(x * px + 3 + k * 8, y * px + 4, 4, px - 8);
      }
    }
  }
  // Arrows and AXIOM markings painted on a few street tiles.
  g.font = 'bold 18px sans-serif';
  g.fillStyle = 'rgba(255, 46, 136, 0.25)';
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(hash(i, 7) * grid.cols);
    const y = Math.floor(hash(7, i) * grid.rows);
    if (!solid(x, y)) g.fillText('AXIOM', x * px - 10, y * px + 20);
  }

  // Roughness: puddles are smooth (dark), dry asphalt is rough (light).
  const rough = document.createElement('canvas');
  rough.width = W / 4;
  rough.height = H / 4;
  const r = /** @type {CanvasRenderingContext2D} */ (rough.getContext('2d'));
  r.fillStyle = '#b0b0b0';
  r.fillRect(0, 0, rough.width, rough.height);
  for (let i = 0; i < 260; i++) {
    const cx = hash(i, 1) * rough.width;
    const cy = hash(1, i) * rough.height;
    const rad = 4 + hash(i, i) * 18;
    const grad = r.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, '#101010');
    grad.addColorStop(1, 'rgba(16,16,16,0)');
    r.fillStyle = grad;
    r.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const roughnessMap = new THREE.CanvasTexture(rough);
  return { map, roughnessMap };
}

/** Splits the solid tiles into 4-connected blocks, each with its bounding box and whether it is a full rectangle. */
function findBlocks(/** @type {Grid} */ grid) {
  const seen = new Uint8Array(grid.cols * grid.rows);
  /** @type {(Rect & { full: boolean, cells: number[] })[]} */
  const blocks = [];
  for (let i = 0; i < seen.length; i++) {
    if (!grid.solid[i] || seen[i]) continue;
    const cells = [];
    const stack = [i];
    seen[i] = 1;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    while (stack.length) {
      const k = /** @type {number} */ (stack.pop());
      cells.push(k);
      const x = k % grid.cols;
      const y = (k - x) / grid.cols;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows) continue;
        const j = ny * grid.cols + nx;
        if (grid.solid[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    blocks.push({ x0, y0, x1, y1, full: cells.length === (x1 - x0 + 1) * (y1 - y0 + 1), cells });
  }
  return blocks;
}

const STYLES = [
  ['#7a5cff', '#3a4a9a', '#ffb547'],
  ['#3ef0ff', '#1d4a6a', '#9fe8ff'],
  ['#ff2e88', '#5a2a6a', '#ffb547'],
  ['#ffb547', '#6a4a2a', '#7a5cff'],
];
const RIMS = [C.violet, C.ghost, C.axiom, C.amber];
const ADS = ['AXIOM', 'OBEY', 'DELTA·NET', 'SYNTH', 'HYPER 9', 'NOODLE', 'VOLT', 'ZERO'];

/**
 * Builds the static city and returns an update function for what moves in it
 * (blinking beacons, scrolling ads, air traffic).
 * @param {THREE.Scene} scene
 * @param {Grid} grid
 */
export function buildCity(scene, grid) {
  const tile = grid.tile * S;
  const W = grid.cols * tile;
  const D = grid.rows * tile;

  const { map, roughnessMap } = groundTextures(grid);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0.7, envMapIntensity: 1.4 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(W / 2, 0, D / 2);
  scene.add(ground);

  const facades = STYLES.map((p, i) => facadeTexture(i * 17 + 3, p));
  const box = new THREE.BoxGeometry(1, 1, 1);
  /** @type {number[]} */
  const rimPts = [];
  /** @type {{ mesh: THREE.Mesh, speed: number }[]} */
  const ads = [];
  /** @type {THREE.Vector3[]} */
  const beacons = [];

  /** One tower: a box with a facade, a neon rim on top and maybe an antenna. */
  const tower = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ base, /** @type {number} */ h, /** @type {number} */ seed) => {
    const style = Math.floor(hash(seed, 5) * STYLES.length);
    const tex = facades[style].clone();
    tex.repeat.set(Math.max(1, Math.round(w / 3)), h / 8);
    tex.offset.set(hash(seed, 9), hash(9, seed));
    tex.needsUpdate = true;
    const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({
      color: 0x0c0e1c, roughness: 0.4, metalness: 0.8,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.6,
    }));
    m.scale.set(w, h, d);
    m.position.set(x, base + h / 2, z);
    scene.add(m);
    const y = base + h;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    rimPts.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
    if (hash(seed, 3) > 0.55) {
      const ah = 3 + hash(seed, 4) * 6;
      const ant = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x222438, metalness: 0.9, roughness: 0.4 }));
      ant.scale.set(0.15, ah, 0.15);
      ant.position.set(x, y + ah / 2, z);
      scene.add(ant);
      beacons.push(new THREE.Vector3(x, y + ah, z));
    }
    return { style, top: y };
  };

  for (const b of findBlocks(grid)) {
    const x0 = b.x0 * tile, z0 = b.y0 * tile;
    const bw = (b.x1 - b.x0 + 1) * tile, bd = (b.y1 - b.y0 + 1) * tile;
    const border = b.x0 === 0 || b.y0 === 0 || b.x1 === grid.cols - 1 || b.y1 === grid.rows - 1;
    if (border) {
      // Map edge: a continuous wall of low buildings, split into chunks.
      for (const k of b.cells) {
        const cx = k % grid.cols, cy = (k - cx) / grid.cols;
        tower((cx + 0.5) * tile, (cy + 0.5) * tile, tile, tile, 0, 8 + hash(cx, cy) * 10, cx * 1000 + cy);
      }
      continue;
    }
    if (!b.full) {
      for (const k of b.cells) {
        const cx = k % grid.cols, cy = (k - cx) / grid.cols;
        tower((cx + 0.5) * tile, (cy + 0.5) * tile, tile, tile, 0, 10 + hash(cx, cy) * 14, cx * 1000 + cy);
      }
      continue;
    }
    // Full block: a podium over the whole footprint, then 1-3 setback towers on top.
    const seed = b.x0 * 977 + b.y0;
    const podium = 3 + hash(seed, 1) * 3;
    tower(x0 + bw / 2, z0 + bd / 2, bw, bd, 0, podium, seed);
    const n = 1 + Math.floor(hash(seed, 2) * 3);
    for (let i = 0; i < n; i++) {
      const tw = bw * (0.35 + hash(seed, 10 + i) * 0.35);
      const td = bd * (0.35 + hash(seed, 20 + i) * 0.35);
      const tx = x0 + tw / 2 + 1 + hash(seed, 30 + i) * (bw - tw - 2);
      const tz = z0 + td / 2 + 1 + hash(seed, 40 + i) * (bd - td - 2);
      const th = 12 + Math.pow(hash(seed, 50 + i), 2) * 55;
      const t = tower(tx, tz, tw, td, podium, th, seed + i * 7);
      // Some towers get a second, narrower setback.
      if (hash(seed, 60 + i) > 0.6) tower(tx, tz, tw * 0.6, td * 0.6, t.top, 6 + hash(seed, 70 + i) * 14, seed + i * 13);
    }
    // Ad panels on the podium faces that look onto the street.
    for (let side = 0; side < 4; side++) {
      if (hash(seed, 80 + side) > 0.45) continue;
      const vertical = hash(seed, 90 + side) > 0.5;
      const color = ['#3ef0ff', '#ff2e88', '#ffb547', '#7a5cff'][Math.floor(hash(seed, 100 + side) * 4)];
      const tex = adTexture(ADS[Math.floor(hash(seed, 110 + side) * ADS.length)], color, vertical);
      const pw = vertical ? 2 : 7, ph = vertical ? 7 : 2;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      const along = 0.25 + hash(seed, 120 + side) * 0.5;
      const yPos = podium + ph / 2 + 1 + hash(seed, 130 + side) * 6;
      if (side === 0) { mesh.position.set(x0 + bw * along, yPos, z0 - 0.05); mesh.rotation.y = Math.PI; }
      if (side === 1) { mesh.position.set(x0 + bw * along, yPos, z0 + bd + 0.05); }
      if (side === 2) { mesh.position.set(x0 - 0.05, yPos, z0 + bd * along); mesh.rotation.y = -Math.PI / 2; }
      if (side === 3) { mesh.position.set(x0 + bw + 0.05, yPos, z0 + bd * along); mesh.rotation.y = Math.PI / 2; }
      scene.add(mesh);
      ads.push({ mesh, speed: 0.6 + hash(seed, side) });
    }
  }

  const rims = new THREE.BufferGeometry();
  rims.setAttribute('position', new THREE.Float32BufferAttribute(rimPts, 3));
  scene.add(new THREE.LineSegments(rims, new THREE.LineBasicMaterial({ color: C.violet, transparent: true, opacity: 0.7 })));

  // Red aviation beacons on the antennas.
  const beaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2040, toneMapped: false }), Math.max(1, beacons.length));
  const tmp = new THREE.Matrix4();
  beacons.forEach((p, i) => beaconMesh.setMatrixAt(i, tmp.makeTranslation(p.x, p.y, p.z)));
  beaconMesh.count = beacons.length;
  scene.add(beaconMesh);

  addStreetLights(scene, grid, tile);
  addSkyline(scene, W, D);
  const traffic = addAirTraffic(scene, W, D);

  return {
    width: W,
    depth: D,
    /** @param {number} dt @param {number} now */
    update(dt, now) {
      beaconMesh.visible = Math.sin(now * 3) > -0.2;
      for (const a of ads) {
        // Ads flicker now and then, like cheap neon.
        const m = /** @type {THREE.MeshBasicMaterial} */ (a.mesh.material);
        m.color.setScalar(Math.sin(now * 23 * a.speed) > 0.97 ? 0.3 : 1);
      }
      traffic(dt);
    },
  };
}

/** Lamp posts along the kerbs, with a pool of light on the road under each. */
function addStreetLights(/** @type {THREE.Scene} */ scene, /** @type {Grid} */ grid, /** @type {number} */ tile) {
  const solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= grid.cols || y >= grid.rows || grid.solid[y * grid.cols + x] === 1;
  /** @type {{ x: number, z: number, dx: number, dz: number, color: number }[]} */
  const lamps = [];
  for (let y = 1; y < grid.rows - 1; y++) {
    for (let x = 1; x < grid.cols - 1; x++) {
      if (!solid(x, y) || (x + y) % 3 !== 0) continue;
      const color = hash(x, y) > 0.7 ? C.axiom : hash(x, y) > 0.35 ? C.ghost : C.amber;
      // One lamp per kerb tile at most, on whichever side faces a street.
      for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (solid(x + dx, y + dz)) continue;
        lamps.push({ x: (x + 0.5 + dx * 0.62) * tile, z: (y + 0.5 + dz * 0.62) * tile, dx, dz, color });
        break;
      }
    }
  }
  const n = lamps.length;
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 5, 0.15), new THREE.MeshStandardMaterial({ color: 0x1a1c2c, metalness: 0.9, roughness: 0.3 }), n);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.15, 0.4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 }),
    n,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const col = new THREE.Color();
  lamps.forEach((l, i) => {
    const rot = q.setFromEuler(new THREE.Euler(0, Math.atan2(-l.dz, l.dx), 0));
    poles.setMatrixAt(i, m.compose(new THREE.Vector3(l.x, 2.5, l.z), rot, new THREE.Vector3(1, 1, 1)));
    heads.setMatrixAt(i, m.compose(new THREE.Vector3(l.x + l.dx * 0.6, 5, l.z + l.dz * 0.6), rot, new THREE.Vector3(1, 1, 1)));
    pools.setMatrixAt(i, m.compose(new THREE.Vector3(l.x + l.dx * 2.5, 0.04, l.z + l.dz * 2.5), flat, new THREE.Vector3(1, 1, 1)));
    col.set(l.color);
    heads.setColorAt(i, col);
    pools.setColorAt(i, col);
  });
  scene.add(poles, heads, pools);
}

/** A ring of far-away towers outside the playable map, softened by fog. */
function addSkyline(/** @type {THREE.Scene} */ scene, /** @type {number} */ W, /** @type {number} */ D) {
  const n = 220;
  const tex = facadeTexture(99, ['#7a5cff', '#ff2e88', '#3ef0ff']);
  tex.repeat.set(3, 12);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    // No fog here: at this distance fog would erase them. Dim color fakes the haze instead.
    new THREE.MeshBasicMaterial({ color: 0x5a4a8a, map: tex, fog: false }),
    n,
  );
  const m = new THREE.Matrix4();
  const cx = W / 2, cz = D / 2;
  const R = Math.max(W, D) * 0.75;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(i, 1) * 0.05;
    const r = R + hash(i, 2) * 120;
    const w = 10 + hash(i, 3) * 20;
    const h = 30 + Math.pow(hash(i, 4), 2) * 140;
    m.compose(new THREE.Vector3(cx + Math.cos(a) * r, h / 2, cz + Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(w, h, w));
    mesh.setMatrixAt(i, m);
  }
  scene.add(mesh);

  // Sky dome: deep violet at the horizon fading to black, with a faint city glow.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vPos;
        void main(){
          float h = clamp(vPos.y, 0.0, 1.0);
          vec3 horizon = vec3(0.32, 0.08, 0.38);
          vec3 mid = vec3(0.07, 0.03, 0.16);
          vec3 top = vec3(0.01, 0.0, 0.03);
          vec3 c = mix(horizon, mid, smoothstep(0.0, 0.15, h));
          c = mix(c, top, smoothstep(0.15, 0.6, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.position.set(cx, 0, cz);
  scene.add(sky);
}

/** Flying cars in lanes high above the streets: small lights that never stop. */
function addAirTraffic(/** @type {THREE.Scene} */ scene, /** @type {number} */ W, /** @type {number} */ D) {
  const n = 80;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.4, 0.7), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
  const cars = Array.from({ length: n }, (_, i) => {
    const alongX = i % 2 === 0;
    return {
      alongX,
      lane: hash(i, 1) * (alongX ? D : W),
      h: 28 + Math.floor(hash(i, 2) * 4) * 7,
      pos: hash(i, 3) * (alongX ? W : D),
      speed: (14 + hash(i, 4) * 18) * (hash(i, 5) > 0.5 ? 1 : -1),
    };
  });
  const col = new THREE.Color();
  cars.forEach((c, i) => mesh.setColorAt(i, col.set(c.speed > 0 ? 0xffffff : 0xff2e60)));
  scene.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qx = new THREE.Quaternion();
  const qz = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  return (/** @type {number} */ dt) => {
    cars.forEach((c, i) => {
      const len = c.alongX ? W : D;
      c.pos = (((c.pos + c.speed * dt) % len) + len) % len;
      if (c.alongX) p.set(c.pos, c.h, c.lane);
      else p.set(c.lane, c.h, c.pos);
      mesh.setMatrixAt(i, m.compose(p, c.alongX ? q.copy(qx) : q.copy(qz), one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
}

/** Rain: short streaks that fall around the camera and wrap around. */
export function createRain(/** @type {THREE.Scene} */ scene, count = 2200) {
  const pos = new Float32Array(count * 6);
  const area = 70;
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * area, y = Math.random() * 30, z = (Math.random() - 0.5) * area;
    pos.set([x, y, z, x + 0.08, y + 1.1, z], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.3 }));
  rain.frustumCulled = false;
  scene.add(rain);
  return {
    /** @param {THREE.Vector3} center @param {number} dt */
    update(center, dt) {
      const p = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('position'));
      const a = /** @type {Float32Array} */ (p.array);
      for (let i = 0; i < count; i++) {
        const o = i * 6;
        let y = a[o + 1] - 42 * dt;
        if (y < 0) y += 30;
        a[o + 1] = y;
        a[o + 4] = y + 1.1;
      }
      p.needsUpdate = true;
      rain.position.set(center.x, 0, center.z);
    },
  };
}
