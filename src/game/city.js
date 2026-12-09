// @ts-check
import * as THREE from 'three';
import { signTexture } from './shops.js';
import { buildTunnels } from './tunnels.js';
import { buildLandmarks } from './landmarks.js';
import { buildPort } from './port.js';
import { buildLife } from './life.js';
import { S } from './space.js';
import { C } from './palette.js';
import { radialGlow, hash } from './textures.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND } from '../core/zone.js';
import { groundTextures, createWater } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildShops } from './shops.js';


export { hash };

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

/**
 * Builds the static city and returns an update function for what moves in it
 * (blinking beacons, flickering signs, water, air traffic).
 * @param {THREE.Scene} scene
 * @param {import('../core/zone.js').ZoneDef} def
 */
export function buildCity(scene, def) {
  const { grid } = def;
  const tile = grid.tile * S;
  const W = grid.cols * tile;
  const D = grid.rows * tile;

  const { map, roughnessMap } = groundTextures(def);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0.55, envMapIntensity: 1.6, color: new THREE.Color(1.7, 1.7, 1.9) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(W / 2, 0, D / 2);
  scene.add(ground);

  const water = createWater(scene, def, tile);
  const { beacons } = buildBuildings(scene, def, tile);
  const shops = buildShops(scene, def.shops, tile);
  const landmarks = buildLandmarks(scene, def.landmarks, tile);
  const port = buildPort(scene, def, tile);
  const life = buildLife(scene, def, tile);

  // Red aviation beacons on the antennas.
  const beaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2040, toneMapped: false }), Math.max(1, beacons.length));
  const tmp = new THREE.Matrix4();
  beacons.forEach((p, i) => beaconMesh.setMatrixAt(i, tmp.makeTranslation(p.x, p.y, p.z)));
  beaconMesh.count = beacons.length;
  scene.add(beaconMesh);

  buildTunnels(scene, def, tile);
  addExitSigns(scene, def, tile);
  addTrees(scene, def, tile);
  addBridgeRails(scene, def, tile);
  const skyline = addSkyline(scene, W, D);
  const traffic = addAirTraffic(scene, W, D);

  return {
    width: W,
    depth: D,
    /** Sky and far towers follow the time of day. @param {{ light: number, golden: number }} d */
    setDaylight(d) {
      skyline.sky.uniforms.light.value = d.light;
      skyline.sky.uniforms.golden.value = d.golden;
      skyline.towers.color.setHex(0x5a4a8a).lerp(DAY_TOWERS, d.light);
    },
    /** @param {number} dt @param {number} now */
    update(dt, now) {
      beaconMesh.visible = Math.sin(now * 3) > -0.2;
      shops.update(now);
      landmarks.update(now);
      port.update(now);
      life.update(dt, now);
      water.update(now);
      traffic(dt);
    },
  };
}

/**
 * Green motorway gantries over the east avenue, pointing the way out of town: the only
 * green signs in the city, so they stand out against the neon.
 * @param {THREE.Scene} scene @param {import('../core/zone.js').ZoneDef} def @param {number} tile
 */
function addExitSigns(scene, def, tile) {
  const ex = def.exit;
  if (!ex) return;
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.8, roughness: 0.4 });
  const x0 = ex.x0 * tile, x1 = (ex.x1 + 1) * tile;
  const texts = [['AUTOPISTA 26  ↑\nNORTE · BOSQUE', '#0f6b3c'], ['SALIDA  ↑\nPINE HOLLOW · CASCADE PASS', '#0f6b3c'], ['AUTOPISTA 26  ↑\n1 KM', '#0f6b3c']];
  [8, 22, 34].forEach((ty, i) => {
    const z = ty * tile;
    for (const x of [x0 - 0.3, x1 + 0.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 8, 0.4), steel);
      post.position.set(x, 4, z);
      scene.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 1, 0.5, 0.5), steel);
    beam.position.set((x0 + x1) / 2, 7.8, z);
    scene.add(beam);
    const [text, bg] = texts[i];
    const tex = signTexture(text, '#f2f4ef', { w: 640, h: 256, font: 'bold 64px sans-serif', bg, border: true });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.8), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.6 }));
    face.position.set((x0 + x1) / 2, 7.8 + 2.4, z + 0.3);
    scene.add(face);
  });
}

