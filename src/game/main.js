// @ts-check
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadZone, isBuilding, isCovered } from '../core/zone.js';
import { S } from './space.js';
import { createEscape, stepEscape, wantedLevel, activeCops } from '../core/escape.js';
import { createClock, advance } from '../core/clock.js';
import { droneBoost } from '../core/alert.js';
import { speedOf } from '../core/car.js';
import { buildCity, createRain } from './city.js';
import { createSky } from './sky.js';
import { createKitsView } from './kitsView.js';
import { createPoliceView } from './policeView.js';
import { createRoadblockView } from './roadblockView.js';
import { ROOF } from './tunnels.js';
import { daylight, DAY } from '../core/daylight.js';
import { neonEnvironment } from './textures.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { LensShader } from './lens.js';
import { createActors } from './actors.js';
import { createPropsView } from './propsView.js';
import { createChaseCamera } from './chaseCamera.js';
import { createInput, isTouch } from './input.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { C } from './palette.js';
import zoneMap from '../data/zones/neon-delta.json';

// Three.js only draws, plays sound and reads keys. Every rule lives in src/core.
const def = loadZone(/** @type {any} */ (zoneMap));
const params = new URLSearchParams(location.search);
// ?capture plays a fixed seed so recordings and tests are repeatable; ?solo empties the city (no police, no traffic).
const capture = params.has('capture');
const police = !params.has('solo');
const newRun = () => createEscape(def, { seed: capture ? 1 : (Math.random() * 2 ** 31) | 0, police, traffic: police });
let run = newRun();

const BEST_KEY = 'zero-day.best';
let best = 0;
try {
  best = Number(localStorage.getItem(BEST_KEY)) || 0;
} catch {
  // Private mode or blocked storage: the record just won't survive a reload.
}

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Phones have tiny, dense screens and weak GPUs: 1.5x is plenty sharp.
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch() ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
document.getElementById('game')?.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(C.sky);
scene.fog = new THREE.FogExp2(C.fog, 0.012);
scene.environment = neonEnvironment(renderer);
const hemi = new THREE.HemisphereLight(0x6a5cff, 0x0a0614, 0.6);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0x9fb4ff, 0.4);
moon.position.set(-1, 2, -1);
scene.add(moon);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1200);
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
// Bloom at half resolution: most of the neon look for a fraction of the cost.
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.4, 0.35);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// Lens last, in display space: vignette, a touch of chromatic aberration, grain.
const lens = new ShaderPass(LensShader);
composer.addPass(lens);

const city = buildCity(scene, def);
const rain = createRain(scene);
const actors = createActors(scene, run);
const props = createPropsView(scene, run.props);
const kits = createKitsView(scene, run.kits);
const policeView = createPoliceView(scene);
const roadblocks = createRoadblockView(scene);
const sky = createSky(scene, { hemi, sun: moon, bloom, city });
// ?hour=0.75 jumps the clock to that point of the day cycle (0 = midnight-ish, 0.75 = noon).
const hourOffset = Number(new URLSearchParams(location.search).get('hour') ?? 0) * DAY.length;
// The camera may float over water but never into a building.
const camGrid = { ...def.grid, solid: Uint8Array.from(def.ground, (k) => (isBuilding(k) ? 1 : 0)) };
// Under a tunnel roof the camera ducks below the ceiling.
const chase = createChaseCamera(camera, camGrid, (x, y) => (isCovered(def, x, y) ? ROOF - 0.9 : Infinity));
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

const LEVEL_TEXT = ['', 'LA POLICÍA TE BUSCA', 'REFUERZOS EN CAMINO', 'PATRULLAS RÁPIDAS', 'TODA LA CIUDAD TE BUSCA', 'MÁXIMA ALERTA'];

