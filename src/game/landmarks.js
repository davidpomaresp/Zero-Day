// @ts-check
import * as THREE from 'three';
import { radialGlow } from './textures.js';
import { signTexture } from './shops.js';
import { C } from './palette.js';

/** @typedef {import('../core/zone.js').Shop} Landmark */

const neon = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const std = (/** @type {number} */ color, metalness = 0.3, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness, roughness });

/** Rows of windows as an emissive map, tiled at about one window per 2 units. */
function windows(/** @type {string[]} */ colors, fill = 0.6, cols = 8, rows = 8, seed = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cw = 128 / cols, ch = 128 / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (r() > fill) continue;
      g.globalAlpha = 0.5 + r() * 0.5;
      g.fillStyle = colors[Math.floor(r() * colors.length)];
      g.fillRect(x * cw + cw * 0.15, y * ch + ch * 0.2, cw * 0.7, ch * 0.55);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A box whose four sides show windows; roof and floor plain. */
function tower(/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {number} */ color, /** @type {THREE.Texture} */ tex, glow = 1.4, metal = 0.6) {
  const side = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex.clone(), emissiveIntensity: glow });
  const sideZ = side.clone();
  sideZ.emissiveMap = tex.clone();
  /** @type {THREE.Texture} */ (side.emissiveMap).repeat.set(d / 16, h / 16);
  /** @type {THREE.Texture} */ (sideZ.emissiveMap).repeat.set(w / 16, h / 16);
  /** @type {THREE.Texture} */ (side.emissiveMap).needsUpdate = true;
  /** @type {THREE.Texture} */ (sideZ.emissiveMap).needsUpdate = true;
  const roof = std(color, metal, 0.5);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, roof, roof, sideZ, sideZ]);
  m.position.y = h / 2;
  return m;
}

const box = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {THREE.Material} */ mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

/** Text sign facing +z. */
const sign = (/** @type {string} */ text, /** @type {string} */ color, /** @type {number} */ w, /** @type {number} */ h, x = 0, y = 0, z = 0, opts = {}) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: signTexture(text, color, opts), toneMapped: false }));
  m.position.set(x, y, z);
  return m;
};

const pool = (/** @type {number} */ color, /** @type {number} */ w, /** @type {number} */ d, x = 0, z = 0, opacity = 0.5) => {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, map: radialGlow(), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  m.position.set(x, 0.06, z);
  return m;
};

/**
 * Landmarks: the hospital, AXIOM's police HQ, a hotel, a cinema, a supermarket,
 * a gym, a temple and a charging station. Each one is modelled in a local frame
 * (x along its front, +z out to the street it faces, origin at the middle of its lot)
 * and then turned to face that street.
 * @param {THREE.Scene} scene
 * @param {Landmark[]} landmarks
 * @param {number} tile
 * @returns {{ update(now: number): void }}
 */
