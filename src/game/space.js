// @ts-check
// The core simulates on a flat 2D plane in pixels. The 3D world puts that plane on the ground:
// core x -> world x, core y -> world z, scaled down so a 32 px tile is 4 units.
export const S = 1 / 8;

/** @param {number} x @param {number} y @param {number} h */
export const toWorld = (x, y, h = 0) => /** @type {[number, number, number]} */ ([x * S, h, y * S]);

/** Core angle (0 = +x, growing toward +y) to a rotation about the world Y axis. */
export const yaw = (/** @type {number} */ angle) => -angle;