/** @param {import('../core/escape.js').EscapeEvent} e */
function onEvent(e) {
  const c = run.car;
  const copById = (/** @type {string} */ id) => run.cops.find((k) => k.id === id)?.car;
  const droneById = (/** @type {string} */ id) => run.drones.find((d) => d.id === id);
  switch (e.type) {
    case 'nitro':
      if (e.on) {
        audio.nitro();
        chase.kick(0.35);
        actors.burst(c.x - Math.cos(run.car.angle) * 18, c.y - Math.sin(run.car.angle) * 18, 0.4, C.amber, 24);
      }
      break;
    case 'crash':
      chase.kick(Math.min(0.8, e.speed / 300));
      actors.burst(c.x, c.y, 0.6, C.amber, Math.min(30, Math.round(e.speed / 10)));
      audio.crash(e.speed);
      break;
    case 'ram':
      chase.kick(Math.min(1, e.speed / 250));
      actors.burst((c.x + (copById(e.by)?.x ?? c.x)) / 2, (c.y + (copById(e.by)?.y ?? c.y)) / 2, 0.8, C.amber, 25);
      audio.crash(e.speed * 1.5);
      break;
    case 'shot':
      audio.shot();
      break;
    case 'hit': {
      const k = copById(e.by);
      if (k) actors.burst(k.x, k.y, 1, C.ghost, 12);
      break;
    }
    case 'wrecked': {
      const k = copById(e.by);
      if (k) {
        actors.burst(k.x, k.y, 1, C.amber, 90);
        actors.burst(k.x, k.y, 2, C.axiom, 40);
      }
      chase.kick(0.5);
      audio.boom();
      hud.toast(`PATRULLA FUERA<small>+${250 * (1 + wantedLevel(run))}</small>`, 1.2);
      break;
    }
    case 'crunch':
      chase.kick(Math.min(0.7, e.speed / 300));
      actors.burst(c.x, c.y, 0.8, C.amber, 20);
      audio.crash(e.speed);
      break;
    case 'smash':
      actors.burst(e.x, e.y, 1, e.kind === 'lamp' ? C.ghost : C.amber, e.kind === 'lamp' ? 18 : 8);
      audio.crash(e.kind === 'lamp' ? 160 : 90);
      break;
    case 'walkerHit':
      actors.burst(c.x, c.y, 1, C.ghost, 14);
      audio.boing();
      break;
    case 'roadblock':
      hud.toast('CONTROL POLICIAL<small>busca el hueco o atraviesa las vallas</small>', 1.8);
      break;
    case 'rider':
      hud.toast(e.kind === 'bike' ? 'MOTOS AXIOM<small>te alcanzan por detrás</small>' : 'PATRULLA EN PATINETE<small>te siguen la pista</small>', 1.4);
      break;
    case 'trooperShot':
      audio.zap();
      break;
    case 'blasted':
      chase.kick(0.25);
      actors.burst(c.x, c.y, 1, 0xff3a6a, 10);
      break;
    case 'trooperHit':
      actors.burst(c.x, c.y, 1.2, C.axiom, 16);
      audio.boing();
      break;
    case 'trooperDown': {
      const t = run.troopers.find((k) => k.id === e.by);
      if (t) actors.burst(t.x, t.y, 1.2, C.axiom, 20);
      break;
    }
    case 'heli':
      if (e.what === 'arrived') hud.toast('HELICÓPTERO<small>escóndete en un túnel</small>', 2);
      else if (e.what === 'down') {
        hud.toast(`¡HELICÓPTERO ABATIDO!<small>+600</small>`, 2);
        audio.boom();
        chase.kick(0.6);
      } else if (e.what === 'hit') actors.burst(run.heli.x, run.heli.y, 18, C.amber, 6);
      else if (e.what === 'crashed') {
        actors.burst(run.heli.x, run.heli.y, 1, C.amber, 120);
        audio.boom();
      }
      break;
    case 'repair':
      actors.burst(e.x, e.y, 1.5, 0x3dff9a, 30);
      audio.heal();
      hud.toast(`REPARADO<small>+${Math.round(e.amount)} chasis</small>`, 1.2);
      break;
    case 'tunnel':
      if (e.inside && run.drones.some((d) => d.state === 'chase')) hud.toast('TÚNEL<small>los drones te pierden</small>', 1.4);
      break;
    case 'takedown':
      hud.toast('¡EMBESTIDA!', 1.2);
      break;
    case 'droneHit': {
      const d = droneById(e.by);
      if (d) actors.burst(d.x, d.y, 5, C.ghost, 10);
      break;
    }
    case 'droneDown': {
      const d = droneById(e.by);
      if (d) actors.burst(d.x, d.y, 5, C.axiom, 60);
      chase.kick(0.4);
      audio.downed();
      break;
    }
    case 'zap':
      chase.kick(0.3);
      actors.burst(c.x, c.y, 1, C.axiom, 20);
      audio.downed();
      break;
    case 'alarm':
      audio.alarm();
      break;
    case 'level':
      if (e.level > 0) hud.toast(`${'★'.repeat(e.level)}<small>${LEVEL_TEXT[e.level]}</small>`, 2.2);
      audio.alarm();
      break;
    case 'busted':
    case 'destroyed':
      if (e.type === 'destroyed') {
        actors.burst(c.x, c.y, 1, C.amber, 150);
        actors.burst(c.x, c.y, 2, C.ghost, 60);
        audio.boom();
      }
      chase.kick(1);
      endRun(e.type === 'busted' ? 'DETENIDO' : 'DESTRUIDO');
      break;
  }
}

