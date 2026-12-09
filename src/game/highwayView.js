// @ts-check
import * as THREE from 'three';
import { S, yaw } from './space.js';
import { road as R, along, heightAt, project, HIGHWAY } from '../core/highway.js';
import { firGeometry, cedarGeometry, mapleGeometry, fernGeometry, rockGeometry, bushGeometry } from './forest.js';
import { createCarMesh, createCivMesh } from './actors.js';
import { createTrooperRig } from './troopers3d.js';
import { signTexture } from './shops.js';

/**
 * The highway out of Neon Delta, drawn as the Pacific Northwest on a grey day:
 * Douglas firs to the horizon, a green river with a waterfall off the gorge wall,
 * a steel truss bridge, columnar basalt in the cuttings, and a snow volcano ahead.
 * Everything is placed from the road's own curve, so the scenery follows the route.
 */

// Hand-placed features, by distance along the road (px).
const BRIDGE = { s0: 5850, s1: 6040 };
const GORGE = { s0: 3500, s1: 5000, fall: 4250 };
const CUT = { s0: 6900, s1: 7850 };
const OUTSKIRTS = 1300;
const RIVER_LEVEL = -14;
const SKY_TOP = new THREE.Color(0x8a959d), SKY_HORIZON = new THREE.Color(0xc4cccd);
const FOG = 0xb3bdbe;

/** @param {number} a @param {number} b @param {number} x */
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Value noise and fbm, deterministic. */
const hash2 = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** @param {number} x @param {number} y */
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** @param {number} x @param {number} y */
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 8.7, y * 8.7) * 0.08;

/** The river, in px: down the right side of the gorge, under the bridge, away on the left. */
export function riverPath() {
  /** @type {{ x: number, y: number }[]} */
  const pts = [];
  for (let s = 2400; s <= 5700; s += 100) pts.push(along(R, s, 270 + Math.sin(s / 420) * 70 - smooth(5200, 5700, s) * 120));
  pts.push(along(R, (BRIDGE.s0 + BRIDGE.s1) / 2, 0));
  for (let k = 0; k <= 14; k++) pts.push(along(R, 6150 + k * 160, -330 - k * 35 + Math.sin(k) * 40));
  return pts;
}

/** Distance (px) from a point to a polyline. @param {{ x: number, y: number }[]} pts @param {number} x @param {number} y */
function distTo(pts, x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(a.x + dx * t - x, a.y + dy * t - y));
  }
  return best;
}

/**
 * Ground height (world units) anywhere near the route, plus what kind of ground it is.
 * @param {number} px @param {number} py @param {{ x: number, y: number }[]} river
 */
export function ground(px, py, river) {
  const p = project(R, px, py);
  const s = Math.max(R.start - 400, Math.min(R.end + 400, p.s));
  const d = p.d;
  const roadH = heightAt(s);
  const n = fbm(px / 900, py / 900);
  const fine = fbm(px / 160 + 7, py / 160 - 3);
  const away = Math.abs(d) * S;
  // Hills climb away from the road; the left (uphill) side steeper than the river side.
  let nat = roadH - 1 + (d < 0 ? Math.max(0, away - 22) * 0.32 : Math.max(0, away - 8) * 0.22) * (0.6 + n * 0.9) + (n - 0.45) * 26 + fine * 4;
  // The gorge wall beyond the river, with the waterfall's cliff.
  const gorge = smooth(GORGE.s0 - 200, GORGE.s0 + 200, s) * (1 - smooth(GORGE.s1 - 200, GORGE.s1 + 300, s));
  nat += gorge * smooth(380, 470, d) * 58;
  // Rock cutting on the climb: walls on both sides close to the road.
  const cut = smooth(CUT.s0 - 150, CUT.s0 + 150, s) * (1 - smooth(CUT.s1 - 150, CUT.s1 + 150, s));
  nat = Math.max(nat, roadH + cut * (d > 0 ? smooth(66, 120, d) : smooth(-185, -240, d)) * 16);
  // The mountain the tunnel goes into.
  nat += smooth(R.end - 900, R.end - 420, s) * 70 * smooth(-40, 400, Math.abs(d) + (s - (R.end - 520)) * 0.6);
  // The river cuts its channel.
  const rd = distTo(river, px, py) * S;
  let kind = 0; // 0 grass, 1 river bed, 2 bank
  if (rd < 26) {
    const bed = RIVER_LEVEL - 1.8;
    const t = smooth(9, 26, rd);
    nat = bed + (Math.max(nat, RIVER_LEVEL + 1.5) - bed) * t;
    kind = rd < 11 ? 1 : 2;
  }
  // Inside the tunnel the mountain sits on top of the tube.
  const sIn = R.end - HIGHWAY.tunnel;
  if (s > sIn + 5 && d > -200 && d < 88) return { h: Math.max(nat, roadH + 11), kind: 0, s, d, flat: 0, cut };
  // Flatten the road corridor (both carriageways and the shoulders), but not under the bridge.
  const inside = d > 0 ? d - 66 : -176 - d;
  const bridge = smooth(BRIDGE.s0 - 20, BRIDGE.s0 + 30, s) * (1 - smooth(BRIDGE.s1 - 30, BRIDGE.s1 + 20, s));
  const flat = (1 - smooth(0, 150, inside)) * (1 - bridge);
  const h = nat + (roadH - 0.45 - nat) * flat;
  return { h, kind, s, d, flat, cut };
}

