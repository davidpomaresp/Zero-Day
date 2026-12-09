// @ts-check
import { wantedLevel, activeCops, ESCAPE } from '../core/escape.js';
import { speedOf } from '../core/car.js';

/** DOM overlay. Text is plain HTML: crisp at any resolution and easy to style. */
export function createHud() {
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const score = $('score');
  const best = $('best');
  const time = $('time');
  const speed = $('speed');
  const wanted = $('wanted');
  const chase = $('chase');
  const hp = $('hp');
  const nitro = $('nitro');
  const banner = $('banner');
  const toast = $('toast');
  let toastFor = 0;
  return {
    /** @param {import('../core/escape.js').Escape} e @param {number} bestScore @param {number} dt */
    update(e, bestScore, dt) {
      score.textContent = Math.floor(e.score).toLocaleString('es-ES');
      best.textContent = Math.floor(Math.max(bestScore, e.score)).toLocaleString('es-ES');
      const s = Math.floor(e.time);
      time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      speed.textContent = String(Math.round(speedOf(e.car) * 0.6));
      const level = wantedLevel(e);
      wanted.innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
      const n = activeCops(e);
      chase.textContent = n ? `PATRULLAS ×${n}` : '';
      hp.style.width = `${(e.hp / ESCAPE.hp) * 100}%`;
      hp.classList.toggle('low', e.hp < 30);
      const nit = e.nitro;
      nitro.style.width = `${(nit.burn > 0 ? nit.burn / ESCAPE.nitro.burn : nit.charge) * 100}%`;
      nitro.classList.toggle('ready', nit.charge >= 1 && nit.burn === 0);
      nitro.classList.toggle('burn', nit.burn > 0);
      document.body.classList.toggle('hot', level >= 3);
      toastFor -= dt;
      toast.hidden = toastFor <= 0;
    },
    /** @param {string} html */
    banner(html) {
      banner.innerHTML = html;
      banner.hidden = !html;
    },
    /** Short message in the middle of the screen. @param {string} html */
    toast(html, seconds = 1.6) {
      toast.innerHTML = html;
      toastFor = seconds;
      toast.hidden = false;
    },
  };
}