/** @param {string} title */
function endRun(title) {
  const record = run.score > best;
  best = Math.max(best, run.score);
  try {
    localStorage.setItem(BEST_KEY, String(Math.floor(best)));
  } catch {
    // ignore, see above
  }
  const s = Math.floor(run.time);
  hud.banner(
    `${title}<br><b>${Math.floor(run.score).toLocaleString('es-ES')}</b>${record ? ' · ¡RÉCORD!' : ''}` +
      `<small><br>${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} huyendo · ${run.wrecks} patrullas fuera · ${isTouch() ? 'toca aquí' : 'R'} para volver a huir</small>`,
  );
}

/** One rendered frame. @param {number} dt seconds @param {number} now seconds */
function tick(dt, now) {
  if (input.took('KeyR')) {
    run = newRun();
    hud.banner('');
  }
  const ctl = input.controls();
  advance(clock, dt, (step) => stepEscape(run, ctl, step).forEach(onEvent));

  actors.sync(run, dt, now, droneBoost(run.wanted));
  props.sync(run.props);
  kits.sync(run.kits, now);
  policeView.sync(run, dt, now);
  roadblocks.sync(run.barriers, now);
  chase.update(run.car, dt);
  if (overview) {
    camera.position.set(...overview.from);
    camera.lookAt(...overview.to);
  }
  rain.update(camera.position, dt, isCovered(def, camera.position.x / S, camera.position.z / S));
  city.update(dt, now);
  sky.set(daylight(now + hourOffset));
  lens.uniforms.time.value = now;
  lens.uniforms.speed.value = Math.min(1, speedOf(run.car) / 300);
  hud.update(run, best, dt);
  audio.engine(speedOf(run.car), ctl.throttle > 0 && run.phase === 'running');
  const nearest = Math.min(Infinity, ...run.cops.filter((k) => k.state === 'chase').map((k) => Math.hypot(k.car.x - run.car.x, k.car.y - run.car.y)));
  audio.siren(nearest, now);
  composer.render();
}

// ?capture also turns off the real-time loop so a script can step frames at a fixed rate
// and record smooth video even on a slow, GPU-less machine.
let virtualNow = 0;
/** Fixed camera for screenshots, set from the capture hook. @type {{ from: [number, number, number], to: [number, number, number] } | null} */
let overview = null;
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
        for (let t = 0; t < seconds; t += clock.step) stepEscape(run, ctl, clock.step).forEach(onEvent);
      }
    : undefined,
  /** Pins the camera somewhere (world units), for overview shots. Null gives it back to the car. */
  view: capture
    ? (/** @type {[number, number, number] | null} */ from, /** @type {[number, number, number]} */ to) => (overview = from ? { from, to } : null)
    : undefined,
  /** Sets up a checkpoint ahead on the next step, for recordings. */
  block: capture ? () => (run.blockIn = 0) : undefined,
  /** Sets the wanted meter (0-100), to record the later police waves. */
  heat: capture ? (/** @type {number} */ v) => (run.wanted.value = v) : undefined,
  /** Moves the car, for recording shots of a given spot. */
  place: capture
    ? (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ angle) => Object.assign(run.car, { x, y, angle, vx: 0, vy: 0 })
    : undefined,
  snapshot: () => ({
    phase: run.phase,
    time: run.time,
    score: run.score,
    hp: run.hp,
    wanted: wantedLevel(run),
    cops: activeCops(run),
    bolts: run.weapon.bolts.length,
    car: { x: run.car.x, y: run.car.y, angle: run.car.angle, speed: speedOf(run.car) },
    police: run.cops.map((k) => ({ x: k.car.x, y: k.car.y, state: k.state })),
    traffic: { cars: run.civs.length, walkers: run.walkers.length },
    nearestWalker: Math.min(Infinity, ...run.walkers.map((w) => Math.hypot(w.x - run.car.x, w.y - run.car.y))),
  }),
};
