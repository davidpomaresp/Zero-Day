// @ts-check
import { describe, it, expect } from 'vitest';
import { distanceField, downhill, stepsTo } from '../src/core/flow.js';
import { gridFrom, at } from './helpers.js';

const grid = gridFrom([
  '#######',
  '#.....#',
  '#.###.#',
  '#.#...#',
  '#######',
]);

describe('distance field', () => {
  const f = distanceField(grid, at(1, 1));

  it('counts steps around walls', () => {
    expect(stepsTo(f, grid, at(1, 1).x, at(1, 1).y)).toBe(0);
    expect(stepsTo(f, grid, at(5, 1).x, at(5, 1).y)).toBe(4);
    // (3, 3) is closer as the crow flies than it is by road
    expect(stepsTo(f, grid, at(3, 3).x, at(3, 3).y)).toBe(8);
  });

  it('marks walls and sealed-off tiles as -1', () => {
    expect(stepsTo(f, grid, at(3, 2).x, at(3, 2).y)).toBe(-1);
    const sealed = gridFrom(['#####', '#.#.#', '#####']);
    const g = distanceField(sealed, at(1, 1));
    expect(stepsTo(g, sealed, at(3, 1).x, at(3, 1).y)).toBe(-1);
    expect(downhill(g, sealed, at(3, 1).x, at(3, 1).y)).toBeNull();
  });

  it('downhill follows the road, not the straight line', () => {
    // From the dead end at (3, 3) the way out goes east, away from the target.
    const p = downhill(f, grid, at(3, 3).x, at(3, 3).y, 1);
    expect(p).toEqual(at(4, 3));
    expect(downhill(f, grid, at(5, 3).x, at(5, 3).y, 2)).toEqual(at(5, 1));
  });
});