/** Grey overcast sky: a gradient dome with soft, slow stratus. */
function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON }, time: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform float time; varying vec3 vDir;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++){ s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
      void main(){
        float y = max(vDir.y, 0.0);
        vec3 c = mix(horizon, top, pow(y, 0.6));
        // Clouds on a flat ceiling: low, thick, barely moving.
        vec2 uv = vDir.xz / max(0.08, vDir.y) * 0.9 + vec2(time * 0.004, 0.0);
        float cl = fbm(uv * 0.8);
        c = mix(c, c * 0.86, smoothstep(0.45, 0.75, cl) * smoothstep(0.02, 0.25, y));
        c = mix(c, vec3(0.86, 0.88, 0.88), smoothstep(0.55, 0.9, fbm(uv * 1.7 + 4.0)) * 0.25 * smoothstep(0.02, 0.3, y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2800, 32, 16), mat);
  dome.renderOrder = -1;
  return { dome, mat };
}

/**
 * Mountains: three ridgelines fading into the haze, and the volcano. Not fogged:
 * their colour is already the colour of distance.
 * @param {THREE.Vector3} center @param {number} rx @param {number} rz half size of the land the road crosses
 */
function createMountains(center, rx, rz) {
  const g = new THREE.Group();
  const layers = [
    { r: 420, h: 80, color: 0x50605a, snow: 0, seed: 1 },
    { r: 650, h: 140, color: 0x6f7e86, snow: 0.0, seed: 2 },
    { r: 950, h: 230, color: 0x939ea6, snow: 0.8, seed: 3 },
  ];
  for (const L of layers) {
    const seg = 220;
    const pos = [], col = [];
    const base = new THREE.Color(L.color), snow = new THREE.Color(0xe4e9ec);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const n = fbm(Math.cos(a) * 3 + L.seed * 10, Math.sin(a) * 3);
      const ridge = Math.pow(n, 1.6) * L.h * 1.6 + 10;
      const x = center.x + Math.cos(a) * (rx + L.r), z = center.z + Math.sin(a) * (rz + L.r);
      pos.push(x, -60, z, x, ridge, z);
      const top = base.clone();
      if (L.snow && ridge > L.h * L.snow) top.lerp(snow, 0.7);
      col.push(base.r * 0.92, base.g * 0.92, base.b * 0.92, top.r, top.g, top.b);
    }
    const idx = [];
    for (let i = 0; i < seg; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
  }
  // The volcano, ahead of you for most of the drive: a lone snow cone above the ridges.
  const end = along(R, R.end);
  const vx = end.x * S + 200, vz = end.y * S - 1000;
  const cone = new THREE.ConeGeometry(620, 760, 64, 14);
  const p = cone.getAttribute('position');
  const col = [];
  const rock = new THREE.Color(0x7d8990), snow = new THREE.Color(0xeef2f4), shade = new THREE.Color(0xb9c4cc);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const ridges = 1 + (fbm(a * 3 + 5, y / 90) - 0.5) * 0.35;
    p.setXYZ(i, x * ridges, y, z * ridges);
    const u = (y + 380) / 760;
    const line = 0.42 + (fbm(a * 6, 1) - 0.5) * 0.25;
    const c = u > line ? snow.clone().lerp(shade, Math.max(0, Math.sin(a + 0.6)) * 0.5) : rock.clone().lerp(snow, smooth(line - 0.1, line, u) * 0.6);
    col.push(c.r, c.g, c.b);
  }
  cone.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const volcano = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  volcano.position.set(vx, 300, vz);
  g.add(volcano);
  return g;
}

