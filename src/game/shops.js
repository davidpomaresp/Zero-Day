// @ts-check
import * as THREE from 'three';
import { radialGlow } from './textures.js';
import { createRobotMesh } from './robots.js';
import { hash } from './textures.js';

/** @typedef {import('../core/zone.js').Shop} Shop */

const neon = (/** @type {number} */ color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

/** A sign: text on a dark board with a neon outline. @param {string} text @param {string} color */
function signTexture(text, color, { w = 512, h = 128, font = 'bold 72px sans-serif', bg = '#07040f', border = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (border) {
    g.strokeStyle = color;
    g.lineWidth = 6;
    g.strokeRect(6, 6, w - 12, h - 12);
  }
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lines = text.split('\n');
  const step = h / lines.length;
  lines.forEach((line, k) => g.fillText(line, w / 2, step * (k + 0.5) + 4));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Striped awning cloth. @param {string[]} colors */
function stripes(colors) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 8;
  const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
  const sw = 128 / (colors.length * 4);
  for (let i = 0; i < colors.length * 4; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(i * sw, 0, sw, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Panel facing +z (out of the shop), centred at (x, y) on the facade. */
function panel(/** @type {number} */ w, /** @type {number} */ h, /** @type {THREE.Material} */ mat, /** @type {number} */ x, /** @type {number} */ y, z = 0.08) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  return m;
}

/** Pool of coloured light on the pavement in front of a shop. */
function lightPool(/** @type {number} */ color, /** @type {number} */ size, /** @type {number} */ z) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size * 0.6),
    new THREE.MeshBasicMaterial({ color, map: radialGlow(), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.05, z);
  return m;
}

const BAR_NAMES = ['OIL BAR', 'RUSTY BOLT', 'VOLTAGE', 'LAST BYTE'];

/**
 * Ground-floor shopfronts. Each is built in a local frame (x along the facade,
 * z out to the street, origin at the foot of the facade) and then turned to face its side.
 * @param {THREE.Scene} scene
 * @param {Shop[]} shops
 * @param {number} tile
 * @returns {{ update(now: number): void }}
 */
export function buildShops(scene, shops, tile) {
  /** @type {{ mat: THREE.MeshBasicMaterial, speed: number, base: THREE.Color }[]} */
  const blinkers = [];
  /** @type {THREE.Object3D[]} */
  const queue = [];
  let bars = 0;

  for (const [i, s] of shops.entries()) {
    const g = new THREE.Group();
    // Building = lot minus its 1-tile sidewalk ring.
    const bx0 = (s.x0 + 1) * tile, bx1 = s.x1 * tile, bz0 = (s.y0 + 1) * tile, bz1 = s.y1 * tile;
    const alongX = s.facing === 'north' || s.facing === 'south';
    const width = (alongX ? bx1 - bx0 : bz1 - bz0) * 0.9;
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
    const pos = { north: [cx, bz0], south: [cx, bz1], west: [bx0, cz], east: [bx1, cz] }[s.facing];
    g.position.set(pos[0], 0, pos[1]);
    g.rotation.y = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 }[s.facing];
    const w = Math.min(width, 14);

    // Every shop: a lit window band at street level.
    const windowColor = { ramen: 0xffb070, italian: 0xffd39a, bar: 0x9a6aff, club: 0xff2e88, noodle: 0xffe08a, arcade: 0x3ef0ff }[s.kind] ?? 0xffffff;
    // Dimmed a little: at full strength bloom turns the whole front into one white blob.
    g.add(panel(w, 2.2, new THREE.MeshBasicMaterial({ color: new THREE.Color(windowColor).multiplyScalar(0.55), toneMapped: false }), 0, 1.5));
    g.add(lightPool(windowColor, w * 1.3, 2));

    if (s.kind === 'ramen' || s.kind === 'noodle') {
      // Red lanterns, a noren curtain over the door and a big vertical sign.
      const lantern = new THREE.SphereGeometry(0.35, 12, 8);
      const red = neon(0xff3a28);
      for (let k = 0; k < 5; k++) {
        const l = new THREE.Mesh(lantern, red);
        l.scale.y = 1.3;
        l.position.set(-w / 2 + (k + 0.5) * (w / 5), 3.3, 0.6);
        g.add(l);
      }
      const noren = new THREE.MeshStandardMaterial({ color: 0x8a1020, roughness: 0.9, side: THREE.DoubleSide });
      for (let k = 0; k < 3; k++) g.add(panel(0.7, 1.1, noren, -0.8 + k * 0.8, 2.1, 0.25));
      const text = s.kind === 'ramen' ? 'RAMEN' : 'NOODLE';
      const vertical = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 4.4), new THREE.MeshBasicMaterial({ map: signTexture(text.split('').join('\n'), '#ff3a28', { w: 128, h: 512, font: 'bold 64px sans-serif' }), toneMapped: false }));
      vertical.position.set(w / 2 - 0.3, 5.5, 0.9);
      vertical.rotation.y = Math.PI / 2;
      g.add(vertical);
      g.add(panel(Math.min(w, 8), 1.4, new THREE.MeshBasicMaterial({ map: signTexture(text === 'RAMEN' ? 'RAMEN · YOKAI' : 'NOODLE BOX', '#ffb547'), toneMapped: false }), 0, 4.4));
      // A steaming bowl icon above the sign.
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), neon(0xff3a28));
      bowl.position.set(-Math.min(w, 8) / 2 - 0.9, 4.9, 0.3);
      g.add(bowl);
    } else if (s.kind === 'italian') {
      // Green-white-red awning, warm window, two tables with parasols outside.
      const awning = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), new THREE.MeshStandardMaterial({ map: stripes(['#1f8a3a', '#f2efe6', '#c8202a']), side: THREE.DoubleSide, roughness: 0.8 }));
      awning.position.set(0, 3.0, 0.7);
      awning.rotation.x = -Math.PI / 3;
      g.add(awning);
      g.add(panel(Math.min(w, 9), 1.3, new THREE.MeshBasicMaterial({ map: signTexture('NONNA 2099', '#f2efe6', { font: 'italic bold 66px serif' }), toneMapped: false }), 0, 4.4));
      for (const side of [-1, 1]) {
        const t = new THREE.Group();
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xf2efe6 }));
        top.position.y = 0.75;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        leg.position.y = 0.37;
        const para = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.4, 8, 1, true), new THREE.MeshStandardMaterial({ color: side > 0 ? 0xc8202a : 0x1f8a3a, side: THREE.DoubleSide }));
        para.position.y = 2;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 4), leg.material);
        pole.position.y = 1.4;
        t.add(top, leg, para, pole);
        t.position.set(side * w * 0.28, 0, 2.2);
        g.add(t);
      }
    } else if (s.kind === 'bar') {
      const name = BAR_NAMES[bars++ % BAR_NAMES.length];
      const color = ['#ff2e88', '#3ef0ff', '#ffb547', '#9dff6a'][bars % 4];
      const sign = new THREE.MeshBasicMaterial({ map: signTexture(name, color, { border: false, bg: '#000' }), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending });
      g.add(panel(Math.min(w, 7), 1.6, sign, 0, 4.2, 0.15));
      blinkers.push({ mat: sign, speed: 3 + hash(i, 3) * 4, base: new THREE.Color(1, 1, 1) });
      // Neon cocktail glass.
      const glass = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.8, 3, 1, true), neon(new THREE.Color(color).getHex()));
      glass.rotation.x = Math.PI;
      glass.position.set(Math.min(w, 7) / 2 + 0.9, 4.4, 0.2);
      g.add(glass);
    } else if (s.kind === 'arcade') {
      g.add(panel(Math.min(w, 9), 1.6, new THREE.MeshBasicMaterial({ map: signTexture('ARCADE 8BIT', '#3ef0ff'), toneMapped: false }), 0, 4.3));
      for (let k = 0; k < 4; k++) {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.8, 0.6), new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: [0xff2e88, 0x3ef0ff, 0xffb547, 0x7a5cff][k], emissiveIntensity: 0.5 }));
        cab.position.set(-w / 2 + 1 + k * 1.2, 0.9, 0.6);
        g.add(cab);
      }
    } else if (s.kind === 'club') {
      // PULSE: huge sign, door light, velvet rope and a queue of robots along the pavement.
      const sign = new THREE.MeshBasicMaterial({ map: signTexture('PULSE', '#ff2e88', { w: 512, h: 160, font: 'bold 120px sans-serif' }), toneMapped: false });
      g.add(panel(Math.min(w, 12), 3.6, sign, 0, 6));
      blinkers.push({ mat: sign, speed: 8, base: new THREE.Color(1, 1, 1) });
      g.add(panel(2, 2.8, neon(0x3ef0ff), -w / 2 + 2, 1.4, 0.1));
      const rope = new THREE.MeshStandardMaterial({ color: 0x9a1040, roughness: 0.6 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a040, metalness: 1, roughness: 0.2 });
      const len = w - 3;
      for (let k = 0; k <= 5; k++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 8), brass);
        post.position.set(-w / 2 + 3 + (k * len) / 5, 0.5, 2.4);
        g.add(post);
      }
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, len, 6), rope);
      r.rotation.z = Math.PI / 2;
      r.position.set(-w / 2 + 3 + len / 2, 0.85, 2.4);
      g.add(r);
      // The queue, all facing the door.
      const n = Math.max(6, Math.floor(len / 0.75));
      for (let k = 0; k < n; k++) {
        const bot = createRobotMesh(9000 + k * 13 + i);
        bot.position.set(-w / 2 + 3.4 + k * (len / n), 0, 1.7 + (hash(k, i) - 0.5) * 0.4);
        bot.rotation.y = Math.PI + (hash(i, k) - 0.5) * 0.6;
        g.add(bot);
        queue.push(bot);
      }
      // The bouncer: the biggest robot in the city.
      const bouncer = createRobotMesh(4242);
      bouncer.scale.setScalar(1.7);
      bouncer.position.set(-w / 2 + 2, 0, 1.6);
      bouncer.rotation.y = -Math.PI / 2;
      g.add(bouncer);
    }
    scene.add(g);
  }

  return {
    /** @param {number} now */
    update(now) {
      for (const b of blinkers) b.mat.color.setScalar(Math.sin(now * b.speed) > 0.92 ? 0.25 : 1);
      // The queue fidgets.
      queue.forEach((q, k) => (q.position.y = Math.max(0, Math.sin(now * 3 + k * 1.7)) * 0.05));
    },
  };
}
