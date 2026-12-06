// @ts-check
import * as THREE from 'three';

/** @type {THREE.CanvasTexture | null} */
let glow = null;

/** Soft round falloff, white in the middle and transparent at the edge. Shared. */
export function radialGlow() {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glow = new THREE.CanvasTexture(c);
  return glow;
}

/**
 * Environment map for reflections: a tiny scene of neon panels around a dark room,
 * baked once with PMREM. Makes the wet road and the car paint pick up color.
 * @param {THREE.WebGLRenderer} renderer
 */
export function neonEnvironment(renderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x05030a);
  const panel = (/** @type {number} */ color, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(0x7a5cff, 10, 3, 0, 4, 8);
  panel(0xff2e88, -10, 4, 3, 3, 6);
  panel(0x3ef0ff, 0, 2, 10, 8, 2);
  panel(0xffb547, 2, 5, -10, 3, 3);
  panel(0x7a5cff, -6, 6, -8, 5, 2);
  panel(0x30204a, 0, 12, 0, 30, 30);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.03).texture;
  pm.dispose();
  return tex;
}

/** Deterministic pseudo-random in [0, 1) from two ints: the city looks the same every run. */
export const hash = (/** @type {number} */ x, /** @type {number} */ y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
