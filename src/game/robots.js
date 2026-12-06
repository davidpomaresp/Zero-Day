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

  // 0 tall, 1 fat, 2 small, 3 wheel, 4 tv-head, 5 spider, 6 hover orb, 7 tank, 8 stilts, 9 dog
  const type = Math.floor(r(3) * 10);
  // A touch bigger than life: from a chase camera, life-size robots are specks.
  const scale = [1.15, 1.0, 0.65, 0.9, 1.0, 0.9, 0.85, 1.0, 1.0, 0.9][type] * (0.9 + r(4) * 0.25) * 1.35;
  /** @param {THREE.BufferGeometry} geo @param {THREE.Material} mat @param {number} x @param {number} y @param {number} z */
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  let top = 0;
  if (type === 5) {
    // Spider: a dome on four bent legs.
    for (const [lx, lz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const up = add(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 5), dark, lx * 0.22, 0.55, lz * 0.22);
      up.rotation.set(lz * 0.7, 0, -lx * 0.7);
      add(new THREE.CylinderGeometry(0.035, 0.02, 0.6, 5), dark, lx * 0.42, 0.3, lz * 0.42);
    }
    add(new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), paint, 0, 0.62, 0);
    add(new THREE.CylinderGeometry(0.38, 0.32, 0.12, 14), dark, 0, 0.58, 0);
    for (const z of [-0.12, 0, 0.12]) add(new THREE.SphereGeometry(0.05, 6, 5), eye, 0.33, 0.75, z);
    g.scale.setScalar(scale);
    return g;
  }
  if (type === 6) {
    // Hover orb: no legs at all, a glowing ring keeps it up.
    add(new THREE.SphereGeometry(0.4, 16, 12), paint, 0, 1.1, 0);
    const ring = add(new THREE.TorusGeometry(0.5, 0.05, 6, 24), eye, 0, 0.95, 0);
    ring.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.06, 0.12, 0.5), eye, 0.38, 1.18, 0);
    add(new THREE.ConeGeometry(0.15, 0.3, 8), dark, 0, 0.6, 0).rotation.x = Math.PI;
    g.scale.setScalar(scale);
    return g;
  }
  if (type === 7) {
    // Tank: a boxy body on two treads, claw arms in front.
    for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.8, 0.25, 0.18), dark, 0, 0.13, side * 0.28);
    add(new THREE.BoxGeometry(0.6, 0.55, 0.45), paint, 0, 0.55, 0);
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.4, 0.06, 0.06), dark, 0.4, 0.6, side * 0.2);
      add(new THREE.BoxGeometry(0.06, 0.16, 0.12), dark, 0.6, 0.58, side * 0.2);
    }
    top = 0.83;
  } else if (type === 8) {
    // Stilts: very long thin legs and a tiny body up high.
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.03, 0.05, 1.6, 5), dark, 0, 0.8, side * 0.12);
    add(new THREE.BoxGeometry(0.3, 0.35, 0.36), paint, 0, 1.78, 0);
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5), dark, 0, 1.5, side * 0.22);
    top = 1.96;
  } else if (type === 9) {
    // Robot dog: four legs, a long body, a wagging antenna tail.
    for (const [lx, lz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.CylinderGeometry(0.04, 0.05, 0.35, 5), dark, lx * 0.25, 0.18, lz * 0.12);
    add(new THREE.BoxGeometry(0.7, 0.22, 0.28), paint, 0, 0.45, 0);
    add(new THREE.BoxGeometry(0.28, 0.22, 0.24), paint, 0.42, 0.6, 0);
    for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.04, 6, 5), eye, 0.57, 0.64, side * 0.07);
    for (const side of [-1, 1]) add(new THREE.ConeGeometry(0.05, 0.14, 4), dark, 0.38, 0.78, side * 0.08);
    add(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 4), dark, -0.42, 0.62, 0).rotation.z = 0.7;
    add(new THREE.SphereGeometry(0.04, 6, 5), eye, -0.55, 0.75, 0);
    g.scale.setScalar(scale * 0.9);
    return g;
  } else if (type === 3) {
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
  const extra = Math.floor(r(7) * 9);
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
  } else if (extra === 4) {
    // Glowing visor stripe.
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.36), eye);
    visor.position.set(0.18, top - 0.25, 0);
    g.add(visor);
  } else if (extra === 5) {
    // Neon headphones.
    const band = add(new THREE.TorusGeometry(0.2, 0.025, 4, 12, Math.PI), eye, 0, top - 0.15, 0);
    band.rotation.y = Math.PI / 2;
    for (const side of [-1, 1]) add(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), dark, 0, top - 0.2, side * 0.2).rotation.x = Math.PI / 2;
  } else if (extra === 6) {
    // Backpack with a little solar panel.
    add(new THREE.BoxGeometry(0.18, 0.35, 0.3), dark, -0.3, top - 0.6, 0);
    add(new THREE.BoxGeometry(0.02, 0.2, 0.3), eye, -0.4, top - 0.55, 0);
  } else if (extra === 7) {
    // Shopping bag in one hand.
    add(new THREE.BoxGeometry(0.22, 0.25, 0.12), new THREE.MeshStandardMaterial({ color: PAINTS[Math.floor(r(9) * PAINTS.length)] }), 0.05, top * 0.45, 0.4);
  } else {
    // Cat ears, because why not.
    for (const side of [-1, 1]) add(new THREE.ConeGeometry(0.07, 0.16, 4), paint, 0, top + 0.02, side * 0.1);
  }
  g.scale.setScalar(scale);
  return g;
}
