// @ts-check
import * as THREE from 'three';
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
    new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0.7, envMapIntensity: 1.4 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(W / 2, 0, D / 2);
  scene.add(ground);

  const water = createWater(scene, def, tile);
  const { beacons } = buildBuildings(scene, def, tile);
  const shops = buildShops(scene, def.shops, tile);

  // Red aviation beacons on the antennas.
  const beaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2040, toneMapped: false }), Math.max(1, beacons.length));
  const tmp = new THREE.Matrix4();
  beacons.forEach((p, i) => beaconMesh.setMatrixAt(i, tmp.makeTranslation(p.x, p.y, p.z)));
  beaconMesh.count = beacons.length;
  scene.add(beaconMesh);

  addStreetLights(scene, def, tile);
  addTrees(scene, def, tile);
  addBridgeRails(scene, def, tile);
  addSkyline(scene, W, D);
  const traffic = addAirTraffic(scene, W, D);

  return {
    width: W,
    depth: D,
    /** @param {number} dt @param {number} now */
    update(dt, now) {
      beaconMesh.visible = Math.sin(now * 3) > -0.2;
      shops.update(now);
      water.update(now);
      traffic(dt);
    },
  };
}

/** Lamp posts on the sidewalks, leaning over the road, with a pool of light under each. */
function addStreetLights(/** @type {THREE.Scene} */ scene, /** @type {import('../core/zone.js').ZoneDef} */ def, /** @type {number} */ tile) {
  const { cols, rows } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= cols || y >= rows ? GROUND.building : def.ground[y * cols + x]);
  /** @type {{ x: number, z: number, dx: number, dz: number, color: number }[]} */
  const lamps = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (at(x, y) !== GROUND.sidewalk || (x + y) % 4 !== 0) continue;
      const color = hash(x, y) > 0.7 ? C.axiom : hash(x, y) > 0.35 ? C.ghost : C.amber;
      for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (at(x + dx, y + dz) !== GROUND.road) continue;
        lamps.push({ x: (x + 0.5 + dx * 0.35) * tile, z: (y + 0.5 + dz * 0.35) * tile, dx, dz, color });
        break;
      }
    }
  }
  const n = Math.max(1, lamps.length);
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
  const one = new THREE.Vector3(1, 1, 1);
  lamps.forEach((l, i) => {
    const rot = q.setFromEuler(new THREE.Euler(0, Math.atan2(-l.dz, l.dx), 0));
    poles.setMatrixAt(i, m.compose(new THREE.Vector3(l.x, 2.5, l.z), rot, one));
    heads.setMatrixAt(i, m.compose(new THREE.Vector3(l.x + l.dx * 0.6, 5, l.z + l.dz * 0.6), rot, one));
    pools.setMatrixAt(i, m.compose(new THREE.Vector3(l.x + l.dx * 2.5, 0.04, l.z + l.dz * 2.5), flat, one));
    col.set(l.color);
    heads.setColorAt(i, col);
    pools.setColorAt(i, col);
  });
  poles.count = heads.count = pools.count = lamps.length;
  scene.add(poles, heads, pools);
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
