// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Pacific Northwest trees, low-poly but not lollipops: Douglas firs with ragged tiers
 * that droop at the tips, broader red cedars, and round bigleaf maples by the water.
 * Each is one geometry with colours per vertex, drawn thousands of times as instances.
 */

/** @param {THREE.BufferGeometry} geo @param {(y: number, x: number, z: number) => THREE.Color} color */
function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = color(p.getY(i), p.getX(i), p.getZ(i));
    c.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Tiny deterministic random for shaping. @param {number} seed */
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const BARK = new THREE.Color(0x3d2b20);

/**
 * Douglas fir, 1 unit tall (scale it). Tiers of jagged cones, each tip pulled down
 * a little so the silhouette reads as branches, not a party hat.
 * @param {number} seed
 */
export function firGeometry(seed = 1) {
  const r = rng(seed * 97 + 13);
  const parts = [paint(new THREE.CylinderGeometry(0.012, 0.025, 0.35, 5).translate(0, 0.175, 0), () => BARK)];
  const tiers = 7;
  const dark = new THREE.Color(0x14281a), mid = new THREE.Color(0x1d3a24), tip = new THREE.Color(0x335c34);
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y0 = 0.14 + t * 0.7;
    const rad = 0.2 * (1 - t * 0.82) + 0.02;
    const h = 0.26 * (1 - t * 0.45);
    const cone = new THREE.ConeGeometry(rad, h, 9, 2, true);
    // Ragged rim: push every other rim vertex in or out, and droop it.
    const pos = cone.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      if (y < -h / 2 + 0.001) {
        const k = 0.75 + r() * 0.5;
        pos.setX(v, pos.getX(v) * k);
        pos.setZ(v, pos.getZ(v) * k);
        pos.setY(v, y - r() * 0.04);
      }
    }
    cone.rotateY(r() * Math.PI);
    cone.translate((r() - 0.5) * 0.015, y0 + h / 2, (r() - 0.5) * 0.015);
    parts.push(paint(cone, (y) => {
      const u = (y - y0) / h;
      return dark.clone().lerp(mid, Math.min(1, u * 1.4)).lerp(tip, Math.max(0, 0.5 - u) * (0.6 + t * 0.6));
    }));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

/** Western red cedar: fuller, softer, drooping skirts, a warmer green. @param {number} seed */
export function cedarGeometry(seed = 1) {
  const r = rng(seed * 131 + 7);
  const parts = [paint(new THREE.CylinderGeometry(0.018, 0.035, 0.3, 6).translate(0, 0.15, 0), () => BARK)];
  const base = new THREE.Color(0x1d3520), light = new THREE.Color(0x3a6232);
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const rad = 0.26 * (1 - t * 0.75);
    const h = 0.3;
    const g = new THREE.ConeGeometry(rad, h, 10, 3, true);
    const pos = g.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      if (y < -h / 2 + 0.001) pos.setY(v, y - 0.03 - r() * 0.05);
    }
    g.translate(0, 0.12 + t * 0.58 + h / 2, 0);
    parts.push(paint(g, (y) => base.clone().lerp(light, Math.min(1, Math.max(0, (y - 0.1) * 0.9)) * 0.7)));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

/** Bigleaf maple / alder: a few lumpy blobs on a trunk, lighter green. @param {number} seed */
export function mapleGeometry(seed = 1) {
  const r = rng(seed * 53 + 3);
  const parts = [paint(new THREE.CylinderGeometry(0.025, 0.04, 0.45, 6).translate(0, 0.225, 0), () => new THREE.Color(0x4a4038))];
  const leaf = new THREE.Color(0x3d6428), sun = new THREE.Color(0x628a3a);
  for (let i = 0; i < 6; i++) {
    const b = new THREE.IcosahedronGeometry(0.16 + r() * 0.08, 1);
    const pos = b.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const k = 0.85 + r() * 0.3;
      pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k * 0.85, pos.getZ(v) * k);
    }
    b.translate((r() - 0.5) * 0.3, 0.5 + r() * 0.25, (r() - 0.5) * 0.3);
    parts.push(paint(b, (y) => leaf.clone().lerp(sun, Math.max(0, Math.min(1, (y - 0.45) * 2.5)))));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

/** Sword fern / salal clump: low spiky fan. */
export function fernGeometry() {
  const parts = [];
  const c = new THREE.Color(0x3c6b2c), d = new THREE.Color(0x24461d);
  for (let i = 0; i < 7; i++) {
    const blade = new THREE.ConeGeometry(0.05, 0.6, 3, 1).translate(0, 0.3, 0);
    blade.rotateZ(0.9);
    blade.rotateY((i / 7) * Math.PI * 2);
    parts.push(paint(blade, (y) => d.clone().lerp(c, Math.min(1, y * 3))));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

/** A mossy boulder. @param {number} seed */
export function rockGeometry(seed = 1) {
  const r = rng(seed * 71 + 5);
  const g = new THREE.DodecahedronGeometry(0.5, 1);
  const pos = g.getAttribute('position');
  for (let v = 0; v < pos.count; v++) {
    const k = 0.8 + r() * 0.35;
    pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k * 0.7, pos.getZ(v) * k);
  }
  const stone = new THREE.Color(0x5b5e5a), moss = new THREE.Color(0x4a6a2e);
  const out = paint(g, (y) => stone.clone().lerp(moss, Math.max(0, Math.min(1, y * 2.2 + 0.2))));
  out.computeVertexNormals();
  return out;
}

/** Salal / Oregon grape: a low, lumpy mound of dark glossy leaves, no trunk. @param {number} seed */
export function bushGeometry(seed = 1) {
  const r = rng(seed * 29 + 11);
  const parts = [];
  const dark = new THREE.Color(0x1f3d1c), light = new THREE.Color(0x3f6a2c);
  for (let i = 0; i < 5; i++) {
    const b = new THREE.IcosahedronGeometry(0.28 + r() * 0.12, 1);
    const pos = b.getAttribute('position');
    for (let v = 0; v < pos.count; v++) {
      const k = 0.8 + r() * 0.35;
      pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k * 0.7, pos.getZ(v) * k);
    }
    b.translate((r() - 0.5) * 0.5, 0.12 + r() * 0.1, (r() - 0.5) * 0.5);
    parts.push(paint(b, (y) => dark.clone().lerp(light, Math.max(0, Math.min(1, y * 2.5)))));
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}
