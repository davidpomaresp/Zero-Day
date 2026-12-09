// @ts-check
import * as THREE from 'three';
import { S } from './space.js';
import { castRay } from '../core/grid.js';

/**
 * Third-person camera that trails the car. It sits further back and widens its
 * field of view with speed, which sells the speed more than the speed itself.
 * Buildings are taller than the camera, so it never goes through a wall:
 * it moves in along the same ray the drones use for line of sight.
 * @param {THREE.PerspectiveCamera} cam
 * @param {import('../core/grid.js').Grid} grid
 * @param {(x: number, y: number) => number} [ceiling] highest the camera may go at a spot (core pixels), for tunnels
 * @param {(x: number, y: number) => number} [floor] ground height under the car (world units), for roads that climb
 */
export function createChaseCamera(cam, grid, ceiling = () => Infinity, floor = () => 0) {
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let shake = 0;
  let first = true;
  return {
    /** @param {number} amount */
    kick(amount) {
      shake = Math.min(1, shake + amount);
    },
    /** @param {import('../core/car.js').Car} car @param {number} dt */
    update(car, dt) {
      const speed = Math.hypot(car.vx, car.vy);
      const fx = Math.cos(car.angle);
      const fy = Math.sin(car.angle);
      // Look along the velocity when sliding, so drifts read clearly.
      const dirX = speed > 40 ? car.vx / speed : fx;
      const dirY = speed > 40 ? car.vy / speed : fy;
      let bx = (fx + dirX) / 2;
      let by = (fy + dirY) / 2;
      const bl = Math.hypot(bx, by) || 1;
      bx /= bl;
      by /= bl;
      const want = (9 + speed * 0.012) / S; // in core pixels
      const room = castRay(grid, car.x, car.y, Math.atan2(-by, -bx), want + 12) - 12;
      const back = Math.max(14, Math.min(want, room)) * S;
      // When a wall forces the camera in, it climbs instead, so the car never fills the screen.
      const squeezed = Math.max(0, want - Math.max(14, room)) * S;
      const ground = floor(car.x, car.y);
      const target = new THREE.Vector3((car.x - bx * back / S) * S, ground + 4.2 + speed * 0.004 + squeezed * 1.1, (car.y - by * back / S) * S);
      target.y = Math.min(target.y, ceiling(car.x, car.y), ceiling(target.x / S, target.z / S));
      const aim = new THREE.Vector3((car.x + fx * 40) * S, ground + 1.2, (car.y + fy * 40) * S);
      if (first) {
        pos.copy(target);
        look.copy(aim);
        first = false;
      }
      const k = 1 - Math.exp(-6 * dt);
      pos.lerp(target, k);
      // Never lag up into a roof.
      pos.y = Math.min(pos.y, ceiling(car.x, car.y), ceiling(pos.x / S, pos.z / S));
      look.lerp(aim, 1 - Math.exp(-10 * dt));
      cam.position.copy(pos);
      if (shake > 0) {
        cam.position.x += (Math.random() - 0.5) * shake;
        cam.position.y += (Math.random() - 0.5) * shake;
        shake = Math.max(0, shake - dt * 3);
      }
      cam.lookAt(look);
      const fov = 62 + Math.min(18, speed * 0.06);
      if (Math.abs(cam.fov - fov) > 0.05) {
        cam.fov += (fov - cam.fov) * k;
        cam.updateProjectionMatrix();
      }
    },
  };
}
