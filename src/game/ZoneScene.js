// @ts-check
import Phaser from 'phaser';
import { createZone, loadZone, stepZone, heat } from '../core/zone.js';
import { alertLevel, droneBoost } from '../core/alert.js';
import { createClock, advance } from '../core/clock.js';
import { visionPolygon, DRONE } from '../core/drone.js';
import { speedOf } from '../core/car.js';
import { COLORS } from './colors.js';
import zoneMap from '../data/zones/scrapyard-streets.json';

export const VIEW_W = 960;
export const VIEW_H = 540;
export const HUD_HEIGHT = 30;

/** @typedef {import('../core/zone.js').Zone} Zone */
/** @typedef {{ x: number, y: number, vx: number, vy: number, life: number, color: number }} Spark */

/** Phaser only draws and reads keys. Every rule lives in src/core. */
export class ZoneScene extends Phaser.Scene {
  constructor() {
    super('zone');
    /** @type {Zone} */
    this.zone = createZone(loadZone(/** @type {any} */ (zoneMap)));
    this.clock = createClock();
    this.flash = 0;
    /** @type {{ x1: number, y1: number, x2: number, y2: number }[]} */
    this.skids = [];
    /** @type {Spark[]} */
    this.sparks = [];
    /** @type {{ x: number, y: number } | null} */
    this.lastRear = null;
  }

  create() {
    const { grid } = this.zone.def;
    const w = grid.cols * grid.tile;
    const h = grid.rows * grid.tile;

    this.drawCity();
    this.skidLayer = this.add.graphics();
    this.fx = this.add.graphics();
    this.marker = this.add.graphics().setScrollFactor(0).setDepth(9);

    const cam = this.cameras.main;
    cam.setViewport(0, HUD_HEIGHT, VIEW_W, VIEW_H - HUD_HEIGHT).setBackgroundColor(COLORS.bg).setBounds(0, 0, w, h);
    this.camTarget = this.add.zone(this.zone.car.x, this.zone.car.y, 1, 1);
    cam.startFollow(this.camTarget, true, 0.12, 0.12);

    this.hud = this.add.text(12, 7, '', { fontFamily: 'monospace', fontSize: '14px', color: '#9fb4ff' }).setScrollFactor(0);
    this.banner = this.add.text(VIEW_W / 2, (VIEW_H - HUD_HEIGHT) / 2, '', {
      fontFamily: 'monospace', fontSize: '26px', color: '#ffb547', align: 'center', backgroundColor: '#05060ccc', padding: { x: 18, y: 12 },
    }).setOrigin(0.5).setScrollFactor(0).setDepth(10).setVisible(false);
    const hudCam = this.cameras.add(0, 0, VIEW_W, HUD_HEIGHT).setBackgroundColor(0x0b0e1e);
    cam.ignore(this.hud);
    hudCam.ignore(this.children.list.filter((o) => o !== this.hud));

    const kb = /** @type {Phaser.Input.Keyboard.KeyboardPlugin} */ (this.input.keyboard);
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,R,X,J');
    kb.on('keydown-R', () => this.restart());

    // Read-only hook for the Playwright smoke test and for poking around in devtools.
    /** @type {any} */ (window).zeroDay = { snapshot: () => this.snapshot() };
  }

  restart() {
    this.zone = createZone(this.zone.def, this.zone.alert.value);
    this.skids = [];
    this.banner?.setText('').setVisible(false);
  }

  snapshot() {
    const z = this.zone;
    return {
      phase: z.phase,
      timesCaught: z.timesCaught,
      heat: heat(z),
      alert: { value: z.alert.value, level: alertLevel(z.alert) },
      bolts: z.weapon.bolts.length,
      car: { x: z.car.x, y: z.car.y, angle: z.car.angle, speed: speedOf(z.car) },
      drones: z.drones.map((d) => ({ id: d.id, x: d.x, y: d.y, state: d.state, suspicion: d.suspicion, hp: d.hp })),
    };
  }

  controls() {
    const k = /** @type {Record<string, Phaser.Input.Keyboard.Key>} */ (this.keys);
    return {
      throttle: (k.UP.isDown || k.W.isDown ? 1 : 0) - (k.DOWN.isDown || k.S.isDown ? 1 : 0),
      steer: (k.RIGHT.isDown || k.D.isDown ? 1 : 0) - (k.LEFT.isDown || k.A.isDown ? 1 : 0),
      handbrake: k.SPACE.isDown,
      fire: k.X.isDown || k.J.isDown,
    };
  }