export function buildLandmarks(scene, landmarks, tile) {
  /** @type {((now: number) => void)[]} */
  const anims = [];

  for (const l of landmarks) {
    const g = new THREE.Group();
    // Inside the lot's ring of sidewalk.
    const x0 = (l.x0 + 1) * tile, x1 = l.x1 * tile, z0 = (l.y0 + 1) * tile, z1 = l.y1 * tile;
    const alongX = l.facing === 'north' || l.facing === 'south';
    const W = alongX ? x1 - x0 : z1 - z0; // width of the front
    const D = alongX ? z1 - z0 : x1 - x0; // depth from the front to the back
    const tilesDeep = Math.round(D / tile);
    g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.rotation.y = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[l.facing];
    const front = D / 2;

    if (l.kind === 'hospital') {
      const h = 22;
      g.add(tower(W, h, D, 0xc8d4de, windows(['#bff6ff', '#9fe8ff', '#6ac8ff'], 0.55, 8, 10, 3), 0.45, 0.15));
      // Lower wing with the A&E entrance and its canopy.
      g.add(box(W * 0.6, 0.35, 4, std(0xe8eef4, 0.2), 0, 4, front + 2));
      g.add(box(W * 0.6, 0.12, 0.12, neon(0x3ef0ff), 0, 3.8, front + 4));
      for (const s of [-1, 1]) g.add(box(0.3, 4, 0.3, std(0x9aa4b0), s * W * 0.28, 2, front + 3.8));
      g.add(sign('URGENCIAS', '#ff3344', 10, 1.6, 0, 5.2, front + 4.05, { w: 512, h: 96, font: 'bold 64px sans-serif' }));
      // Big red cross on the roof edge, lit from inside.
      const cross = new THREE.Group();
      cross.add(box(5, 1.5, 0.4, neon(0xff2a3a)), box(1.5, 5, 0.4, neon(0xff2a3a)));
      cross.position.set(0, h + 3.5, front - 1);
      g.add(cross, box(6, 6, 0.3, std(0xf4f6f8, 0.1), 0, h + 3.5, front - 1.3));
      g.add(sign('HOSPITAL CENTRAL', '#ffffff', W * 0.8, 2.4, 0, h - 2.5, front + 0.06, { bg: '#c83040', border: false, font: 'bold 70px sans-serif' }));
      // Helipad.
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 0.3, 32), std(0x30343c, 0.2));
      pad.position.set(0, h + 0.15, -D * 0.15);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.3, 0.12, 6, 40).rotateX(Math.PI / 2), neon(C.amber));
      ring.position.set(0, h + 0.35, -D * 0.15);
      const hMark = sign('H', '#ffffff', 4, 4, 0, h + 0.32, -D * 0.15, { w: 128, h: 128, font: 'bold 110px sans-serif', bg: '#30343c', border: false });
      hMark.rotation.x = -Math.PI / 2;
      g.add(pad, ring, hMark, pool(0x9fe8ff, W, 10, 0, front + 5, 0.3));
      // Ambulance waiting at the door.
      const amb = new THREE.Group();
      amb.add(box(4.2, 2.2, 2, std(0xf2f4f6, 0.3, 0.4), 0, 1.3), box(4.25, 0.4, 2.05, neon(0xff2a3a), 0, 1.4), box(0.6, 0.25, 1.2, neon(0x3d7bff), 0.5, 2.5));
      amb.position.set(-W * 0.15, 0, front + 2.5);
      g.add(amb);
      const blue = /** @type {THREE.MeshBasicMaterial} */ (/** @type {THREE.Mesh} */ (amb.children[2]).material);
      anims.push((t) => blue.color.setHex(Math.sin(t * 9) > 0 ? 0x3d7bff : 0xff2a3a));
    } else if (l.kind === 'police') {
      // AXIOM HQ: a black podium, a faceted tower with magenta seams and a crown of searchlights.
      const base = 8;
      g.add(tower(W, base, D, 0x0c0d16, windows(['#ff2e88', '#3d7bff'], 0.25, 8, 3, 9), 1.6, 0.9));
      const tw = W * 0.55, td = D * 0.55, th = 46;
      const t = tower(tw, th, td, 0x0a0b14, windows(['#ff2e88', '#ffffff'], 0.35, 6, 16, 11), 1.5, 0.95);
      t.position.y += base;
      t.rotation.y = Math.PI / 4;
      g.add(t);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        const r = Math.hypot(tw, td) / 2 * 0.72;
        g.add(box(0.25, th, 0.25, neon(C.axiom), Math.cos(a) * r, base + th / 2, Math.sin(a) * r));
      }
      const crown = new THREE.Mesh(new THREE.ConeGeometry(Math.max(tw, td) * 0.55, 8, 4), std(0x15101c, 0.9, 0.3));
      crown.rotation.y = Math.PI / 2;
      crown.position.y = base + th + 4;
      g.add(crown, box(0.3, 10, 0.3, std(0x30303a), 0, base + th + 12, 0));
      g.add(sign('AXIOM', '#ff2e88', W * 0.7, 3, 0, base - 2.5, front + 0.06, { font: 'bold 92px sans-serif' }));
      g.add(sign('POLICÍA · ORDEN · CONTROL', '#9fb4ff', W * 0.8, 1, 0, 1.6, front + 0.06, { w: 1024, h: 64, font: 'bold 44px sans-serif', border: false }));
      // Two searchlights sweeping the sky.
      for (const s of [-1, 1]) {
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.3, 4, 60, 16, 1, true).translate(0, 30, 0),
          new THREE.MeshBasicMaterial({ color: 0xbfd0ff, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
        );
        const pivot = new THREE.Group();
        pivot.position.set(s * tw * 0.3, base + th, 0);
        pivot.add(beam);
        g.add(pivot);
        anims.push((now) => {
          pivot.rotation.z = Math.sin(now * 0.5 + s) * 0.6;
          pivot.rotation.x = Math.cos(now * 0.37 + s * 2) * 0.5;
        });
      }
      g.add(pool(C.axiom, W, 8, 0, front + 4, 0.5));
    } else if (l.kind === 'hotel') {
      // Slim gold tower, vertical neon name, rooftop pool.
      const tw = Math.min(W * 0.6, 22), td = Math.min(D * 0.7, 18), th = 62;
      g.add(tower(W, 6, D, 0x1c1610, windows(['#ffcf8a'], 0.6, 8, 2, 4), 1.3, 0.5));
      const t = tower(tw, th, td, 0x2a2010, windows(['#ffcf8a', '#ffb547', '#fff0c8'], 0.55, 6, 18, 5), 1.2, 0.85);
      t.position.y += 6;
      g.add(t);
      const vert = sign('H\nO\nT\nE\nL', '#ffb547', 3, 16, tw / 2 + 0.2, 6 + th * 0.7, td / 2 + 0.6, { w: 128, h: 640, font: 'bold 100px serif' });
      g.add(vert);
      g.add(sign('GRAND ORBITAL', '#ffcf8a', W * 0.7, 2, 0, 4.5, front + 0.06, { font: 'italic bold 64px serif' }));
      const water = new THREE.Mesh(new THREE.PlaneGeometry(tw * 0.7, td * 0.5).rotateX(-Math.PI / 2), neon(0x2ad8ff));
      water.position.set(0, 6 + th + 0.05, -td * 0.15);
      g.add(water, box(tw * 0.3, 2.5, td * 0.25, std(0x2a2010), -tw * 0.25, 6 + th + 1.25, td * 0.3));
      g.add(box(W * 0.4, 0.3, 3, std(0x2a2010, 0.6), 0, 3.6, front + 1.5), box(W * 0.4, 0.1, 0.1, neon(C.amber), 0, 3.45, front + 3));
      g.add(pool(C.amber, W * 0.8, 8, 0, front + 4, 0.55));
    } else if (l.kind === 'cinema') {
      // A wide hall with a bulb-lit marquee and a vertical sign.
      const h = 13;
      g.add(tower(W, h, D, 0x2a1020, windows(['#ff6aa8'], 0.1, 4, 4, 7), 1, 0.3));
      const mq = new THREE.Group();
      mq.add(box(W * 0.8, 3, 2.5, std(0x1a0a14, 0.4)));
      mq.add(sign('ESTRENO · LLUVIA DE NEÓN', '#ffcf8a', W * 0.75, 1.8, 0, 0, 1.27, { w: 1024, h: 128, font: 'bold 72px sans-serif', border: false }));
      // Chasing bulbs around the marquee.
      const n = Math.floor(W * 1.6);
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        const u = i / n;
        bulbs.setMatrixAt(i, m4.makeTranslation(-W * 0.4 + u * W * 0.8, i % 2 ? 1.6 : -1.6, 1.3));
      }
      mq.add(bulbs);
      const bulbColor = new THREE.Color();
      anims.push((now) => {
        for (let i = 0; i < n; i++) bulbs.setColorAt(i, bulbColor.setHex((i + Math.floor(now * 8)) % 3 === 0 ? 0xffd27a : 0x3a2a10));
        if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      });
      mq.position.set(0, 6, front + 1.25);
      g.add(mq);
      g.add(sign('N\nO\nV\nA', '#ff2e88', 3, 12, W * 0.38, h + 2, front + 0.7, { w: 128, h: 512, font: 'bold 100px sans-serif' }));
      for (const s of [-1, 1]) g.add(sign('ROBO\nKID 2', s > 0 ? '#3ef0ff' : '#ffb547', 3, 4, s * W * 0.32, 2.4, front + 0.06, { w: 128, h: 192, font: 'bold 40px sans-serif' }));
      g.add(pool(0xffcf8a, W, 8, 0, front + 4, 0.6));
    } else if (l.kind === 'market') {
      // Low supermarket at the back, car park in front.
      const deep = Math.ceil(tilesDeep * 0.5) * tile;
      const bz = -D / 2 + deep / 2;
      const hall = tower(W, 7, deep, 0x2a3a30, windows(['#e8fff0'], 0.05, 4, 2, 2), 1, 0.2);
      hall.position.z = bz;
      g.add(hall);
      g.add(box(W * 0.9, 2.4, 0.1, neon(0x3a7a5a), 0, 1.6, bz + deep / 2 + 0.05));
      g.add(sign('SÚPER 24H', '#3dff9a', W * 0.5, 2.4, 0, 5.4, bz + deep / 2 + 0.07, { font: 'bold 84px sans-serif' }));
      g.add(box(W, 0.4, 2.5, std(0x2a3a30), 0, 4.0, bz + deep / 2 + 1.25));
      // Parking bays.
      for (let x = -W / 2 + 3; x < W / 2 - 1; x += 3) g.add(box(0.15, 0.03, 4.5, neon(0xd8e0ff), x, 0.05, bz + deep / 2 + 6));
      g.add(pool(0x9affc8, W, 10, 0, bz + deep / 2 + 4, 0.4));
    } else if (l.kind === 'gym') {
      // Glass front with silhouettes working out, and a neon dumbbell.
      const h = 11;
      g.add(tower(W, h, D, 0x14161e, windows(['#ff2e88', '#7a5cff'], 0.3, 6, 4, 13), 1.2, 0.6));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.85, 6), new THREE.MeshBasicMaterial({ color: 0x3a1a4a, toneMapped: false }));
      glass.position.set(0, 3.6, front + 0.06);
      g.add(glass);
      for (let i = 0; i < 5; i++) {
        const fig = new THREE.Group();
        fig.add(box(0.7, 1.4, 0.1, neon(0x100818), 0, 2.4), box(0.5, 0.5, 0.1, neon(0x100818), 0, 3.4), box(2.4, 0.12, 0.1, neon(0x100818), 0, 3.8 + (i % 2) * 0.3));
        fig.position.set(-W * 0.35 + i * W * 0.175, 0, front + 0.1);
        g.add(fig);
        anims.push((now) => (fig.position.y = Math.max(0, Math.sin(now * 3 + i)) * 0.4));
      }
      const db = new THREE.Group();
      db.add(box(4, 0.35, 0.3, neon(C.axiom)), box(0.5, 2, 0.3, neon(C.axiom), -1.8), box(0.5, 2, 0.3, neon(C.axiom), 1.8));
      db.position.set(-W * 0.25, h + 2, front - 0.5);
      g.add(db, sign('IRON BOTS', '#ff2e88', W * 0.45, 2.2, W * 0.15, h - 2, front + 0.07, { font: 'bold 80px sans-serif' }));
      g.add(pool(0x7a5cff, W, 8, 0, front + 4, 0.5));
    } else if (l.kind === 'temple') {
      // A pagoda in a little garden, with a red gate at the street.
      const p = new THREE.Group();
      const wood = std(0x3a1612, 0.1, 0.8);
      const roofMat = std(0x1a1c22, 0.4, 0.5);
      let y = 0;
      for (let k = 0; k < 4; k++) {
        const s = 10 - k * 2;
        p.add(box(s * 0.7, 3, s * 0.7, wood, 0, y + 1.5));
        const roof = new THREE.Mesh(new THREE.ConeGeometry(s * 0.85, 1.6, 4, 1, true), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = y + 3.6;
        const edge = new THREE.Mesh(new THREE.TorusGeometry(s * 0.6, 0.06, 4, 4), neon(C.amber));
        edge.rotation.set(Math.PI / 2, 0, Math.PI / 4);
        edge.position.y = y + 2.85;
        p.add(roof, edge);
        for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) p.add(box(0.4, 0.6, 0.4, neon(0xff3a2a), lx * s * 0.42, y + 2.4, lz * s * 0.42));
        y += 3.6;
      }
      p.add(box(0.2, 5, 0.2, std(0xc8a040, 0.9, 0.3), 0, y + 2.5));
      g.add(p);
      // Torii gate on the street edge of the garden.
      const red = std(0xc0201a, 0.1, 0.5);
      for (const s of [-1, 1]) g.add(box(0.6, 7, 0.6, red, s * 4, 3.5, front - 1.5));
      g.add(box(11, 0.6, 0.8, red, 0, 7.2, front - 1.5), box(9.5, 0.4, 0.5, red, 0, 6, front - 1.5));
      g.add(pool(0xff5a3a, 14, 14, 0, 0, 0.35));
      // Cherry-ish crystal trees around.
      for (const [tx, tz] of [[-W * 0.35, D * 0.3], [W * 0.35, D * 0.3], [-W * 0.35, -D * 0.3], [W * 0.35, -D * 0.3]]) {
        const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), new THREE.MeshStandardMaterial({ color: 0x401020, emissive: 0xff6aa8, emissiveIntensity: 0.8, flatShading: true }));
        crown.position.set(tx, 3.5, tz);
        g.add(box(0.3, 2.5, 0.3, wood, tx, 1.25, tz), crown);
      }
    } else if (l.kind === 'station') {
      // VOLT charging station: kiosk at the back, canopy over the chargers, a tall price pylon.
      const deep = Math.ceil(tilesDeep * 0.25) * tile;
      const kz = -D / 2 + deep / 2;
      const kiosk = tower(W, 5, deep, 0x10202a, windows(['#3ef0ff'], 0.2, 6, 2, 17), 1, 0.4);
      kiosk.position.z = kz;
      g.add(kiosk, sign('VOLT', '#3ef0ff', 8, 2.4, 0, 3.6, kz + deep / 2 + 0.06, { font: 'bold 96px sans-serif' }));
      const cz = (kz + deep / 2 + front) / 2;
      const cd = front - (kz + deep / 2) - 2;
      g.add(box(W * 0.85, 0.6, cd, std(0xe8ecf2, 0.4, 0.4), 0, 6.3, cz));
      g.add(box(W * 0.85, 0.12, 0.12, neon(C.ghost), 0, 6.0, cz + cd / 2), box(W * 0.85, 0.12, 0.12, neon(C.ghost), 0, 6.0, cz - cd / 2));
      for (const s of [-1, 1]) g.add(box(0.6, 6, 0.6, std(0x8890a0), s * W * 0.3, 3, cz));
      for (let i = -1; i <= 1; i++) {
        g.add(box(0.8, 1.8, 0.6, std(0x1a2230, 0.6), i * W * 0.22, 0.9, cz));
        g.add(box(0.5, 0.6, 0.05, neon(0x3dff9a), i * W * 0.22, 1.3, cz + 0.33));
      }
      g.add(pool(0xdff6ff, W * 0.9, cd + 4, 0, cz, 0.7));
      const pylon = new THREE.Group();
      pylon.add(box(2.4, 12, 0.5, std(0x10202a, 0.5)), sign('VOLT\n⚡\n0,42', '#3ef0ff', 2.2, 9, 0, 1.5, 0.27, { w: 128, h: 512, font: 'bold 52px sans-serif' }));
      pylon.position.set(W * 0.45, 6, front - 0.5);
      g.add(pylon);
    }
    scene.add(g);
  }
  return {
    update(now) {
      for (const a of anims) a(now);
    },
  };
}
