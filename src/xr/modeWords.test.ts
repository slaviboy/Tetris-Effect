import { describe, expect, it } from 'vitest';
import { emptyStatus, type ModStatus } from '../game/mods/modifier';
import { modeWarning, modeWords } from './modeWords';

const says = (s: Partial<ModStatus>): readonly (readonly [string, string])[] => modeWords({ ...emptyStatus(), ...s }, () => 'cyan');

describe('what a mode says in the headset', () => {
  it('is nothing for a game without modifiers of its own', () => {
    expect(says({})).toEqual([]);
    expect(modeWarning(emptyStatus())).toBe('');
  });

  it('is its task, how far it is and what is left for it', () => {
    const objective = { objective: { kind: 'color', target: 12, piece: 'I', pieces: 20, points: 0, gainMs: 0 }, progress: 3, index: 2, of: 15, piecesLeft: 8 } as const;
    expect(says({ objective })).toEqual([['Task 3 of 15', 'Clear 12 cyan blocks'], ['', '3 of 12, 8 pieces left']]);
    expect(says({ objective: { ...objective, of: 0, piecesLeft: -1 } })).toEqual([['Task 3', 'Clear 12 cyan blocks'], ['', '3 of 12']]);
  });

  it('is what acts, what comes next and the chances', () => {
    expect(says({ acting: [{ spec: { id: 'size', size: 'giant' }, left: 7200, ms: 15_000 }] })).toEqual([['Now', 'Giant pieces, 8 s']]);
    expect(says({ gauges: [{ id: 'garbage', unit: 'ms', value: 3000, max: 9000, warn: false }], lives: { left: 2, of: 3 } })).toEqual([['Next row', 'in 3 s'], ['Chances', '2 of 3']]);
    expect(says({ gauges: [{ id: 'garbage', unit: 'ms', value: 3000, max: 9000, warn: false }], pendingRows: 2 })).toEqual([['Next row', '2 coming']]);
  });

  it('is the state of the power-ups', () => {
    const slot = { cost: 30, cooldownMs: 18_000, actingMs: 0, cooldown: 0, acting: 0, ready: false };
    const energy = { value: 28, max: 100, slots: [{ ...slot, id: 'shield', cost: 25, ready: true }, { ...slot, id: 'bomb', cooldown: 11_500 }, { ...slot, id: 'lineCleaner' }] } as const;
    expect(says({ energy })).toEqual([['Energy', '28 of 100'], ['', 'Shield: ready'], ['', 'Bomb: in 12 s'], ['', 'Row: needs 30']]);
  });

  it('warns of what happens to the whole well', () => {
    expect(modeWarning({ ...emptyStatus(), gauges: [{ id: 'gravityFlip', unit: 'ms', value: 2100, max: 20_000, warn: true, warnMs: 3000 }] })).toBe('Gravity turns round: 3');
  });
});