  /** @param {number} _time @param {number} deltaMs */
  update(_time, deltaMs) {
    const dt = deltaMs / 1000;
    advance(this.clock, dt, (step) => {
      for (const e of stepZone(this.zone, this.controls(), step)) this.onEvent(e);
      this.trackSkids();
    });
    this.flash = Math.max(0, this.flash - dt);
    this.sparks = this.sparks.filter((s) => (s.life -= dt) > 0);
    for (const s of this.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.92; s.vy *= 0.92; }

    // Camera looks a bit ahead of the car, so you see where you're going at speed.
    const c = this.zone.car;
    this.camTarget?.setPosition(c.x + c.vx * 0.35, c.y + c.vy * 0.35);
    this.draw();
  }

  /** @param {import('../core/zone.js').ZoneEvent} e */
  onEvent(e) {
    const c = this.zone.car;
    const cam = this.cameras.main;
    switch (e.type) {
      case 'crash':
        cam.shake(120, Math.min(0.012, e.speed / 20000));
        this.burst(c.x, c.y, COLORS.amber, Math.min(18, Math.round(e.speed / 15)));
        break;
      case 'alarm':
        cam.flash(120, 255, 46, 136);
        break;
      case 'hit': {
        const d = this.zone.drones.find((x) => x.id === e.by);
        if (d) this.burst(d.x, d.y, COLORS.ghost, 6);
        break;
      }
      case 'downed': {
        const d = this.zone.drones.find((x) => x.id === e.by);
        if (d) this.burst(d.x, d.y, COLORS.axiom, 26);
        cam.shake(140, 0.006);
        break;
      }
      case 'alertLevel':
        cam.flash(200, 255, 46, 136, false);
        break;
      case 'caught':
        this.flash = 0.5;
        cam.shake(250, 0.012);
        this.skids = [];
        break;
      case 'nodeHacked':
        this.burst(this.zone.def.node.x, this.zone.def.node.y, COLORS.ghost, 30);
        break;
      case 'delivered':
        this.banner?.setVisible(true).setText(`DATOS ENTREGADOS\n${this.zone.time.toFixed(1)} s · te pillaron ${this.zone.timesCaught}×\n\nR para repetir`);
        break;
    }
  }

