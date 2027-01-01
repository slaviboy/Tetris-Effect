import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../game/core/types';
import { describeEvents } from './feedback';

const clear = (over: Partial<Extract<GameEvent, { type: 'lineClear' }>> = {}): GameEvent => ({
  type: 'lineClear', tick: 1, piece: 'I', kind: 'double', lines: 2, size: 2, spin: 'none', rows: [0, 1], cells: [], combo: 0, backToBack: false, backToBackCount: 0, perfectClear: false,
  score: { base: 300, comboBonus: 0, perfectClearBonus: 0, total: 300 },
  ...over,
} as unknown as GameEvent);

const titles = (events: readonly GameEvent[], chain = false): string[] => describeEvents(events, chain).map((c) => c.title);

describe('call-outs', () => {
  it('ordinary games say what they always said', () => {
    expect(titles([clear()])).toEqual(['Double']);
    expect(titles([clear({ lines: 1, kind: 'single' })])).toEqual([]);
    expect(titles([clear({ combo: 3 })])).toEqual(['Double', 'Combo ×3']);
    expect(titles([{ type: 'levelUp', tick: 1, level: 4 } as GameEvent])).toEqual(['Level 4']);
  });

  it('a chain that is counted beside the well is not called out as well', () => {
    expect(titles([clear({ combo: 3 })], true)).toEqual(['Double']);
  });

  it('a surprise says what it does, a mode that begins only its name', () => {
    const start = (surprise: boolean): GameEvent => ({ type: 'modStart', tick: 1, id: 'noHold', spec: { id: 'noHold' }, surprise, ms: 0 } as unknown as GameEvent);
    expect(describeEvents([start(true)])[0]!.detail).not.toBe('');
    expect(describeEvents([start(false)])[0]!.detail).toBe('');
  });

  it('a solved task takes the place of the clear that solved it', () => {
    const reward = (id: 'objective' | 'puzzle'): GameEvent => ({ type: 'bonus', tick: 1, id, value: 1, points: 500 });
    expect(titles([clear({ combo: 2 }), reward('objective')])).toEqual(['Task done']);
    expect(titles([clear({ perfectClear: true }), reward('puzzle')])).toEqual(['Puzzle solved']);
    // A perfect clear is worth its own word everywhere else.
    expect(titles([clear({ perfectClear: true }), reward('objective')])).toEqual(['Perfect Clear', 'Task done']);
  });

  it('a power-up says what it asks for; one that is ready or denied is only heard', () => {
    const ability = (state: 'used' | 'denied' | 'ready' | 'ended'): GameEvent => ({ type: 'ability', tick: 1, id: 'bomb', state });
    expect(describeEvents([ability('used')])).toMatchObject([{ title: 'Bomb', detail: 'Steer it and drop it', tone: 'power' }]);
    expect(titles([ability('denied'), ability('ready'), ability('ended')])).toEqual([]);
  });

  it('the last chance is called by its name', () => {
    const life = (left: number): GameEvent => ({ type: 'life', tick: 1, left });
    expect(titles([life(2), life(1), life(0)])).toEqual(['2 chances left', 'Last chance']);
  });
});
