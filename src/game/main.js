// @ts-check
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createZone, loadZone, stepZone, heat } from '../core/zone.js';
import { createClock, advance } from '../core/clock.js';
import { alertLevel, droneBoost } from '../core/alert.js';
import { speedOf } from '../core/car.js';
import { buildCity, createRain } from './city.js';
import { neonEnvironment } from './textures.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { LensShader } from './lens.js';
import { createActors } from './actors.js';
import { createChaseCamera } from './chaseCamera.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { C } from './palette.js';
import zoneMap from '../data/zones/neon-delta.json';

// Three.js only draws, plays sound and reads keys. Every rule lives in src/core.
const def = loadZone(/** @type {any} */ (zoneMap));
let zone = createZone(def);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('game')?.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(C.sky);
scene.fog = new THREE.FogExp2(C.fog, 0.012);
scene.environment = neonEnvironment(renderer);
scene.add(new THREE.HemisphereLight(0x6a5cff, 0x0a0614, 0.6));
const moon = new THREE.DirectionalLight(0x9fb4ff, 0.4);
moon.position.set(-1, 2, -1);
scene.add(moon);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1200);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// Bloom at half resolution: most of the neon look for a fraction of the cost.
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.4, 0.35);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// Lens last, in display space: vignette, a touch of chromatic aberration, grain.
const lens = new ShaderPass(LensShader);
composer.addPass(lens);

const city = buildCity(scene, def.grid);
const rain = createRain(scene);
const actors = createActors(scene, zone);
const chase = createChaseCamera(camera, def.grid);
const input = createInput();
const hud = createHud();
const audio = createAudio();
const clock = createClock();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

/** @param {import('../core/zone.js').ZoneEvent} e */
function onEvent(e) {
  const c = zone.car;
  const droneById = (/** @type {string} */ id) => zone.drones.find((d) => d.id === id);
  switch (e.type) {
    case 'crash':
      chase.kick(Math.min(0.8, e.speed / 300));
      actors.burst(c.x, c.y, 0.6, C.amber, Math.min(30, Math.round(e.speed / 10)));
      audio.crash(e.speed);
      break;
    case 'shot':
      audio.shot();
      break;
    case 'hit': {
      const d = droneById(e.by);
      if (d) actors.burst(d.x, d.y, 5, C.ghost, 10);
      break;
    }
    case 'downed': {
      const d = droneById(e.by);
      if (d) actors.burst(d.x, d.y, 5, C.axiom, 60);
      chase.kick(0.4);
      audio.downed();
      break;
    }
    case 'alarm':
      audio.alarm();
      break;
    case 'caught':
      chase.kick(1);
      hud.banner('');
      break;
    case 'nodeHacked':
      actors.burst(zone.def.node.x, zone.def.node.y, 1, C.ghost, 80);
      break;
    case 'delivered':
      hud.banner(`DATOS ENTREGADOS<br><small>${zone.time.toFixed(1)} s · te pillaron ${zone.timesCaught}× · R para repetir</small>`);
      break;
  }
}

/** One rendered frame. @param {number} dt seconds @param {number} now seconds */
function tick(dt, now) {
  if (input.took('KeyR')) {
    zone = createZone(def, zone.alert.value);
    hud.banner('');
  }
  const ctl = input.controls();
  advance(clock, dt, (step) => stepZone(zone, ctl, step).forEach(onEvent));

  actors.sync(zone, dt, now, droneBoost(zone.alert));
  chase.update(zone.car, dt);
  rain.update(camera.position, dt);
  city.update(dt, now);
  lens.uniforms.time.value = now;
  lens.uniforms.speed.value = Math.min(1, speedOf(zone.car) / 300);
  hud.update(zone);
  audio.engine(speedOf(zone.car), ctl.throttle > 0);
  composer.render();
}

// ?capture turns off the real-time loop so a script can step frames at a fixed rate
// and record smooth video even on a slow, GPU-less machine.
const capture = new URLSearchParams(location.search).has('capture');
let virtualNow = 0;
let last = performance.now();
function frame(/** @type {number} */ t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  tick(dt, t / 1000);
  requestAnimationFrame(frame);
}
if (!capture) requestAnimationFrame(frame);

// Read-only hook for the Playwright smoke test and for poking around in devtools.
/** @type {any} */ (window).zeroDay = {
  step: capture ? (/** @type {number} */ dt) => tick(dt, (virtualNow += dt)) : undefined,
  scene: capture ? scene : undefined,
  /** Runs the simulation only, no drawing. Lets tests on slow CI machines play seconds of game in milliseconds. */
  simulate: capture
    ? (/** @type {number} */ seconds) => {
        const ctl = input.controls();
        for (let t = 0; t < seconds; t += clock.step) stepZone(zone, ctl, clock.step).forEach(onEvent);
      }
    : undefined,
  snapshot: () => ({
    phase: zone.phase,
    timesCaught: zone.timesCaught,
    heat: heat(zone),
    alert: { value: zone.alert.value, level: alertLevel(zone.alert) },
    bolts: zone.weapon.bolts.length,
    car: { x: zone.car.x, y: zone.car.y, angle: zone.car.angle, speed: speedOf(zone.car) },
    drones: zone.drones.map((d) => ({ id: d.id, x: d.x, y: d.y, state: d.state, suspicion: d.suspicion, hp: d.hp })),
  }),
};
