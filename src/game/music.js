// @ts-check

/**
 * Highway music: a quiet Pacific Northwest drive. Fingerpicked steel-string guitar in
 * open voicings, a soft pad under it, the odd high note, and rain. All synthesized:
 * the guitar is Karplus-Strong (a burst of noise through a short, damped delay line),
 * rendered once per note into buffers, then played through a long reverb.
 * @param {AudioContext} ctx
 */
export function createMusic(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 3.2);
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  verb.connect(wet).connect(master);
  const dry = ctx.createGain();
  dry.gain.value = 0.7;
  dry.connect(master);

  const hz = (/** @type {number} */ m) => 440 * 2 ** ((m - 69) / 12);
  /** @type {Map<number, AudioBuffer>} */
  const strings = new Map();
  /** One plucked note, rendered on first use. @param {number} midi */
  const pluck = (midi) => {
    let b = strings.get(midi);
    if (b) return b;
    const rate = ctx.sampleRate, len = Math.floor(rate * 3.5);
    b = ctx.createBuffer(1, len, rate);
    const out = b.getChannelData(0);
    const period = Math.round(rate / hz(midi));
    const line = new Float32Array(period);
    // Pick noise, softened a little so it sounds like a thumb, not a pick.
    let last = 0;
    for (let i = 0; i < period; i++) {
      last = last * 0.5 + (Math.random() * 2 - 1) * 0.5;
      line[i] = last;
    }
    const damp = 0.996 - Math.max(0, midi - 60) * 0.0004;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const k = i % period;
      const v = line[k];
      out[i] = v;
      line[k] = damp * 0.5 * (v + prev);
      prev = v;
    }
    strings.set(midi, b);
    return b;
  };

  /** @param {number} midi @param {number} t @param {number} vol */
  const play = (midi, t, vol) => {
    const src = ctx.createBufferSource();
    src.buffer = pluck(midi);
    src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.002;
    const g = ctx.createGain();
    g.gain.value = vol;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    src.connect(tone).connect(g);
    g.connect(dry);
    g.connect(verb);
    src.start(t);
  };

  // D-major-ish open voicings: Dadd9, G6/9, Bm7(11), Asus4. Low to high, six "strings".
  const CHORDS = [
    [38, 45, 50, 52, 57, 62],
    [43, 50, 57, 59, 64, 62],
    [47, 54, 57, 62, 64, 66],
    [45, 52, 57, 62, 64, 69],
  ];
  // Travis-style picking, eight eighths a bar: thumb on the bass, fingers on top.
  const PATTERN = [0, 4, 2, 5, 1, 4, 3, 5];
  const MELODY = [74, 76, 78, 81, 83, 86];
  const beat = 60 / 74 / 2;

  // Pad: two soft detuned triangles per chord, swelling slowly.
  const pad = ctx.createGain();
  pad.gain.value = 0.0;
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 700;
  pad.connect(padFilter).connect(verb);
  /** @type {OscillatorNode[]} */
  const voices = [0, 1, 2].map((k) => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.detune.value = (k - 1) * 6;
    o.connect(pad);
    o.start();
    return o;
  });

  // Rain on the roof: filtered noise, very low.
  const noise = ctx.createBufferSource();
  noise.buffer = (() => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  noise.loop = true;
  const rainF = ctx.createBiquadFilter();
  rainF.type = 'bandpass';
  rainF.frequency.value = 2600;
  rainF.Q.value = 0.6;
  const rain = ctx.createGain();
  rain.gain.value = 0.035;
  noise.connect(rainF).connect(rain).connect(master);
  noise.start();

  let on = false;
  let next = 0;
  let step = 0;
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;

  // Look ahead a little and schedule notes on the audio clock, so timing never wobbles.
  const schedule = () => {
    while (next < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8) % 8;
      const chord = CHORDS[Math.floor(bar / 2) % 4];
      const i = step % 8;
      const string = PATTERN[i];
      // Thumb a touch louder, the rest relaxed, with human timing.
      const vol = (i % 2 === 0 ? 0.16 : 0.1) * (0.85 + Math.random() * 0.3);
      play(chord[string], next + (Math.random() - 0.5) * 0.012, vol);
      if (i === 0) {
        const t = next;
        voices.forEach((o, k) => o.frequency.setTargetAtTime(hz(chord[[0, 2, 4][k]] + 12), t, 0.6));
        pad.gain.setTargetAtTime(0.018, t, 1.5);
      }
      // Now and then a high note, as if someone hums along.
      if (bar >= 4 && (i === 3 || i === 6) && Math.random() < 0.35) play(MELODY[Math.floor(Math.random() * MELODY.length)], next + beat * 0.5, 0.07);
      next += beat * (i % 2 ? 0.94 : 1.06); // a little swing
      step++;
    }
  };

  return {
    /** @param {boolean} want */
    set(want) {
      if (want === on) return;
      on = want;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(want ? 0.9 : 0, t, want ? 1.2 : 0.6);
      if (want) {
        next = t + 0.3;
        step = 0;
        timer = setInterval(schedule, 80);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}

/** A long, dark room: noise decaying over `seconds`, a bit wider on the right. @param {AudioContext} ctx @param {number} seconds */
function impulse(ctx, seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3 * (c ? 0.9 : 1);
  }
  return b;
}
