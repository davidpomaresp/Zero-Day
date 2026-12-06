// @ts-check
// Time of day. Pure numbers so tests and the renderer agree on what hour it is.
// The city is mostly night: a long night, a quick dawn, a short day and a dusk.

export const DAY = Object.freeze({
  length: 360, // seconds for a full cycle
  dawn: 0.55, // fraction of the cycle where dawn starts
  day: 0.65,
  dusk: 0.9,
});

const smooth = (/** @type {number} */ t) => t * t * (3 - 2 * t);

/**
 * How much daylight there is at time t, from 0 (night) to 1 (noon),
 * plus how "golden hour" it is, which peaks halfway through dawn and dusk.
 * @param {number} t seconds since the game started
 */
export function daylight(t) {
  const p = (((t / DAY.length) % 1) + 1) % 1;
  let light = 0;
  if (p >= DAY.dawn && p < DAY.day) light = smooth((p - DAY.dawn) / (DAY.day - DAY.dawn));
  else if (p >= DAY.day && p < DAY.dusk) light = 1;
  else if (p >= DAY.dusk) light = 1 - smooth((p - DAY.dusk) / (1 - DAY.dusk));
  return { light, golden: 4 * light * (1 - light) };
}