/** Asphalt with US markings for both carriageways, d from -176 to +64 px across. */
function roadTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#3a3d40';
  g.fillRect(0, 0, 512, 512);
  // Grain and darker wheel tracks.
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.random() * 30;
    g.fillStyle = `rgba(${v},${v + 2},${v + 4},0.5)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const u = (/** @type {number} */ d) => ((d + 176) / 240) * 512;
  g.fillStyle = 'rgba(20,22,24,0.35)';
  for (const lane of [...HIGHWAY.lanes, -80, -112, -144]) for (const o of [-8, 8]) g.fillRect(u(lane + o) - 5, 0, 10, 512);
  // Edge lines: yellow on the left of each carriageway, white on the right.
  const line = (/** @type {number} */ d, /** @type {string} */ color, dashed = false) => {
    g.fillStyle = color;
    if (!dashed) g.fillRect(u(d) - 2, 0, 4, 512);
    else for (let y = 0; y < 512; y += 256) g.fillRect(u(d) - 2, y, 4, 96);
  };
  line(-46, '#e0b23a');
  line(46, '#e8e8e2');
  line(-14, '#e8e8e2', true);
  line(14, '#e8e8e2', true);
  line(-66, '#e0b23a');
  line(-158, '#e8e8e2');
  line(-96, '#e8e8e2', true);
  line(-128, '#e8e8e2', true);
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A strip that follows the road, with a cross-section given as [d px, height] points.
 * @param {number} s0 @param {number} s1 @param {[number, number][]} profile @param {THREE.Material} mat @param {number} [vScale] world units per texture repeat
 */
function ribbon(s0, s1, profile, mat, vScale = 24) {
  const pos = [], uv = [], idx = [];
  const step = 8;
  const n = Math.ceil((s1 - s0) / step);
  const m = profile.length;
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * step;
    const h = heightAt(s);
    for (let k = 0; k < m; k++) {
      const [d, y] = profile[k];
      const p = along(R, s, d);
      pos.push(p.x * S, h + y, p.y * S);
      uv.push(k / (m - 1), (s * S) / vScale);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k + 1 < m; k++) {
    const a = i * m + k, b = a + m;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}

/** Green highway sign on two posts. @param {string} text @param {number} w @param {number} h */
function highwaySign(text, w, h, { color = '#0f6b3c', fg = '#f2f4ef', posts = true, font = 'bold 64px "Helvetica Neue", Arial, sans-serif' } = {}) {
  const g = new THREE.Group();
  const tex = signTexture(text, fg, { w: Math.round(w * 64), h: Math.round(h * 64), font, bg: color, border: true });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 }));
  face.position.y = posts ? 3.6 + h / 2 : 0;
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x8a8f92, metalness: 0.7, roughness: 0.4 }));
  back.position.set(0, face.position.y, -0.06);
  g.add(face, back);
  if (posts) {
    for (const x of [-w * 0.32, w * 0.32]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6 + h, 0.2), back.material);
      post.position.set(x, (3.6 + h) / 2, -0.15);
      g.add(post);
    }
  }
  return g;
}

/**
 * Builds the whole landscape into a new scene.
 * @param {THREE.WebGLRenderer} renderer
 */
export function createHighwayView(renderer) {
  const scene = new THREE.Scene();
  scene.background = SKY_HORIZON.clone();
  scene.fog = new THREE.Fog(FOG, 45, 620);
  // Soft light from everywhere and a faint, high sun behind the clouds: no hard shadows.
  scene.add(new THREE.HemisphereLight(0xd5dee2, 0x2e3a26, 1.5));
  const sun = new THREE.DirectionalLight(0xf2f0ea, 0.9);
  sun.position.set(0.3, 1, 0.5);
  scene.add(sun);
  scene.environment = overcastEnvironment(renderer);
  scene.environmentIntensity = 0.5;

  const sky = createSkyDome();
  scene.add(sky.dome);
  const river = riverPath();

  // --- Terrain ---------------------------------------------------------------
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < R.x.length; i++) {
    minX = Math.min(minX, R.x[i]);
    maxX = Math.max(maxX, R.x[i]);
    minY = Math.min(minY, R.y[i]);
    maxY = Math.max(maxY, R.y[i]);
  }
  const M = 2600; // px of land around the road
  const cell = 48;
  const cols = Math.ceil((maxX - minX + 2 * M) / cell) + 1, rows = Math.ceil((maxY - minY + 2 * M) / cell) + 1;
  const ox = minX - M, oy = minY - M;
  const heights = new Float32Array(cols * rows);
  const kinds = new Uint8Array(cols * rows);
  const flats = new Float32Array(cols * rows);
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const grass = new THREE.Color(0x3f6a2a), moss = new THREE.Color(0x2c4f22), floor = new THREE.Color(0x22361c),
    stone = new THREE.Color(0x5f6361), gravel = new THREE.Color(0x7d7a70), bed = new THREE.Color(0x3c4a40), shoulder = new THREE.Color(0x6b6a62);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const px = ox + i * cell, py = oy + j * cell;
      const k = j * cols + i;
      const gnd = ground(px, py, river);
      heights[k] = gnd.h;
      kinds[k] = gnd.kind;
      flats[k] = gnd.flat;
      pos.set([px * S, gnd.h, py * S], k * 3);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const hx = heights[j * cols + Math.min(cols - 1, i + 1)] - heights[j * cols + Math.max(0, i - 1)];
      const hz = heights[Math.min(rows - 1, j + 1) * cols + i] - heights[Math.max(0, j - 1) * cols + i];
      const slope = Math.hypot(hx, hz) / (2 * cell * S);
      const px = ox + i * cell, py = oy + j * cell;
      const n = fbm(px / 300, py / 300);
      const c = grass.clone().lerp(moss, n).lerp(floor, smooth(0.45, 0.75, fbm(px / 700 + 3, py / 700)) * 0.8);
      c.lerp(stone, smooth(0.55, 1.1, slope));
      if (kinds[k] === 2) c.lerp(gravel, 0.6);
      if (kinds[k] === 1) c.copy(bed);
      c.lerp(shoulder, flats[k] * 0.7);
      col.set([c.r, c.g, c.b], k * 3);
    }
  }
  const tIdx = [];
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < cols; i++) {
    const a = j * cols + i;
    tIdx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  tGeo.setIndex(tIdx);
  tGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  /** Terrain height at a point in px, bilinear. @param {number} px @param {number} py */
  const heightOf = (px, py) => {
    const fx = (px - ox) / cell, fy = (py - oy) / cell;
    const i = Math.max(0, Math.min(cols - 2, Math.floor(fx))), j = Math.max(0, Math.min(rows - 2, Math.floor(fy)));
    const u = fx - i, v = fy - j;
    const a = heights[j * cols + i], b = heights[j * cols + i + 1], c = heights[(j + 1) * cols + i], d = heights[(j + 1) * cols + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // --- River -------------------------------------------------------------------
  {
    const wpos = [], widx = [], wuv = [];
    let acc = 0;
    for (let i = 0; i < river.length; i++) {
      const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)];
      const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
      const nx = -ty / l, ny = tx / l;
      const w = 12 / S;
      if (i) acc += Math.hypot(river[i].x - river[i - 1].x, river[i].y - river[i - 1].y);
      for (const k of [-1, 1]) {
        wpos.push((river[i].x + nx * w * k) * S, RIVER_LEVEL, (river[i].y + ny * w * k) * S);
        wuv.push(k < 0 ? 0 : 1, (acc * S) / 30);
      }
    }
    for (let i = 0; i + 1 < river.length; i++) {
      const a = i * 2;
      widx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
    geo.setIndex(widx);
    geo.computeVertexNormals();
    const ripple = flowTexture();
    const water = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x3f5f5a, roughness: 0.08, metalness: 0.2, normalMap: ripple, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.4 }));
    water.userData.flow = ripple;
    scene.add(water);
    scene.userData.water = ripple;
  }

  // --- Road, barriers and rails --------------------------------------------------
  const s0 = R.start - 300, s1 = R.end;
  const asphalt = new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.55, metalness: 0.05, envMapIntensity: 0.9 });
  scene.add(ribbon(s0, s1, [[-176, 0], [64, 0]], asphalt, 32));
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa9aaa4, roughness: 0.85, side: THREE.DoubleSide });
  // Jersey barrier down the middle.
  scene.add(ribbon(s0, s1, [[-58, 0], [-57.5, 0.35], [-56.5, 0.9], [-55.5, 0.9], [-54.5, 0.35], [-54, 0]], concrete));
  // W-beam guardrail on the right and on the far side, on posts.
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bcbf, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide });
  for (const d of [58, -170]) scene.add(ribbon(s0, s1, [[d, 0.55], [d + 0.4, 0.68], [d, 0.8], [d + 0.4, 0.92]], steel));
  {
    const n = Math.ceil((s1 - s0) / 16);
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 1, 0.15).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x6d7174, metalness: 0.6, roughness: 0.5 }), n * 2);
    const m = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = s0 + i * 16;
      for (const d of [59.5, -171.5]) {
        const p = along(R, s, d);
        m.makeTranslation(p.x * S, heightAt(s), p.y * S);
        posts.setMatrixAt(k++, m);
      }
    }
    scene.add(posts);
    // White delineator posts with a reflector, every 40 m, just off the shoulder.
    const nd = Math.ceil((s1 - s0) / 320);
    const delin = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ color: 0xf0f0ea, roughness: 0.6 }), nd);
    for (let i = 0; i < nd; i++) {
      const s = s0 + i * 320;
      const p = along(R, s, 66);
      m.makeTranslation(p.x * S, heightAt(s), p.y * S);
      delin.setMatrixAt(i, m);
    }
    scene.add(delin);
  }

  // --- Bridge: a green steel through-truss over each carriageway, piers in the river ----
  {
    const paint = new THREE.MeshStandardMaterial({ color: 0x4d6655, metalness: 0.6, roughness: 0.5 });
    const g = new THREE.Group();
    const box = (/** @type {number} */ s, /** @type {number} */ d, /** @type {number} */ y, /** @type {number} */ len, /** @type {number} */ h, /** @type {number} */ tilt = 0) => {
      const p = along(R, s, d);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.35), paint);
      m.position.set(p.x * S, heightAt(s) + y, p.y * S);
      m.rotation.set(0, yaw(p.angle), tilt);
      g.add(m);
    };
    const span = BRIDGE.s1 - BRIDGE.s0;
    const panels = 8;
    for (const d of [62, -60, -172]) {
      const top = 7;
      for (let k = 0; k < panels; k++) {
        const sa = BRIDGE.s0 + (k * span) / panels, sb = BRIDGE.s0 + ((k + 1) * span) / panels;
        const len = (sb - sa) * S;
        box((sa + sb) / 2, d, 0.4, len, 0.5);           // bottom chord
        box((sa + sb) / 2, d, top, len, 0.5);           // top chord
        box(sa, d, top / 2, 0.4, top, 0);               // vertical
        box((sa + sb) / 2, d, top / 2, Math.hypot(len, top), 0.3, (k % 2 ? 1 : -1) * Math.atan2(top, len)); // diagonal
      }
      box(BRIDGE.s1, d, top / 2, 0.4, top);
    }
    // Cross-bracing overhead and the deck girders below.
    for (let k = 0; k <= panels; k++) {
      const s = BRIDGE.s0 + (k * span) / panels;
      for (const [a, b] of [[-60, 62], [-172, -60]]) {
        const p = along(R, s, (a + b) / 2);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, (b - a) * S), paint);
        m.position.set(p.x * S, heightAt(s) + 7, p.y * S);
        m.rotation.y = yaw(p.angle);
        g.add(m);
      }
    }
    const deck = ribbon(BRIDGE.s0 - 10, BRIDGE.s1 + 10, [[-176, -0.05], [-176, -1.6], [64, -1.6], [64, -0.05]], new THREE.MeshStandardMaterial({ color: 0x5d6162, roughness: 0.8, side: THREE.DoubleSide }));
    g.add(deck);
    for (const s of [BRIDGE.s0 + span / 3, BRIDGE.s0 + (2 * span) / 3]) {
      for (const d of [-150, -55, 40]) {
        const p = along(R, s, d);
        const h = heightAt(s) - RIVER_LEVEL + 2;
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.3, h, 10), concrete);
        pier.position.set(p.x * S, RIVER_LEVEL - 2 + h / 2, p.y * S);
        g.add(pier);
      }
    }
    scene.add(g);
  }

  // --- Gorge waterfall: a ribbon of white water down the cliff, mist at the bottom ----
  const fall = (() => {
    const top = along(R, GORGE.fall, 455), foot = along(R, GORGE.fall, 330);
    const hTop = heightOf(top.x, top.y) - 2;
    const tex = fallTexture();
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0xeef4f2 });
    const g = new THREE.Group();
    const w = 7;
    const geo = new THREE.PlaneGeometry(w, hTop - RIVER_LEVEL, 1, 8);
    const plane = new THREE.Mesh(geo, mat);
    const mx = (top.x + foot.x) / 2, my = (top.y + foot.y) / 2;
    plane.position.set(top.x * S, (hTop + RIVER_LEVEL) / 2, top.y * S);
    plane.lookAt(foot.x * S, (hTop + RIVER_LEVEL) / 2, foot.y * S);
    g.add(plane);
    const mist = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
    mist.scale.set(1.6, 0.6, 1.2);
    mist.position.set(mx * S, RIVER_LEVEL + 2, my * S);
    g.add(mist);
    scene.add(g);
    return { tex, mist };
  })();

  // --- Columnar basalt in the rock cutting --------------------------------------------
  {
    const cols3 = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3();
    for (let s = CUT.s0; s < CUT.s1; s += 6) {
      for (const [d, side] of [[74, 1], [-194, -1]]) {
        const wall = smooth(CUT.s0, CUT.s0 + 150, s) * (1 - smooth(CUT.s1 - 150, CUT.s1, s));
        if (wall < 0.15) continue;
        const dd = d + side * hash2(s, d) * 10;
        const p = along(R, s, dd);
        const h = (5 + hash2(d, s) * 9) * wall + 1;
        cols3.push([p.x * S, heightAt(s) - 1, p.y * S, h, 0.55 + hash2(s * 3, d) * 0.3]);
      }
    }
    const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), cols3.length);
    cols3.forEach(([x, y, z, h, r], i) => {
      q.setFromAxisAngle(v.set(0, 1, 0), hash2(i, 9) * Math.PI);
      m.compose(v.set(x, y, z), q, sc.set(r, h, r));
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, new THREE.Color(0x3b3d3f).lerp(new THREE.Color(0x4f5a3c), hash2(i, 3) * 0.35));
    });
    scene.add(inst);
  }

  // --- Forest -------------------------------------------------------------------------
  const forest = new THREE.Group();
  {
    /** @type {Record<string, { geo: THREE.BufferGeometry, list: number[][] }>} */
    const kinds = {
      fir1: { geo: firGeometry(1), list: [] },
      fir2: { geo: firGeometry(2), list: [] },
      fir3: { geo: firGeometry(3), list: [] },
      cedar: { geo: cedarGeometry(1), list: [] },
      maple: { geo: mapleGeometry(1), list: [] },
      fern: { geo: fernGeometry(), list: [] },
      rock: { geo: rockGeometry(1), list: [] },
      bush: { geo: bushGeometry(7), list: [] },
    };
    const spacing = 44; // px between candidate spots
    for (let y = oy; y < oy + rows * cell; y += spacing) {
      for (let x = ox; x < ox + cols * cell; x += spacing) {
        const jx = x + (hash2(x, y) - 0.5) * spacing * 0.9, jy = y + (hash2(y, x) - 0.5) * spacing * 0.9;
        const p = project(R, jx, jy);
        const s = p.s, d = p.d;
        // Keep the corridor clear, and the outskirts near town mostly bare.
        if (d > -205 && d < 90 && s > R.start - 500 && s < R.end + 200) continue;
        // Keep the view open across the river to the gorge wall.
        if (d > 0 && d < 520 && s > GORGE.s0 - 100 && s < GORGE.s1 + 100) continue;
        const far = Math.abs(d) * S;
        if (far > 330) continue;
        const rd = distTo(river, jx, jy) * S;
        if (rd < 14) continue;
        const h = heightOf(jx, jy);
        if (s < OUTSKIRTS && hash2(jx, 5) < 0.85 - (s / OUTSKIRTS) * 0.85) continue;
        const dense = fbm(jx / 500, jy / 500);
        const r = hash2(jx * 3, jy * 7);
        if (r > 0.35 + dense * 0.9) continue;
        // Steep cliff faces stay bare rock.
        const slope = Math.abs(heightOf(jx + 20, jy) - heightOf(jx - 20, jy)) + Math.abs(heightOf(jx, jy + 20) - heightOf(jx, jy - 20));
        if (slope > 11) continue;
        const kind = rd < 30 && r < 0.5 ? 'maple' : hash2(jx, jy * 3) < 0.18 ? 'cedar' : ['fir1', 'fir2', 'fir3'][Math.floor(hash2(jx * 5, jy) * 3)];
        const size = kind === 'maple' ? 10 + r * 8 : (20 + hash2(jy, jx * 9) * 22) * (0.8 + Math.min(far, 120) / 300);
        // No branch may hang over the road: the canopy's radius counts, not just the trunk.
        const reach = (kind === 'maple' ? 0.32 * 1.3 : kind === 'cedar' ? 0.26 * 0.9 : 0.22 * 0.9) * size / S + 10;
        if (d > -184 - reach && d < 72 + reach && s > R.start - 600) continue;
        kinds[kind].list.push([jx * S, h - 0.3, jy * S, size, hash2(jx, jy) * 6.28]);
        if (hash2(jx * 11, jy) < 0.5) kinds.fern.list.push([(jx + 12) * S, heightOf(jx + 12, jy + 9), (jy + 9) * S, 1.3 + r, r * 6]);
        if (hash2(jx, jy * 13) < 0.07) kinds.rock.list.push([(jx - 10) * S, heightOf(jx - 10, jy) - 0.4, jy * S, 1.5 + r * 3, r * 9]);
      }
    }
    // Ferns and the odd boulder right along the shoulder: the forest edge you actually see.
    for (let s = R.start; s < R.end - 600; s += 18) {
      for (const d of [76 + hash2(s, 1) * 30, -190 - hash2(s, 2) * 30]) {
        if (s > BRIDGE.s0 - 60 && s < BRIDGE.s1 + 60) continue;
        if (s < OUTSKIRTS * 0.6) continue;
        const p = along(R, s, d);
        const r = hash2(s, d);
        if (r < 0.75) kinds.fern.list.push([p.x * S, heightOf(p.x, p.y), p.y * S, 1.2 + r * 1.2, r * 7]);
        else if (r > 0.93) kinds.rock.list.push([p.x * S, heightOf(p.x, p.y) - 0.3, p.y * S, 1 + r * 2, r * 9]);
        // Young firs and salal on the bank between the rail and the big trees.
        for (let k = 0; k < 3; k++) {
          const dd = d + Math.sign(d) * (10 + hash2(s, d + k) * 70);
          const q = along(R, s + (hash2(s, k) - 0.5) * 16, dd);
          const kr = hash2(dd, s + k);
          if (kr < 0.35) kinds.bush.list.push([q.x * S, heightOf(q.x, q.y), q.y * S, 2 + kr * 4, kr * 9]);
          else if (kr < 0.55) kinds.fir2.list.push([q.x * S, heightOf(q.x, q.y) - 0.2, q.y * S, 5 + kr * 8, kr * 9]);
          else if (kr < 0.8) kinds.fern.list.push([q.x * S, heightOf(q.x, q.y), q.y * S, 1 + kr * 1.4, kr * 7]);
        }
        // A first row of trees close to the road, so it feels like driving through the forest.
        if (hash2(d, s) < 0.45 && !(s > CUT.s0 && s < CUT.s1) && !(d > 0 && s > GORGE.s0 - 100 && s < GORGE.s1 + 100)) {
          const size = 18 + hash2(s, 4) * 20;
          const reach = 0.26 * 0.9 * size / S + 10;
          const t = along(R, s, d > 0 ? 72 + reach + hash2(s, 7) * 50 : -184 - reach - hash2(s, 7) * 50);
          kinds[hash2(s, 3) < 0.2 ? 'cedar' : 'fir1'].list.push([t.x * S, heightOf(t.x, t.y) - 0.3, t.y * S, size, hash2(s, 5) * 6.28]);
        }
      }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const tint = new THREE.Color();
    for (const [name, k] of Object.entries(kinds)) {
      if (!k.list.length) continue;
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: name === 'rock' });
      const inst = new THREE.InstancedMesh(k.geo, mat, k.list.length);
      k.list.forEach(([x, y, z, size, rot], i) => {
        q.setFromAxisAngle(v.set(0, 1, 0), rot);
        const lean = name.startsWith('fir') ? 1 : 1;
        m.compose(v.set(x, y, z), q, name === 'bush' ? sc.set(size, size * 0.8, size) : sc.set(size * (name === 'maple' ? 1.3 : 0.9) * lean, size, size * (name === 'maple' ? 1.3 : 0.9)));
        inst.setMatrixAt(i, m);
        const h = hash2(i, name.length);
        tint.setRGB(0.82 + h * 0.3, 0.85 + h * 0.25, 0.8 + h * 0.22);
        inst.setColorAt(i, tint);
      });
      forest.add(inst);
    }
  }
  scene.add(forest);

  // --- Outskirts of Neon Delta: the last warehouses and billboards, then the trees take over ----
  {
    const g = new THREE.Group();
    for (let s = R.start - 200; s < OUTSKIRTS; s += 90) {
      for (const side of [1, -1]) {
        if (hash2(s, side) < 0.35) continue;
        const w = 10 + hash2(s, 5) * 16, h = 6 + hash2(s, 6) * 14 * (1 - s / OUTSKIRTS) + 3, dep = 10 + hash2(s, 7) * 12;
        // Set back from the road by at least half their depth.
        const d = side > 0 ? 100 + (dep / 2) / S + hash2(s, 3) * 140 : -230 - (dep / 2) / S - hash2(s, 4) * 140;
        const p = along(R, s, d);
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dep), new THREE.MeshStandardMaterial({ color: [0x3a3f4a, 0x4b4a52, 0x2f3540][Math.floor(hash2(s, 8) * 3)], roughness: 0.8 }));
        b.position.set(p.x * S, heightOf(p.x, p.y) + h / 2 - 0.5, p.y * S);
        b.rotation.y = yaw(p.angle);
        g.add(b);
        // A neon strip still lit on some of them: the last of the city.
        if (hash2(s, 9) < 0.6) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.25, 0.1), new THREE.MeshBasicMaterial({ color: [0xff2e88, 0x3ef0ff, 0xffb547][Math.floor(hash2(s, 10) * 3)] }));
          strip.position.set(0, h / 2 - 1, dep / 2 + 0.06);
          b.add(strip);
          strip.rotation.y = 0;
          strip.position.z = side > 0 ? -dep / 2 - 0.06 : dep / 2 + 0.06;
        }
      }
    }
    // Billboard on the way out.
    const bb = highwaySign('NEON DELTA\nTE ECHARÁ DE MENOS', 12, 5, { color: '#120a24', fg: '#ff2e88', font: 'bold 60px sans-serif' });
    const p = along(R, R.start + 380, 190);
    bb.position.set(p.x * S, heightAt(R.start + 380), p.y * S);
    bb.rotation.y = yaw(p.angle) - Math.PI / 2 - 0.3;
    bb.scale.setScalar(1.3);
    g.add(bb);
    scene.add(g);
  }

  // --- Road signs --------------------------------------------------------------------
  /** @param {number} s @param {number} d @param {THREE.Object3D} sign */
  const place = (s, d, sign) => {
    const p = along(R, s, d);
    sign.position.set(p.x * S, heightAt(s), p.y * S);
    // Facing traffic coming towards it.
    sign.rotation.y = yaw(p.angle) - Math.PI / 2;
    scene.add(sign);
  };
  place(R.start + 900, 82, highwaySign('NORTH  26\nPine Hollow   18\nCascade Pass   41', 9, 4.4));
  place(GORGE.s0 - 300, 82, highwaySign('Scenic Gorge\nNext 3 Miles', 7, 3, { color: '#6b4a2b' }));
  place(BRIDGE.s0 - 400, 82, highwaySign('BRIDGE MAY BE ICY', 5, 2.6, { color: '#e8c23a', fg: '#111111' }));
  place(BRIDGE.s0 - 120, 82, highwaySign('Silver Fork River', 7, 1.6, { font: 'bold 52px "Helvetica Neue", Arial, sans-serif' }));
  place(CUT.s0 - 200, 82, highwaySign('ELEV 2400 FT', 4.4, 1.6));
  place(CUT.s1 + 200, 82, highwaySign('FALLING ROCKS', 5, 2.4, { color: '#e8c23a', fg: '#111111' }));
  place(R.end - 1300, 82, highwaySign('TÚNEL  ·  1 MILE\nPRÓXIMAMENTE', 9, 3.6));
  // Mile markers.
  for (let s = R.start + 400, k = 31; s < R.end - 600; s += 1290, k++) place(s, 70, highwaySign(String(k), 0.6, 1.2, { font: 'bold 40px sans-serif' }));

  // --- Tunnel at the end ---------------------------------------------------------------
  const tunnel = (() => {
    const g = new THREE.Group();
    const sIn = R.end - HIGHWAY.tunnel;
    // Tube, following the road.
    const prof = [];
    for (let a = 0; a <= 16; a++) {
      const t = (a / 16) * Math.PI;
      prof.push(/** @type {[number, number]} */ ([-56 + Math.cos(t) * 120, Math.sin(t) * 9]));
    }
    const tube = ribbon(sIn, R.end, prof, new THREE.MeshStandardMaterial({ color: 0x7c7a72, roughness: 0.9, side: THREE.DoubleSide }));
    g.add(tube);
    // Sodium lights along the roof.
    for (let s = sIn + 10; s < R.end; s += 24) {
      for (const d of [-90, -20]) {
        const p = along(R, s, d);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 0.4), new THREE.MeshBasicMaterial({ color: 0xffb35a }));
        lamp.position.set(p.x * S, heightAt(s) + 7.6, p.y * S);
        lamp.rotation.y = yaw(p.angle);
        g.add(lamp);
      }
    }
    // Concrete portal: a thick wall with an arch the shape of the tube, set into the mountain.
    const p = along(R, sIn, -56);
    const face = new THREE.Shape();
    face.moveTo(-40, -2);
    face.lineTo(40, -2);
    face.lineTo(40, 26);
    face.lineTo(-40, 26);
    face.lineTo(-40, -2);
    const arch = new THREE.Path();
    arch.moveTo(15.2, -2);
    for (let a = 0; a <= 24; a++) arch.lineTo(Math.cos((a / 24) * Math.PI) * 15.2, Math.sin((a / 24) * Math.PI) * 9.2);
    arch.lineTo(-15.2, -2);
    face.holes.push(arch);
    const portal = new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: 8, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0x8d8b84, roughness: 0.9 }));
    portal.position.set(p.x * S, heightAt(sIn), p.y * S);
    portal.rotation.y = yaw(p.angle) - Math.PI / 2;
    g.add(portal);
    const sign = highwaySign('PRÓXIMAMENTE', 14, 2.4, { posts: false, color: '#111316', fg: '#ffcf8a', font: 'bold 80px sans-serif' });
    const ps = along(R, sIn - 3, -56);
    sign.position.set(ps.x * S, heightAt(sIn) + 10.5, ps.y * S);
    sign.rotation.y = yaw(ps.angle) - Math.PI / 2;
    g.add(sign);
    // Light at the end of the tunnel: what's next.
    const glow = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    const pe = along(R, R.end - 20, -56);
    glow.position.set(pe.x * S, heightAt(R.end) + 3, pe.y * S);
    glow.rotation.y = yaw(pe.angle) - Math.PI / 2;
    g.add(glow);
    scene.add(g);
    return g;
  })();
  void tunnel;

  scene.add(createMountains(new THREE.Vector3(((minX + maxX) / 2) * S, 0, ((minY + maxY) / 2) * S), ((maxX - minX) / 2) * S, ((maxY - minY) / 2) * S));

  // --- Drizzle and low mist ---------------------------------------------------------------
  const drizzle = (() => {
    const count = 1400;
    const p = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 80, y = Math.random() * 40, z = (Math.random() - 0.5) * 80;
      p.set([x, y, z, x + 0.03, y + 0.7, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xdfe6ea, transparent: true, opacity: 0.25 }));
    lines.frustumCulled = false;
    scene.add(lines);
    return { lines, geo, count };
  })();
  // Fog banks hanging in the trees on the hillsides.
  const banks = new THREE.Group();
  {
    const tex = mistTexture();
    for (let s = R.start + 600; s < R.end; s += 420) {
      for (const d of [-700 - hash2(s, 1) * 500, 620 + hash2(s, 2) * 500]) {
        const p = along(R, s, d);
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xe6ecee, transparent: true, opacity: 0.5, depthWrite: false }));
        spr.position.set(p.x * S, heightOf(p.x, p.y) + 14 + hash2(s, 3) * 16, p.y * S);
        spr.scale.set(70 + hash2(s, 4) * 50, 16, 1);
        banks.add(spr);
      }
    }
  }
  scene.add(banks);

  // --- Vehicles ------------------------------------------------------------------------
  const player = createCarMesh();
  scene.add(player);
  /** @type {Map<string, THREE.Object3D>} */
  const traffic = new Map();
  /** @type {Map<string, THREE.Object3D>} */
  const patrols = new Map();
  /** @type {Map<string, ReturnType<typeof createTrooperRig>>} */
  const riders = new Map();
  const shotMat = new THREE.MeshBasicMaterial({ color: 0xff3a6a });
  const boltMat = new THREE.MeshBasicMaterial({ color: 0x3ef0ff });
  const shotGeo = new THREE.BoxGeometry(1.6, 0.18, 0.18);
  /** @type {THREE.Mesh[]} */
  const shots = [];
  /** @type {THREE.Mesh[]} */
  const bolts = [];
  // Oncoming traffic on the other carriageway, for life: they never touch you.
  const oncoming = Array.from({ length: 12 }, (_, i) => {
    const m = i % 4 === 0 ? logTruck(i) : carOnly(1000 + i * 17);
    scene.add(m);
    return { m, s: R.start + i * 300, d: [-80, -112, -144][i % 3], speed: 190 + (i % 5) * 15 };
  });

  /** Place an object on the road at (s, d), facing along it. @param {THREE.Object3D} o @param {number} s @param {number} d @param {number} [lift] @param {number} [turn] */
  const onRoad = (o, s, d, lift = 0, turn = 0) => {
    const p = along(R, s, d);
    o.position.set(p.x * S, heightAt(s) + lift, p.y * S);
    const slope = Math.atan2(heightAt(s + 8) - heightAt(s - 8), 16 * S);
    o.rotation.set(0, yaw(p.angle + turn), slope, 'YXZ');
  };

  return {
    scene,
    /** Ground height under a core point, for the camera. @param {number} x @param {number} y */
    floor(x, y) {
      return heightAt(project(R, x, y).s);
    },
    /** Under the tunnel roof the camera has to stay low. @param {number} x @param {number} y */
    ceiling(x, y) {
      const s = project(R, x, y).s;
      return s > R.end - HIGHWAY.tunnel + 6 ? heightAt(s) + 6.5 : Infinity;
    },
    /**
     * @param {import('../core/highway.js').Highway} h
     * @param {THREE.Camera} camera
     * @param {number} dt @param {number} now
     */
    sync(h, camera, dt, now) {
      sky.mat.uniforms.time.value = now;
      sky.dome.position.copy(camera.position);
      // You: on the road surface, pitched with the slope.
      const p = project(R, h.car.x, h.car.y, h.hint);
      const slope = Math.atan2(heightAt(p.s + 8) - heightAt(p.s - 8), 16 * S);
      player.position.set(h.car.x * S, heightAt(p.s) + 0.05, h.car.y * S);
      player.rotation.set(0, yaw(h.car.angle), slope * Math.cos(h.car.angle - along(R, p.s).angle), 'YXZ');

      for (const v of h.traffic) {
        let m = traffic.get(v.id);
        if (!m) {
          m = v.kind === 'truck' ? logTruck(Number(v.id.slice(1))) : carOnly(Number(v.id.slice(1)) * 7 + 3);
          scene.add(m);
          traffic.set(v.id, m);
        }
        // Lean a touch into a lane change, the way a car's body rolls.
        const turn = v.t < 1 ? (v.to - v.from) * 0.004 * Math.sin(v.t * Math.PI) : 0;
        onRoad(m, v.s, v.d, 0.1, turn);
        // Indicator: a steady amber glow while they're about to move over, no strobing.
        m.userData.blink ??= (() => {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb030, transparent: true }));
          m.add(b);
          return b;
        })();
        const blink = /** @type {THREE.Mesh} */ (m.userData.blink);
        const on = v.blink > 0 || v.t < 1;
        blink.visible = on;
        if (on) {
          const side = Math.sign(v.to - v.from) || 1;
          blink.position.set(-1.8, 0.7, side * 0.9);
          /** @type {THREE.MeshBasicMaterial} */ (blink.material).opacity = 0.55 + 0.45 * Math.sin(now * 2 * Math.PI * 1.5);
        }
      }
      for (const o of oncoming) {
        o.s -= o.speed * dt;
        if (o.s < h.s - 900) o.s = h.s + 1400 + Math.random() * 600;
        onRoad(o.m, Math.min(R.end - HIGHWAY.tunnel - 40, o.s), o.d, 0.1, Math.PI);
        o.m.visible = o.s < R.end - HIGHWAY.tunnel - 40;
      }
      const alive = new Set();
      for (const c of h.cops) {
        alive.add(c.id);
        if (c.kind === 'car') {
          let m = patrols.get(c.id);
          if (!m) {
            m = createCarMesh(true);
            scene.add(m);
            patrols.set(c.id, m);
          }
          onRoad(m, c.s, c.d, 0.05);
          if (c.state === 'wrecked') m.rotation.z += 0.25;
          const bar = /** @type {THREE.Mesh[] | undefined} */ (m.userData.bar);
          if (bar) {
            const phase = Math.sin(now * 9 + c.s * 0.01);
            bar[0].visible = c.state === 'chase' && phase > 0;
            bar[1].visible = c.state === 'chase' && phase <= 0;
          }
        } else {
          let rig = riders.get(c.id);
          if (!rig) {
            rig = createTrooperRig(Number(c.id.slice(1)) * 13, 'bike');
            scene.add(rig.group);
            riders.set(c.id, rig);
          }
          rig.update(/** @type {any} */ ({ x: c.x, y: c.y, z: 0, facing: c.angle, state: c.state === 'wrecked' ? 'down' : 'guard', aim: 0.5, walk: c.s, speed: c.speed, ride: 'bike', spin: 0 }), h.car, dt, now);
          rig.group.position.y = heightAt(c.s);
        }
      }
      for (const [id, m] of patrols) if (!alive.has(id)) {
        scene.remove(m);
        patrols.delete(id);
      }
      for (const [id, r] of riders) if (!alive.has(id)) {
        scene.remove(r.group);
        r.dispose();
        riders.delete(id);
      }
      /** @param {THREE.Mesh[]} pool @param {{ x: number, y: number, vx: number, vy: number }[]} list @param {THREE.Material} mat */
      const syncShots = (pool, list, mat) => {
        while (pool.length < list.length) {
          const m = new THREE.Mesh(shotGeo, mat);
          scene.add(m);
          pool.push(m);
        }
        pool.forEach((m, i) => {
          const b = list[i];
          m.visible = Boolean(b);
          if (!b) return;
          m.position.set(b.x * S, heightAt(project(R, b.x, b.y, h.hint).s) + 1.2, b.y * S);
          m.rotation.y = yaw(Math.atan2(b.vy, b.vx));
        });
      };
      syncShots(shots, h.shots, shotMat);
      syncShots(bolts, h.weapon.bolts, boltMat);

      // Water and the waterfall move; drizzle follows the camera.
      const water = /** @type {THREE.Texture} */ (scene.userData.water);
      water.offset.y -= dt * 0.08;
      fall.tex.offset.y += dt * 0.9;
      fall.mist.scale.y = 0.6 + Math.sin(now * 0.7) * 0.04;
      const a = /** @type {Float32Array} */ (drizzle.geo.getAttribute('position').array);
      for (let i = 0; i < drizzle.count; i++) {
        const o = i * 6;
        let y = a[o + 1] - 26 * dt;
        if (y < 0) y += 40;
        a[o + 1] = y;
        a[o + 4] = y + 0.7;
      }
      drizzle.geo.getAttribute('position').needsUpdate = true;
      const inTunnel = p.s > R.end - HIGHWAY.tunnel;
      drizzle.lines.visible = !inTunnel;
      drizzle.lines.position.set(camera.position.x, camera.position.y - 20, camera.position.z);
    },
  };
}

/** A civilian car, never a bike: nobody rides a scooter on the interstate. @param {number} seed */
function carOnly(seed) {
  for (let k = 0; ; k++) {
    const m = createCivMesh(seed + k * 101);
    if (!m.userData.rider) return m;
  }
}

/** A log truck: cab, trailer bunks and a load of Douglas fir logs. @param {number} seed */
function logTruck(seed) {
  const g = new THREE.Group();
  const cabColor = [0xb02a26, 0x2b4f7a, 0xe0e0da, 0x2f2f33][seed % 4];
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.3), new THREE.MeshStandardMaterial({ color: cabColor, metalness: 0.4, roughness: 0.4 }));
  cab.position.set(3.6, 1.8, 0);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 2.1), cab.material);
  hood.position.set(5.6, 1.2, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 2.0), new THREE.MeshStandardMaterial({ color: 0x1a2a33, metalness: 0.9, roughness: 0.1 }));
  glass.position.set(4.92, 2.5, 0);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(11, 0.5, 1.8), new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.7 }));
  frame.position.set(0, 0.7, 0);
  g.add(cab, hood, glass, frame);
  const bark = new THREE.MeshStandardMaterial({ color: 0x6a4c35, roughness: 0.95 });
  const endMat = new THREE.MeshStandardMaterial({ color: 0xc9a77a, roughness: 0.9 });
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 4 - row; k++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 7.4, 10), [bark, endMat, endMat]);
      log.rotation.z = Math.PI / 2;
      log.position.set(-1.2, 1.4 + row * 0.75, (k - (3 - row) / 2) * 0.86);
      g.add(log);
    }
  }
  for (const x of [-4.4, 2]) {
    for (const z of [-1, 1]) {
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.6, 0.15), frame.material);
      stake.position.set(x, 2, z * 1.6);
      g.add(stake);
    }
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 1.6), new THREE.MeshBasicMaterial({ color: 0xff2030 }));
  tail.position.set(-5.5, 0.9, 0);
  g.add(tail);
  for (const x of [-4.2, -2.8, 3.4, 5.4]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.3, 12), frame.material);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.55, 0);
    g.add(wheel);
  }
  g.scale.setScalar(0.75);
  return g;
}

/** Normal map for moving water: soft ripples, tiled. */
function flowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const a = Math.sin((x / 128) * Math.PI * 6 + Math.sin((y / 128) * Math.PI * 4) * 1.5);
    const b = Math.cos((y / 128) * Math.PI * 10 + Math.sin((x / 128) * Math.PI * 2) * 2);
    const i = (y * 128 + x) * 4;
    img.data[i] = 128 + a * 50;
    img.data[i + 1] = 128 + b * 50;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Falling white water streaks for the waterfall. */
function fallTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.clearRect(0, 0, 64, 256);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 64;
    const a = 0.25 + Math.random() * 0.6;
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.fillRect(x, Math.random() * 256, 1 + Math.random() * 3, 12 + Math.random() * 50);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

/** A soft horizontal smear for fog banks. */
function mistTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  for (let i = 0; i < 40; i++) {
    const x = 30 + Math.random() * 196, y = 20 + Math.random() * 24, r = 14 + Math.random() * 26;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 64);
  }
  return new THREE.CanvasTexture(c);
}

/** Flat grey-white light from a cloudy sky, for reflections on paint and wet asphalt. @param {THREE.WebGLRenderer} renderer */
function overcastEnvironment(renderer) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying float vy; void main(){ vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vy; void main(){ vec3 top = vec3(0.78,0.81,0.83); vec3 hor = vec3(0.86,0.88,0.88); vec3 gnd = vec3(0.16,0.2,0.13); gl_FragColor = vec4(vy > 0.0 ? mix(hor, top, vy) : mix(hor, gnd, min(1.0, -vy * 4.0)), 1.0); }',
  }));
  env.add(dome);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  return tex;
}
