// @ts-check
import * as THREE from 'three';

const NIGHT = { fog: new THREE.Color(0x1c1236), hemiSky: new THREE.Color(0x7a70ff), hemiGround: new THREE.Color(0x1a1428), sun: new THREE.Color(0x9fb4ff) };
const DAY = { fog: new THREE.Color(0x8f9bbd), hemiSky: new THREE.Color(0xcfe0ff), hemiGround: new THREE.Color(0x3a3440), sun: new THREE.Color(0xfff1dc) };
const CONCRETE = new THREE.Color(0x6a7088);
const GOLD = new THREE.Color(0xff8a5c);

/**
 * Turns a 0..1 daylight value into the whole scene's look: fog, ambient, sun and bloom.
 * Signs and windows dim by day, so the city reads as asleep, not broken.
 * @param {THREE.Scene} scene
 * @param {{ hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight, bloom: { strength: number }, city: { setDaylight(d: { light: number, golden: number }): void } }} parts
 */
export function createSky(scene, { hemi, sun, bloom, city }) {
  // Remember every glowing surface as it was built, to scale from that each frame.
  /** @type {{ m: THREE.MeshStandardMaterial, base: number, color: THREE.Color, metal: number }[]} */
  const glowing = [];
  /** Additive light pools on the ground: they vanish in sunlight. @type {{ m: THREE.Material, base: number }[]} */
  const pools = [];
  const seen = new Set();
  scene.traverse((o) => {
    const mats = /** @type {any} */ (o).material;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (m.isMeshStandardMaterial && m.emissiveIntensity > 0) glowing.push({ m, base: m.emissiveIntensity, color: m.color.clone(), metal: m.metalness });
      else if (m.blending === THREE.AdditiveBlending) pools.push({ m, base: m.opacity });
    }
  });
  const fog = /** @type {THREE.FogExp2} */ (scene.fog);
  const bg = /** @type {THREE.Color} */ (scene.background);
  let last = -1;

  return {
    /** Forget the last look, so the next set() redoes everything (after the highway changed the bloom). */
    reset() {
      last = -1;
    },
    /** @param {{ light: number, golden: number }} d */
    set(d) {
      // Nothing to redo through the long night.
      const key = 1 + Math.round(d.light * 200) + Math.round(d.golden * 200) * 1000;
      if (key === last) return;
      last = key;
      const k = d.light;
      fog.color.copy(NIGHT.fog).lerp(DAY.fog, k).lerp(GOLD, d.golden * 0.35);
      fog.density = 0.009 - 0.003 * k;
      bg.copy(fog.color);
      hemi.color.copy(NIGHT.hemiSky).lerp(DAY.hemiSky, k);
      hemi.groundColor.copy(NIGHT.hemiGround).lerp(DAY.hemiGround, k);
      hemi.intensity = 1.2 + 2 * k;
      // Most surfaces are dark metal: by day the reflected sky does most of the lighting.
      scene.environmentIntensity = 1.7 + 4.3 * k;
      sun.color.copy(NIGHT.sun).lerp(DAY.sun, k).lerp(GOLD, d.golden * 0.6);
      sun.intensity = 0.8 + 3.2 * k;
      // Low sun from the east at dawn, high at noon.
      sun.position.set(-1, 0.4 + 2 * k, -1);
      bloom.strength = 0.7 - 0.45 * k;
      for (const g of glowing) {
        g.m.emissiveIntensity = g.base * (1 - 0.65 * k);
        // Dark glass and concrete show their real color in daylight.
        g.m.color.copy(g.color).lerp(CONCRETE, 0.22 + 0.33 * k);
        g.m.metalness = g.metal * (0.75 - 0.4 * k);
      }
      for (const p of pools) p.m.opacity = p.base * (1 - 0.75 * k);
      city.setDaylight(d);
    },
  };
}
