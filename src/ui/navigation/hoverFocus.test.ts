import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MouseEvent } from 'react';

/** The window as far as this module needs it: it hears of moves. */
let heard: ((e: { clientX: number; clientY: number }) => void) | undefined;
let hoverFocus: (e: MouseEvent<HTMLElement>) => void;
let clock = 0;

beforeAll(async () => {
  vi.stubGlobal('window', { addEventListener: (kind: string, fn: typeof heard) => kind === 'pointermove' && (heard = fn) });
  ({ hoverFocus } = await import('./hoverFocus'));
  vi.unstubAllGlobals();
});
beforeEach(() => {
  clock += 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

const moved = (x: number, y: number): void => heard!({ clientX: x, clientY: y });
/** An item is entered with the pointer at a place; whether it took the focus. */
const entered = (x: number, y: number): boolean => {
  const focus = vi.fn();
  hoverFocus({ currentTarget: { focus }, clientX: x, clientY: y } as unknown as MouseEvent<HTMLElement>);
  return focus.mock.calls.length > 0;
};

describe('focus follows the mouse', () => {
  test('not before anything is known of the pointer', () => {
    expect(entered(300, 200)).toBe(false);
  });

  test('when the move is told first', () => {
    moved(100, 100);
    expect(entered(100, 100)).toBe(true);
  });

  test('when entering is told before the move', () => {
    moved(100, 100);
    clock += 5000;
    expect(entered(256, 550)).toBe(true);
  });

  test('but not when a list moves under a mouse that rests', () => {
    moved(256.4, 550.6);
    clock += 5000;
    expect(entered(256, 550)).toBe(false);
  });
});