  /** @param {number} x @param {number} y @param {number} color @param {number} n */
  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 80 + Math.random() * 220;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.4, color });
    }
  }

  trackSkids() {
    const c = this.zone.car;
    const rear = { x: c.x - Math.cos(c.angle) * 10, y: c.y - Math.sin(c.angle) * 10 };
    if (c.drifting && this.lastRear) {
      const px = -Math.sin(c.angle) * 6;
      const py = Math.cos(c.angle) * 6;
      for (const s of [1, -1]) {
        this.skids.push({ x1: this.lastRear.x + px * s, y1: this.lastRear.y + py * s, x2: rear.x + px * s, y2: rear.y + py * s });
      }
      if (this.skids.length > 1200) this.skids.splice(0, 200);
    }
    this.lastRear = rear;
  }

  drawCity() {
    const { grid } = this.zone.def;
    const t = grid.tile;
    const g = this.add.graphics();
    g.fillStyle(COLORS.road, 1).fillRect(0, 0, grid.cols * t, grid.rows * t);
    const solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= grid.cols || y >= grid.rows || grid.solid[y * grid.cols + x] === 1;
    // Dashed lane marks along open tiles.
    g.fillStyle(COLORS.lane, 1);
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        if (solid(x, y)) continue;
        if (!solid(x, y - 1) && solid(x - 1, y) === false && y % 6 === 1) g.fillRect(x * t + 4, y * t - 1, 14, 2);
        if (!solid(x - 1, y) && x % 7 === 1) g.fillRect(x * t - 1, y * t + 4, 2, 14);
      }
    }
    // Buildings: dark blocks with a neon rim and a few lit windows.
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        if (!solid(x, y)) continue;
        g.fillStyle(COLORS.building, 1).fillRect(x * t, y * t, t, t);
        const seed = Math.abs((x * 73856093) ^ (y * 19349663));
        if (seed % 5 === 0) g.fillStyle(COLORS.window, 0.35 + (seed % 3) * 0.2).fillRect(x * t + 6 + (seed % 14), y * t + 8 + (seed % 11), 3, 3);
        if (seed % 11 === 0) g.fillStyle(COLORS.buildingTop, 1).fillRect(x * t + 4, y * t + 4, 12, 12); // rooftop unit
        g.lineStyle(2, COLORS.buildingEdge, 0.9);
        if (!solid(x, y - 1)) g.lineBetween(x * t, y * t + 1, x * t + t, y * t + 1);
        if (!solid(x, y + 1)) g.lineBetween(x * t, y * t + t - 1, x * t + t, y * t + t - 1);
        if (!solid(x - 1, y)) g.lineBetween(x * t + 1, y * t, x * t + 1, y * t + t);
        if (!solid(x + 1, y)) g.lineBetween(x * t + t - 1, y * t, x * t + t - 1, y * t + t);
      }
    }
    // Garage pad.
    const s = this.zone.def.spawn;
    g.lineStyle(2, COLORS.ghost, 0.7).strokeRect(s.x - 14, s.y - 14, 28, 28);
  }

  draw() {
    const g = /** @type {Phaser.GameObjects.Graphics} */ (this.fx);
    const sk = /** @type {Phaser.GameObjects.Graphics} */ (this.skidLayer);
    const z = this.zone;
    const now = this.time.now / 1000;
    g.clear();
    sk.clear().lineStyle(3, COLORS.skid, 0.8);
    for (const s of this.skids) sk.lineBetween(s.x1, s.y1, s.x2, s.y2);

    // Objective: the node until hacked, then the garage.
    const goal = z.phase === 'toNode' ? z.def.node : z.def.spawn;
    const pulse = 11 + Math.sin(now * 5) * 3;
    if (z.phase === 'toNode') {
      g.fillStyle(COLORS.amber, 0.18).fillCircle(goal.x, goal.y, 26);
      g.fillStyle(COLORS.amber, 1).fillPoints([
        { x: goal.x, y: goal.y - pulse }, { x: goal.x + pulse, y: goal.y }, { x: goal.x, y: goal.y + pulse }, { x: goal.x - pulse, y: goal.y },
      ], true);
    } else if (z.phase === 'returning') {
      g.lineStyle(3, COLORS.amber, 0.6 + Math.sin(now * 6) * 0.3).strokeCircle(goal.x, goal.y, pulse + 10);
    }

    // Vision cones on the ground, under the car.
    for (const d of z.drones) {
      if (d.state === 'chase' || d.state === 'downed') continue;
      const cone = visionPolygon(d, z.def.grid, droneBoost(z.alert));
      g.fillStyle(d.state === 'patrol' ? COLORS.axiom : COLORS.amber, d.state === 'patrol' ? 0.13 : 0.22 + d.suspicion * 0.25).fillPoints(cone, true);
    }

    // The car: body, cockpit, headlights. Drawn longer than its collision box on purpose.
    const c = z.car;
    const cos = Math.cos(c.angle);
    const sin = Math.sin(c.angle);
    /** @param {number} fx @param {number} sy */
    const pt = (fx, sy) => ({ x: c.x + cos * fx - sin * sy, y: c.y + sin * fx + cos * sy });
    g.fillStyle(COLORS.ghost, 0.08).fillPoints([pt(16, 0), pt(110, -45), pt(110, 45)], true); // headlight beam
    g.fillStyle(COLORS.ghost, 0.25).fillCircle(c.x, c.y, 18);
    g.fillStyle(COLORS.ghost, 1).fillPoints([pt(16, -7), pt(16, 7), pt(-14, 8), pt(-14, -8)], true);
    g.fillStyle(COLORS.bg, 1).fillPoints([pt(7, -5), pt(7, 5), pt(-4, 5), pt(-4, -5)], true);
    g.fillStyle(0xffffff, 1).fillCircle(pt(15, -5).x, pt(15, -5).y, 1.8).fillCircle(pt(15, 5).x, pt(15, 5).y, 1.8);
    g.fillStyle(COLORS.axiom, 0.9).fillRect(pt(-14, -7).x - 1, pt(-14, -7).y - 1, 2, 2).fillRect(pt(-14, 7).x - 1, pt(-14, 7).y - 1, 2, 2);

    // Drones fly: drawn above the car, with a shadow and a siren while chasing.
    for (const d of z.drones) {
      if (d.state === 'downed') {
        // Knocked out: grounded, grey, smoking, with a reboot ring filling up.
        g.fillStyle(0x3a3f5c, 1).fillTriangle(d.x + 10, d.y, d.x - 8, d.y + 8, d.x - 8, d.y - 8);
        if (Math.random() < 0.3) this.sparks.push({ x: d.x, y: d.y, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 0.6, color: 0x555b7a });
        g.lineStyle(2, COLORS.axiom, 0.6).beginPath()
          .arc(d.x, d.y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - d.downFor / DRONE.downTime)).strokePath();
        continue;
      }
      g.fillStyle(0x000000, 0.35).fillEllipse(d.x + 6, d.y + 10, 22, 12);
      if (d.state === 'chase') {
        const on = Math.sin(now * 18) > 0;
        g.fillStyle(on ? COLORS.axiom : 0x3d7bff, 0.3).fillCircle(d.x, d.y, 30);
      }
      const s = 12;
      const c = Math.cos(d.facing);
      const si = Math.sin(d.facing);
      g.fillStyle(COLORS.axiom, 1).fillTriangle(
        d.x + c * s, d.y + si * s,
        d.x - c * s * 0.7 - si * s * 0.8, d.y - si * s * 0.7 + c * s * 0.8,
        d.x - c * s * 0.7 + si * s * 0.8, d.y - si * s * 0.7 - c * s * 0.8,
      );
      g.lineStyle(1, 0xffffff, 0.4).strokeCircle(d.x, d.y, 15 + Math.sin(now * 20 + d.x) * 1.5); // rotor blur
      if (d.state === 'suspicious') {
        g.fillStyle(0x000000, 0.7).fillRect(d.x - 16, d.y - 26, 32, 5);
        g.fillStyle(COLORS.amber, 1).fillRect(d.x - 16, d.y - 26, 32 * d.suspicion, 5);
      }
      if (d.hp < DRONE.hp) {
        for (let i = 0; i < DRONE.hp; i++) g.fillStyle(i < d.hp ? COLORS.axiom : 0x333850, 1).fillRect(d.x - 10 + i * 8, d.y + 18, 6, 3);
      }
    }

    // Energy bolts: a short bright streak along their velocity.
    for (const b of z.weapon.bolts) {
      const len = Math.hypot(b.vx, b.vy) || 1;
      g.lineStyle(3, COLORS.ghost, 1).lineBetween(b.x, b.y, b.x - (b.vx / len) * 14, b.y - (b.vy / len) * 14);
      g.fillStyle(0xffffff, 1).fillCircle(b.x, b.y, 2);
    }

    for (const s of this.sparks) g.fillStyle(s.color, Math.min(1, s.life * 3)).fillRect(s.x - 1.5, s.y - 1.5, 3, 3);

    const view = this.cameras.main.worldView;
    if (this.flash > 0) g.fillStyle(COLORS.axiom, this.flash).fillRect(view.x, view.y, view.width, view.height);

    // Edge arrow pointing to the objective when it's off screen.
    const m = /** @type {Phaser.GameObjects.Graphics} */ (this.marker);
    m.clear();
    if (z.phase !== 'done' && !view.contains(goal.x, goal.y)) {
      const cx = view.width / 2;
      const cy = view.height / 2;
      const a = Math.atan2(goal.y - view.centerY, goal.x - view.centerX);
      const r = Math.min(cx / Math.abs(Math.cos(a) || 1e-6), cy / Math.abs(Math.sin(a) || 1e-6)) - 22;
      const ax = cx + Math.cos(a) * r;
      const ay = cy + Math.sin(a) * r;
      m.fillStyle(COLORS.amber, 0.9).fillTriangle(
        ax + Math.cos(a) * 12, ay + Math.sin(a) * 12,
        ax + Math.cos(a + 2.5) * 10, ay + Math.sin(a + 2.5) * 10,
        ax + Math.cos(a - 2.5) * 10, ay + Math.sin(a - 2.5) * 10,
      );
    }

    const objective = { toNode: 'llega al nodo ◆', returning: heat(z) ? 'despista a la policía' : 'vuelve al garaje', done: 'hecho' }[z.phase];
    const kmh = Math.round(speedOf(c) * 0.6);
    const level = alertLevel(z.alert);
    const bars = '▮'.repeat(level) + '▯'.repeat(5 - level);
    this.hud?.setText(
      `ZERO DAY   objetivo: ${objective}   ${String(kmh).padStart(3)} km/h   alerta AXIOM ${bars}   ` +
      `${heat(z) ? '⚠ PERSECUCIÓN ×' + heat(z) : ''}`,
    );
    this.hud?.setColor(level >= 3 ? '#ff2e88' : '#9fb4ff');
  }
}
