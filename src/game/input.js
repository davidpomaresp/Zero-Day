// @ts-check

/** Keyboard state. Reads by `code`, so it works the same on Spanish and US layouts. */
export function createInput() {
  /** @type {Set<string>} */
  const down = new Set();
  /** @type {Set<string>} */
  const pressed = new Set();
  addEventListener('keydown', (e) => {
    if (!down.has(e.code)) pressed.add(e.code);
    down.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());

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