/**
 * Tech trees: a dark metal trunk that splits in two, crowned by glowing crystals.
 * Instanced, so hundreds of them cost three draw calls.
 */
function addTrees(/** @type {THREE.Scene} */ scene, /** @type {import('../core/zone.js').ZoneDef} */ def, /** @type {number} */ tile) {
  const { cols, rows } = def.grid;
  /** @type {{ x: number, z: number, s: number, c: number }[]} */
  const trees = [];
  const CROWNS = [0x3ef0ff, 0xff2e88, 0x8affc1, 0x7a5cff, 0xffb547];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const k = def.ground[y * cols + x];
      const p = k === GROUND.grass ? 0.22 : k === GROUND.yard ? 0.18 : k === GROUND.plaza ? 0.03 : 0;
      if (hash(x * 3, y * 5) >= p) continue;
      trees.push({
        x: (x + 0.2 + hash(x, y * 2) * 0.6) * tile,
        z: (y + 0.2 + hash(x * 2, y) * 0.6) * tile,
        s: (k === GROUND.yard ? 0.55 : 0.8) + hash(y, x) * 0.6,
        c: CROWNS[Math.floor(hash(x + 1, y + 7) * 5)],
      });
    }
  }
  const n = Math.max(1, trees.length);
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.22, 3, 6);
  trunkGeo.translate(0, 1.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x1b1d2a, metalness: 0.9, roughness: 0.35 }), n);
  const crownGeo = new THREE.IcosahedronGeometry(1.3, 0);
  crownGeo.translate(0, 3.6, 0);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x101018, emissive: 0xffffff, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.3, flatShading: true }), n);
  const haloGeo = new THREE.PlaneGeometry(5, 5);
  haloGeo.rotateX(-Math.PI / 2);
  const halos = new THREE.InstancedMesh(haloGeo, new THREE.MeshBasicMaterial({ map: radialGlow(), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  trees.forEach((t, i) => {
    q.setFromEuler(new THREE.Euler(0, hash(i, 3) * Math.PI, 0));
    const s = new THREE.Vector3(t.s, t.s * (0.8 + hash(i, 4) * 0.6), t.s);
    trunks.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, 0, t.z), q, s));
    crowns.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, 0, t.z), q, s));
    halos.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, 0.06, t.z), q, new THREE.Vector3(t.s, 1, t.s)));
    col.set(t.c);
    crowns.setColorAt(i, col.clone().multiplyScalar(0.45));
    halos.setColorAt(i, col);
  });
  trunks.count = crowns.count = halos.count = trees.length;
  // Emissive comes from the instance colour: tint the crown by multiplying it in.
  crowns.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor;');
  };
  scene.add(trunks, crowns, halos);
}

/** Railings with neon strips wherever a road runs along water: the bridge over the lake. */
function addBridgeRails(/** @type {THREE.Scene} */ scene, /** @type {import('../core/zone.js').ZoneDef} */ def, /** @type {number} */ tile) {
  const { cols, rows } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : def.ground[y * cols + x]);
  /** @type {THREE.BufferGeometry[]} */
  const rails = [];
  /** @type {THREE.BufferGeometry[]} */
  const strips = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (at(x, y) !== GROUND.road) continue;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (at(x + dx, y + dy) !== GROUND.water) continue;
        const cx = (x + 0.5 + dx * 0.48) * tile, cz = (y + 0.5 + dy * 0.48) * tile;
        const w = dx ? 0.2 : tile, d = dx ? tile : 0.2;
        const r = new THREE.BoxGeometry(w, 1.1, d);
        r.translate(cx, 0.55, cz);
        rails.push(r);
        const s = new THREE.BoxGeometry(dx ? 0.22 : tile, 0.08, dx ? tile : 0.22);
        s.translate(cx, 1.12, cz);
        strips.push(s);
      }
    }
  }
  if (!rails.length) return;
  scene.add(new THREE.Mesh(mergeGeometries(rails), new THREE.MeshStandardMaterial({ color: 0x20233a, metalness: 0.9, roughness: 0.3 })));
  scene.add(new THREE.Mesh(mergeGeometries(strips), new THREE.MeshBasicMaterial({ color: C.ghost, toneMapped: false })));
}

