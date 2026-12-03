// @ts-check
import { describe, it, expect } from 'vitest';
import { moveBox, castRay, hasLineOfSight, isSolidAt } from '../src/core/grid.js';
import { gridFrom, at } from './helpers.js';

const room = gridFrom([
  '######',
  '#....#',
  '#.#..#',
  '#....#',
  '######',
]);

describe('moveBox', () => {
  it('moves freely on open floor', () => {
    const b = { ...at(1, 1), half: 10 };
    moveBox(room, b, 5, 0);
    expect(b.x).toBe(53);
  });

  it('stops flush against a wall', () => {
    const b = { ...at(4, 1), half: 10 };
    const hit = moveBox(room, b, 30, 0);
    expect(hit.hitX).toBe(true);
    expect(b.x).toBe(5 * 32 - 10);
  });

  it('slides along a wall when moving diagonally into it', () => {
    const b = { x: 48, y: 32 + 10, half: 10 };
    const hit = moveBox(room, b, 4, -4);
    expect(hit.hitY).toBe(true);
    expect(b.x).toBe(52);
    expect(b.y).toBe(42);
  });

  it('treats out of bounds as wall', () => {
    expect(isSolidAt(room, -1, 40)).toBe(true);
    expect(isSolidAt(room, 40, 999)).toBe(true);
  });
});

describe('line of sight', () => {
  it('sees across open floor', () => {
    expect(hasLineOfSight(room, at(1, 1), at(4, 1))).toBe(true);
  });

  it('is blocked by a pillar', () => {
    expect(hasLineOfSight(room, at(1, 2), at(4, 2))).toBe(false);
  });

  it('castRay returns distance to the first wall', () => {
    const p = at(1, 1);
    expect(castRay(room, p.x, p.y, 0, 1000)).toBeCloseTo(5 * 32 - p.x);
    expect(castRay(room, p.x, p.y, 0, 50)).toBe(50);
  });
});
