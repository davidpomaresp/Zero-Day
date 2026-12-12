// @ts-check

/** Phones and tablets: a finger is the only pointer, or the screen reports touch. */
export const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

/**
 * Keyboard state, plus on-screen buttons on touch screens. Reads by `code`, so it works
 * the same on Spanish and US layouts; the buttons just press the same codes.
 */
export function createInput() {
  /** @type {Set<string>} */
  const down = new Set();
  /** @type {Set<string>} */
  const pressed = new Set();
  const press = (/** @type {string} */ code) => {
    if (!down.has(code)) pressed.add(code);
    down.add(code);
  };
  addEventListener('keydown', (e) => {
    press(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  if (isTouch()) touchPad(down, press);

  const any = (/** @type {string[]} */ ...codes) => codes.some((c) => down.has(c));
  return {
    /** @returns {import('../core/car.js').Controls} */
    controls: () => ({
      throttle: (any('ArrowUp', 'KeyW') ? 1 : 0) - (any('ArrowDown', 'KeyS') ? 1 : 0),
      steer: (any('ArrowRight', 'KeyD') ? 1 : 0) - (any('ArrowLeft', 'KeyA') ? 1 : 0),
      handbrake: any('Space'),
      fire: any('KeyX', 'KeyJ'),
      boost: any('ShiftLeft', 'ShiftRight', 'KeyN'),
    }),
    /** True once per key press. */
    took: (/** @type {string} */ code) => pressed.delete(code),
  };
}

/**
 * Touch buttons: steering on the left thumb, gas and brake on the right, with fire,
 * nitro and drift above them. Each finger presses whatever button is under it, so you
 * can slide from left to right without lifting. Tapping the end-of-run banner restarts.
 * @param {Set<string>} down @param {(code: string) => void} press
 */
function touchPad(down, press) {
  document.body.classList.add('touch');
  const pad = document.createElement('div');
  pad.id = 'pad';
  /** [code, label, class] */
  const buttons = [
    ['ArrowLeft', '◀', 'steer left'], ['ArrowRight', '▶', 'steer right'],
    ['ArrowUp', 'GAS', 'pedal gas'], ['ArrowDown', 'FRENO', 'pedal brake'],
    ['KeyX', 'FUEGO', 'small fire'], ['ShiftLeft', 'NITRO', 'small nitro'], ['Space', 'DERRAPE', 'small drift'],
  ];
  for (const [code, label, cls] of buttons) {
    const b = document.createElement('div');
    b.className = `btn ${cls}`;
    b.dataset.code = code;
    b.textContent = label;
    pad.appendChild(b);
  }
  document.body.appendChild(pad);
  const turn = document.createElement('div');
  turn.id = 'turn';
  turn.textContent = 'Gira el móvil para jugar';
  document.body.appendChild(turn);

  /** Which code each finger holds. @type {Map<number, string>} */
  const fingers = new Map();
  const sync = () => {
    const held = new Set(fingers.values());
    for (const [code] of buttons) {
      const el = /** @type {HTMLElement} */ (pad.querySelector(`[data-code="${code}"]`));
      el.classList.toggle('on', held.has(code));
      if (held.has(code)) press(code);
      else down.delete(code);
    }
  };
  const at = (/** @type {PointerEvent} */ e) => {
    const el = /** @type {HTMLElement | null} */ (document.elementFromPoint(e.clientX, e.clientY));
    return el?.dataset.code ?? null;
  };
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const code = at(e);
    if (code) fingers.set(e.pointerId, code);
    sync();
  });
  pad.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const code = at(e);
    if (code) fingers.set(e.pointerId, code);
    else fingers.delete(e.pointerId);
    sync();
  });
  const lift = (/** @type {PointerEvent} */ e) => {
    fingers.delete(e.pointerId);
    sync();
  };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);
  // No zoom, no long-press menu, no scrolling the page while driving.
  for (const t of ['touchstart', 'touchmove', 'contextmenu']) addEventListener(t, (e) => e.preventDefault(), { passive: false });
  const banner = document.getElementById('banner');
  banner?.addEventListener('pointerdown', () => {
    press('KeyR');
    setTimeout(() => down.delete('KeyR'), 50);
  });
}