/** A ring of far-away towers outside the playable map, softened by fog. */
function addSkyline(/** @type {THREE.Scene} */ scene, /** @type {number} */ W, /** @type {number} */ D) {
  const n = 220;
  const tex = facadeTexture(99, ['#7a5cff', '#ff2e88', '#3ef0ff']);
  tex.repeat.set(3, 12);
  // No fog here: at this distance fog would erase them. Dim color fakes the haze instead.
  const towers = new THREE.MeshBasicMaterial({ color: 0x5a4a8a, map: tex, fog: false });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towers, n);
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

  // Sky dome: deep violet at the horizon fading to black at night, hazy blue by day,
  // and a pink-orange band at dawn and dusk.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { light: { value: 0 }, golden: { value: 0 } },
    vertexShader: 'varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vPos;
      uniform float light;
      uniform float golden;
      vec3 band(float h, vec3 horizon, vec3 mid, vec3 top) {
        return mix(mix(horizon, mid, smoothstep(0.0, 0.15, h)), top, smoothstep(0.15, 0.6, h));
      }
      void main(){
        float h = clamp(vPos.y, 0.0, 1.0);
        vec3 night = band(h, vec3(0.32, 0.08, 0.38), vec3(0.07, 0.03, 0.16), vec3(0.01, 0.0, 0.03));
        vec3 day = band(h, vec3(0.78, 0.72, 0.85), vec3(0.45, 0.58, 0.86), vec3(0.18, 0.34, 0.72));
        vec3 c = mix(night, day, light);
        c = mix(c, vec3(1.0, 0.45, 0.35), golden * 0.7 * (1.0 - smoothstep(0.0, 0.3, h)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.position.set(cx, 0, cz);
  scene.add(sky);
  return { sky: skyMat, towers };
}

const DAY_TOWERS = new THREE.Color(0x8a90b0);

/** Flying cars in lanes high above the streets: small lights that never stop. */
function addAirTraffic(/** @type {THREE.Scene} */ scene, /** @type {number} */ W, /** @type {number} */ D) {
  const n = 170;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.55, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), n);
  const cars = Array.from({ length: n }, (_, i) => {
    const alongX = i % 2 === 0;
    return {
      alongX,
      lane: hash(i, 1) * (alongX ? D : W),
      // Low lanes just over the rooftops of the blocks, high lanes between the towers.
      h: i % 3 === 0 ? 16 + Math.floor(hash(i, 2) * 3) * 4 : 30 + Math.floor(hash(i, 2) * 4) * 7,
      pos: hash(i, 3) * (alongX ? W : D),
      speed: (14 + hash(i, 4) * 18) * (hash(i, 5) > 0.5 ? 1 : -1),
    };
  });
  const col = new THREE.Color();
  cars.forEach((c, i) => mesh.setColorAt(i, col.set(c.speed > 0 ? (i % 5 === 0 ? 0x3ef0ff : 0xffffff) : i % 4 === 0 ? 0xffb547 : 0xff2e60)));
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
    /** @param {THREE.Vector3} center @param {number} dt @param {boolean} [covered] no rain under a roof */
    update(center, dt, covered = false) {
      rain.visible = !covered;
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
