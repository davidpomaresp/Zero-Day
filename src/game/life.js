// @ts-check
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND } from '../core/zone.js';
import { createRobot } from './robots.js';
import { radialGlow } from './textures.js';
import { C } from './palette.js';

/**
 * Things that make the city feel alive but don't take part in the chase:
 * an elevated train looping round the centre, a hologram koi swimming over the
 * plaza, a giant hologram dancer on top of the club, and robots dancing in the plaza.
 * @param {THREE.Scene} scene
 * @param {import('../core/zone.js').ZoneDef} def
 * @param {number} tile
 * @returns {{ update(dt: number, now: number): void }}
 */
export function buildLife(scene, def, tile) {
  const { cols } = def.grid;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => def.ground[Math.floor(y) * cols + Math.floor(x)];
  /** @type {((dt: number, now: number) => void)[]} */
  const anims = [];

  // ── Elevated train ─────────────────────────────────────────────────────
  // A loop over the pavements around the cross of avenues, so its pillars never stand in the road.
  const loop = [[43.5, 35.5], [90.5, 35.5], [90.5, 68.5], [43.5, 68.5]].map(([x, y]) => new THREE.Vector3(x * tile, 0, y * tile));
  const H = 13;
  /** @type {THREE.BufferGeometry[]} */
  const concrete = [];
  /** @type {THREE.BufferGeometry[]} */
  const rail = [];
  let length = 0;
  const legs = loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length];
    const len = a.distanceTo(b);
    length += len;
    return { a, b, len };
  });
  for (const { a, b, len } of legs) {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const alongX = Math.abs(b.x - a.x) > 1;
    concrete.push(new THREE.BoxGeometry(alongX ? len + 3 : 3, 1.2, alongX ? 3 : len + 3).translate(mid.x, H - 0.6, mid.z));
    rail.push(new THREE.BoxGeometry(alongX ? len : 0.15, 0.12, alongX ? 0.15 : len).translate(mid.x + (alongX ? 0 : 1.45), H - 0.9, mid.z + (alongX ? 1.45 : 0)));
    rail.push(new THREE.BoxGeometry(alongX ? len : 0.15, 0.12, alongX ? 0.15 : len).translate(mid.x - (alongX ? 0 : 1.45), H - 0.9, mid.z - (alongX ? 1.45 : 0)));
    // Pillars every few tiles, only where they stand on pavement, grass or plaza.
    for (let t = 0; t <= len; t += tile * 4) {
      const p = a.clone().lerp(b, t / len);
      const k = at(p.x / tile, p.z / tile);
      if (k !== GROUND.sidewalk && k !== GROUND.plaza && k !== GROUND.grass) continue;
      concrete.push(new THREE.CylinderGeometry(0.7, 0.9, H - 1.2, 8).translate(p.x, (H - 1.2) / 2, p.z));
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(concrete.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: 0x3a3e4c, roughness: 0.8, metalness: 0.2 })));
  scene.add(new THREE.Mesh(mergeGeometries(rail), new THREE.MeshBasicMaterial({ color: C.ghost, toneMapped: false })));

  /** Point on the loop at distance s, and the heading there. @param {number} s */
  const along = (s) => {
    s = ((s % length) + length) % length;
    for (const leg of legs) {
      if (s <= leg.len) return { p: leg.a.clone().lerp(leg.b, s / leg.len), yaw: Math.atan2(-(leg.b.z - leg.a.z), leg.b.x - leg.a.x) };
      s -= leg.len;
    }
    return { p: loop[0].clone(), yaw: 0 };
  };
  const carGeo = new THREE.BoxGeometry(9, 2.6, 2.6);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, metalness: 0.6, roughness: 0.3, emissive: 0x20242e });
  const winGeo = new THREE.BoxGeometry(8, 0.8, 2.65);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
  const stripeGeo = new THREE.BoxGeometry(9.05, 0.2, 2.68);
  const stripeMat = new THREE.MeshBasicMaterial({ color: C.axiom, toneMapped: false });
  for (const [start, speed] of [[0, 22], [length / 2, 22]]) {
    /** @type {THREE.Group[]} */
    const cars = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.y = 0.4;
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.y = -0.9;
      g.add(new THREE.Mesh(carGeo, bodyMat), win, stripe);
      scene.add(g);
      cars.push(g);
    }
    let s = start;
    anims.push((dt) => {
      s += speed * dt;
      cars.forEach((g, i) => {
        const { p, yaw } = along(s - i * 9.6);
        g.position.set(p.x, H + 1.4, p.z);
        g.rotation.y = yaw;
      });
    });
  }

  // ── Hologram koi over the central plaza ───────────────────────────────
  const plaza = { x: 66 * tile, z: 51 * tile };
  const holo = new THREE.MeshBasicMaterial({ color: 0xff7a3a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const koi = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), holo);
  body.scale.set(6, 2, 2.4);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(2, 4, 4), holo);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -7.5;
  tail.scale.set(1, 1, 0.3);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3, 4), holo);
  fin.position.set(0, 2, 0);
  fin.scale.set(1, 1, 0.2);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), eyeMat);
    e.position.set(4.6, 0.5, s * 1.4);
    koi.add(e);
  }
  koi.add(body, tail, fin);
  scene.add(koi);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(3, 6, 30, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff9a5a, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  beam.position.set(plaza.x, 15, plaza.z);
  scene.add(beam);
  anims.push((dt, now) => {
    const a = now * 0.35;
    koi.position.set(plaza.x + Math.cos(a) * 14, 24 + Math.sin(now * 0.8) * 2, plaza.z + Math.sin(a) * 14);
    koi.rotation.y = -a - Math.PI / 2;
    tail.rotation.y = Math.sin(now * 5) * 0.5;
    holo.opacity = 0.45 + Math.sin(now * 13) * 0.05 + (Math.random() < 0.02 ? -0.3 : 0); // flicker
  });

  // ── Hologram dancer on the club roof ─────────────────────────────────
  const club = def.shops.find((s) => s.kind === 'club');
  if (club) {
    const dancer = new THREE.Group();
    const pink = new THREE.MeshBasicMaterial({ color: C.axiom, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(1.2, 3, 4, 10), pink);
    torso.position.y = 6;
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), pink);
    head.position.y = 9.4;
    /** @type {THREE.Group[]} */
    const limbs = [];
    for (const [x, y, len] of [[-1.6, 7.6, 4], [1.6, 7.6, 4], [-0.7, 3.6, 4.5], [0.7, 3.6, 4.5]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, len, 4, 8), pink);
      limb.position.y = -len / 2;
      pivot.add(limb);
      dancer.add(pivot);
      limbs.push(pivot);
    }
    dancer.add(torso, head);
    dancer.scale.setScalar(1.3);
    dancer.position.set(((club.x0 + club.x1 + 1) / 2) * tile, 12, ((club.y0 + club.y1 + 1) / 2) * tile);
    scene.add(dancer);
    anims.push((dt, now) => {
      const beat = now * 4;
      limbs[0].rotation.z = -2.2 + Math.sin(beat) * 0.8;
      limbs[1].rotation.z = 2.2 + Math.sin(beat + Math.PI) * 0.8;
      limbs[2].rotation.z = Math.sin(beat) * 0.4;
      limbs[3].rotation.z = -Math.sin(beat) * 0.4;
      dancer.rotation.y = Math.sin(now * 0.7) * 1.2;
      torso.position.y = 6 + Math.abs(Math.sin(beat)) * 0.4;
      head.position.y = 9.4 + Math.abs(Math.sin(beat)) * 0.4;
      pink.color.setHSL((now * 0.08) % 1, 1, 0.6);
    });
  }

  // ── A crowd dancing in the plaza, round a speaker stack ──────────────
  const sx = 60 * tile, sz = 47 * tile;
  const speakers = new THREE.Group();
  speakers.add(new THREE.Mesh(new THREE.BoxGeometry(2, 3.5, 2), new THREE.MeshStandardMaterial({ color: 0x15151e, metalness: 0.5 })));
  const cone = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), new THREE.MeshBasicMaterial({ color: C.ghost, toneMapped: false }));
  cone.position.set(0, 0.6, 1.01);
  speakers.add(cone);
  speakers.position.set(sx, 1.75, sz);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: C.violet, map: radialGlow(), transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  floor.position.set(sx, 0.07, sz);
  scene.add(speakers, floor);
  /** @type {THREE.Group[]} */
  const crowd = [];
  for (let i = 0; i < 12; i++) {
    const r = createRobot(9000 + i * 37);
    const a = (i / 12) * Math.PI * 2;
    const d = 3.5 + (i % 3) * 1.6;
    r.position.set(sx + Math.cos(a) * d, 0, sz + Math.sin(a) * d);
    r.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI;
    scene.add(r);
    crowd.push(r);
  }
  anims.push((dt, now) => {
    const beat = now * 4.2;
    crowd.forEach((r, i) => {
      r.position.y = Math.max(0, Math.sin(beat + i * 0.9)) * 0.6;
      r.rotation.z = Math.sin(beat * 0.5 + i) * 0.15;
    });
    cone.scale.setScalar(1 + Math.max(0, Math.sin(beat)) * 0.25);
    /** @type {THREE.MeshBasicMaterial} */ (floor.material).color.setHSL((now * 0.15) % 1, 1, 0.5);
  });

  return {
    update(dt, now) {
      for (const a of anims) a(dt, now);
    },
  };
}
