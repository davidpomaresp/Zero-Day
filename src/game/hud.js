// @ts-check
import { heat } from '../core/zone.js';
import { alertLevel } from '../core/alert.js';
import { speedOf } from '../core/car.js';

/** DOM overlay. Text is plain HTML: crisp at any resolution and easy to style. */
export function createHud() {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const objective = $('objective');
  const speed = $('speed');
  const alert = $('alert');
  const chase = $('chase');
  const banner = $('banner');
  return {
    /** @param {import('../core/zone.js').Zone} z */
    update(z) {
      const h = heat(z);
      objective.textContent = { toNode: 'Llega al nodo', returning: h ? 'Despista a la policía' : 'Vuelve al garaje', done: 'Hecho' }[z.phase];
      speed.textContent = String(Math.round(speedOf(z.car) * 0.6));
      const level = alertLevel(z.alert);
      alert.innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
      chase.textContent = h ? `PERSECUCIÓN ×${h}` : '';
      document.body.classList.toggle('hot', level >= 3);
    },
    /** @param {string} text */
    banner(text) {
      banner.innerHTML = text;
      banner.hidden = !text;
    },
  };
}
