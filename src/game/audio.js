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
  /** @type {OscillatorNode | null} */
  let siren = null;
  /** @type {GainNode | null} */
  let sirenGain = null;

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
    // Siren: one oscillator, two tones alternated from update(), volume by the nearest patrol car.
    siren = ctx.createOscillator();
    siren.type = 'triangle';
    sirenGain = ctx.createGain();
    sirenGain.gain.value = 0;
    siren.connect(sirenGain).connect(ctx.destination);
    siren.start();
  }
  addEventListener('keydown', start, { once: true });
  addEventListener('pointerdown', start, { once: true });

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
    /** Nitro: a filtered noise whoosh that rises and fades over the burn. */
    nitro() {
      if (!ctx) return;
      const len = 2.6;
      const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 1.2;
      const t = ctx.currentTime;
      f.frequency.setValueAtTime(300, t);
      f.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
      f.frequency.exponentialRampToValueAtTime(700, t + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start();
      blip(90, 0.4, 'sawtooth', 0.12);
    },
    /** Rising three-note chime for a repair kit. */
    heal() {
      if (!ctx) return;
      [523, 659, 784].forEach((f, i) => {
        const o = /** @type {AudioContext} */ (ctx).createOscillator();
        const g = /** @type {AudioContext} */ (ctx).createGain();
        const t = /** @type {AudioContext} */ (ctx).currentTime + i * 0.07;
        o.type = 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.connect(g).connect(/** @type {AudioContext} */ (ctx).destination);
        o.start(t);
        o.stop(t + 0.32);
      });
    },
    /** @param {number} speed px/s @param {boolean} throttle */
    engine(speed, throttle) {
      if (!ctx || !engine || !engineGain) return;
      engine.frequency.setTargetAtTime(40 + speed * 0.35 + (throttle ? 15 : 0), ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(0.03 + Math.min(0.04, speed / 6000), ctx.currentTime, 0.1);
    },
    /** @param {number} distance px to the nearest patrol car (Infinity = none) @param {number} now seconds */
    siren(distance, now) {
      if (!ctx || !siren || !sirenGain) return;
      const near = Math.max(0, 1 - distance / 700);
      siren.frequency.setTargetAtTime(Math.floor(now * 2.5) % 2 ? 660 : 880, ctx.currentTime, 0.02);
      sirenGain.gain.setTargetAtTime(near * near * 0.05, ctx.currentTime, 0.2);
    },
    shot: () => blip(900, 0.12, 'square', 0.05),
    /** Enemy rifle: lower and buzzier than yours. */
    zap: () => blip(420, 0.15, 'sawtooth', 0.035),
    crash: (/** @type {number} */ strength) => blip(120, 0.3, 'triangle', Math.min(0.3, strength / 800)),
    alarm: () => blip(700, 0.4, 'sawtooth', 0.06),
    downed: () => blip(300, 0.5, 'square', 0.08),
    /** Cartoon spring for a robot sent flying. */
    boing: () => {
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(220, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
      g.gain.setValueAtTime(0.12, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.35);
    },
    boom: () => {
      blip(90, 0.9, 'sawtooth', 0.2);
      blip(55, 1.2, 'triangle', 0.25);
    },
  };
}
