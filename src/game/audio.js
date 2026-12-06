// @ts-check

/**
 * Tiny synthesized sound: an engine hum whose pitch follows speed, a zap for shots
 * and a thump for crashes. No audio files. Browsers only allow sound after a key press.
 */
export function createAudio() {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {OscillatorNode | null} */
  let engine = null;
  /** @type {GainNode | null} */
  let engineGain = null;

  function start() {
    if (ctx) return;
    ctx = new AudioContext();
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.04;
    engine.connect(filter).connect(engineGain).connect(ctx.destination);
    engine.start();
  }
  addEventListener('keydown', start, { once: true });

  /** @param {number} freq @param {number} dur @param {OscillatorType} type @param {number} vol */
  function blip(freq, dur, type, vol) {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * 0.3, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  }

  return {
    /** @param {number} speed px/s @param {boolean} throttle */
    engine(speed, throttle) {
      if (!ctx || !engine || !engineGain) return;
      engine.frequency.setTargetAtTime(40 + speed * 0.35 + (throttle ? 15 : 0), ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(0.03 + Math.min(0.04, speed / 6000), ctx.currentTime, 0.1);
    },
    shot: () => blip(900, 0.12, 'square', 0.05),
    crash: (/** @type {number} */ strength) => blip(120, 0.3, 'triangle', Math.min(0.3, strength / 800)),
    alarm: () => blip(700, 0.4, 'sawtooth', 0.06),
    downed: () => blip(300, 0.5, 'square', 0.08),
  };
}
