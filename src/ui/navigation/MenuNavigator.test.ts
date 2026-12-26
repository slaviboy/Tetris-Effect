import { describe, expect, test } from 'vitest';
import { findInDirection } from './MenuNavigator';

/** An item as far as the search needs it: a name and where it stands. */
const item = (name: string, left: number, top: number, width = 100, height = 20): { el: HTMLElement; rect: DOMRect } => ({ el: name as unknown as HTMLElement, rect: { left, top, width, height } as DOMRect });

describe('steps between menu items', () => {
  const list = [item('first', 0, 0), item('second', 0, 40), item('beside', 300, 40), item('third', 0, 80)];
  const from = (left: number, top: number): DOMRect => item('', left, top).rect;

  test('go to the nearest one in that direction', () => {
    expect(findInDirection(from(0, 40), list, 'down')).toBe('third');
    expect(findInDirection(from(0, 40), list, 'up')).toBe('first');
    expect(findInDirection(from(0, 40), list, 'right')).toBe('beside');
  });
  test('and nowhere when there is none', () => {
    expect(findInDirection(from(0, 0), [list[0]!], 'up')).toBeNull();
    expect(findInDirection(from(300, 40), list, 'right')).toBeNull();
  });
  test('stay in their row of a grid, and come down to its last world when the last row is shorter', () => {
    const grid = Array.from({ length: 10 }, (_, i) => item(`${i}`, (i % 4) * 120, Math.floor(i / 4) * 70, 100, 56));
    const at = (i: number): DOMRect => grid[i]!.rect;
    expect(findInDirection(at(1), grid, 'right')).toBe('2');
    expect(findInDirection(at(3), grid, 'right')).toBeNull();
    expect(findInDirection(at(2), grid, 'down')).toBe('6');
    expect(findInDirection(at(7), grid, 'down')).toBe('9');
  });
});
