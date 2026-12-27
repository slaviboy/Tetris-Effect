import { describe, expect, it } from 'vitest';
import { MOD_IDS } from './config';
import type { Objective } from './objectives';
import { bonusText, gaugeText, objectiveText, progressText, seconds, warningText } from './words';

const color = (): string => 'cyan';
const task = (o: Pick<Objective, 'kind' | 'target'> & Partial<Objective>): Objective => ({ pieces: 0, points: 0, gainMs: 0, ...o });

describe('words of the modes', () => {
  it('says a task as an order', () => {
    expect(objectiveText(task({ kind: 'lines', target: 1 }), color)).toBe('Clear 1 line');
    expect(objectiveText(task({ kind: 'lines', target: 8 }), color)).toBe('Clear 8 lines');
    expect(objectiveText(task({ kind: 'atOnce', target: 2, lines: 3 }), color)).toBe('Clear 3 lines at once twice');
    expect(objectiveText(task({ kind: 'color', target: 12, piece: 'I' }), color)).toBe('Clear 12 cyan blocks');
    expect(objectiveText(task({ kind: 'piece', target: 3, piece: 'T' }), color)).toBe('Clear 3 lines with the T');
    expect(objectiveText(task({ kind: 'spin', target: 1 }), color)).toBe('Clear with a T-spin');
    expect(objectiveText(task({ kind: 'empty', target: 1 }), color)).toBe('Empty the well');
  });

  it('counts a task towards its target, and the height of the stack downwards', () => {
    expect(progressText({ objective: task({ kind: 'color', target: 12, piece: 'I' }), progress: 3, index: 0, of: 0, piecesLeft: -1 })).toBe('3 of 12');
    expect(progressText({ objective: task({ kind: 'low', target: 2 }), progress: 1, index: 0, of: 0, piecesLeft: -1 })).toBe('1 row high');
  });

  it('labels a counter by what happens next', () => {
    expect(gaugeText({ id: 'garbage', unit: 'ms', value: 3200, max: 9000, warn: false })).toEqual({ label: 'Next row', value: 'in 4 s' });
    expect(gaugeText({ id: 'mystery', unit: 'pieces', value: 1, max: 6, warn: false })).toEqual({ label: 'Next surprise', value: 'in 1 piece' });
    expect(gaugeText({ id: 'upsideDown', unit: 'lines', value: 0, max: 10, warn: true })).toEqual({ label: 'Turns over', value: 'now' });
    expect(gaugeText({ id: 'infection', unit: 'count', value: 7, max: 40, warn: false })).toEqual({ label: 'Infected blocks', value: '7 of 40' });
    expect(seconds(0)).toBe('0 s');
    expect(seconds(1)).toBe('1 s');
  });

  it('has a sign for every modifier, and no empty one', () => {
    for (const id of MOD_IDS) expect(warningText(id).length, id).toBeGreaterThan(3);
  });

  it('calls out what a player earned, and leaves small change to the score', () => {
    const bonus = (id: 'explosion' | 'chain' | 'puzzle' | 'clock' | 'round', value: number): string | null => bonusText({ type: 'bonus', tick: 0, id, value, points: 100 });
    expect(bonus('explosion', 2)).toBeNull();
    expect(bonus('explosion', 5)).toBe('Blast');
    expect(bonus('explosion', 14)).toBe('Big blast');
    expect(bonus('chain', 3)).toBe('Chain ×3');
    expect(bonus('puzzle', 1)).toBe('Puzzle solved');
    expect(bonus('puzzle', 4)).toBe('4 puzzles solved');
    expect(bonus('round', 2)).toBe('Round 2 done');
    expect(bonus('clock', 5)).toBeNull();
  });
});
