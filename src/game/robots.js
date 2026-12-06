// @ts-check
import * as THREE from 'three';
import { hash } from './textures.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Robot citizens. Every one is built from a seed: body shape, size, colour,
 * head, eyes and an extra (antenna, chimney, umbrella...) so a crowd never repeats.
 * About 1.6 units tall on average (the car is 4.4 long).
 */
const PAINTS = [0xd9dde8, 0xffb547, 0x3ef0ff, 0xff6aa8, 0x7a5cff, 0x8affc1, 0xff5a3c, 0x2a2e44, 0xf2e85a];
const EYES = [0x3ef0ff, 0xff2e88, 0xffb547, 0x9dff6a, 0xffffff];

/**
 * Bakes a group of simple meshes into two: one lit (standard material) and one
 * glowing (eyes, lights), with the colours stored per vertex. A crowd of forty
 * robots goes from ~600 draw calls to 80.
 * @param {THREE.Group} group
 */
export function bake(group) {
  group.updateMatrixWorld(true);
  /** @type {THREE.BufferGeometry[]} */
  const lit = [];
  /** @type {THREE.BufferGeometry[]} */
  const glow = [];
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = /** @type {THREE.MeshStandardMaterial | THREE.MeshBasicMaterial} */ (o.material);
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const n = geo.getAttribute('position').count;
    const c = mat.color;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (mat instanceof THREE.MeshBasicMaterial ? glow : lit).push(geo);
  });
  const out = new THREE.Group();
  if (lit.length) out.add(new THREE.Mesh(mergeGeometries(lit), LIT));
  if (glow.length) out.add(new THREE.Mesh(mergeGeometries(glow), GLOW));
  return out;
}
const LIT = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.4, side: THREE.DoubleSide });
// Robots glow faintly in their own paint colour, so the crowd reads at night.
LIT.onBeforeCompile = (/** @type {{ fragmentShader: string }} */ shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + vColor * 0.35;');
};
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** A robot ready to place in the world: built from the seed, then baked. @param {number} seed */
export function createRobot(seed) {
  const g = createRobotMesh(seed);
  const s = g.scale.x;
  g.scale.setScalar(1);
  const out = bake(g);
  out.scale.setScalar(s);
  return out;
}

/** @param {number} seed */
export function createRobotMesh(seed) {
  const r = (/** @type {number} */ k) => hash(seed, k);
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: PAINTS[Math.floor(r(1) * PAINTS.length)], metalness: 0.6, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171f, metalness: 0.7, roughness: 0.5 });
  const eyeColor = EYES[Math.floor(r(2) * EYES.length)];
  const eye = new THREE.MeshBasicMaterial({ color: eyeColor, toneMapped: false });

  const type = Math.floor(r(3) * 5); // 0 tall, 1 fat, 2 small, 3 wheel, 4 tv-head
  // A touch bigger than life: from a chase camera, life-size robots are specks.
  const scale = [1.15, 1.0, 0.65, 0.9, 1.0][type] * (0.9 + r(4) * 0.25) * 1.35;
  let top = 0;
  if (type === 3) {
    // Rolls on one wheel.
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.08, 8, 16), dark);
    wheel.position.y = 0.3;
    g.add(wheel);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 10), paint);
    body.position.y = 0.95;
    body.rotation.x = Math.PI;
    g.add(body);
    top = 1.4;
  } else {
    const legH = type === 0 ? 0.8 : type === 2 ? 0.3 : 0.5;
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, legH, 6), dark);
      leg.position.set(0, legH / 2, side * 0.14);
      g.add(leg);
    }
    const body = type === 1
      ? new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), paint)
      : new THREE.Mesh(new THREE.CapsuleGeometry(0.22, type === 0 ? 0.6 : 0.35, 4, 10), paint);
    const bh = type === 1 ? 0.5 : type === 0 ? 0.52 : 0.4;
    body.position.y = legH + bh;
    if (type === 1) body.scale.set(1, 0.85, 1.1);
    g.add(body);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.55, 6), dark);
      arm.position.set(0, legH + bh, side * (type === 1 ? 0.55 : 0.3));
      arm.rotation.x = side * 0.25;
      g.add(arm);
    }
    top = legH + bh * 2;
  }

  // Head.
  if (type === 4) {
    const tv = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.32, 0.5), dark);
    tv.position.y = top + 0.16;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.24), eye);
    screen.position.set(0.21, top + 0.16, 0);
    screen.rotation.y = Math.PI / 2;
    g.add(tv, screen);
    top += 0.32;
  } else {
    const head = r(5) > 0.5 ? new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), paint) : new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.34), paint);
    head.position.y = top + 0.18;
    g.add(head);
    // One big eye or two small ones, facing +x (forward).
    if (r(6) > 0.5) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eye);
      e.position.set(0.17, top + 0.2, 0);
      g.add(e);
    } else {
      for (const side of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), eye);
        e.position.set(0.17, top + 0.2, side * 0.08);
        g.add(e);
      }
    }
    top += 0.36;
  }

  // One extra.
  const extra = Math.floor(r(7) * 5);
  if (extra === 0) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 4), dark);
    ant.position.y = top + 0.2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), eye);
    tip.position.y = top + 0.42;
    g.add(ant, tip);
  } else if (extra === 1) {
    // Umbrella: it's always raining here.
    const umb = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.25, 10, 1, true), new THREE.MeshStandardMaterial({ color: PAINTS[Math.floor(r(8) * PAINTS.length)], side: THREE.DoubleSide, roughness: 0.5 }));
    umb.position.y = top + 0.35;
    g.add(umb);
  } else if (extra === 2) {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.25, 10), dark);
    hat.position.y = top + 0.1;
    g.add(hat);
  } else if (extra === 3) {
    // Exhaust pipe on the back, puffing.
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 6), dark);
    pipe.position.set(-0.25, top - 0.2, 0.1);
    g.add(pipe);
  } else {
    // Glowing visor stripe.
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.36), eye);
    visor.position.set(0.18, top - 0.25, 0);
    g.add(visor);
  }
  g.scale.setScalar(scale);
  return g;
}
