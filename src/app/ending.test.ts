import { describe, expect, it } from 'vitest';
import { Engine } from '../game/core/engine';
import { buildModeRules, getMode, type ModeId } from '../game/modes/modes';
import { timeLeft } from '../game/simulation/clock';
import { describeEnding, timeCounts, verdictOf } from './ending';

const time = (ms: number): string => `${ms} ms`;

function game(mode: ModeId, variant = getMode(mode).defaultVariant): Engine {
  const e = new Engine({ rules: buildModeRules(mode, variant), seed: 3 });
  e.start();
  return e;
}

/** Lets a game run into its end: pieces pile up, or time runs out. */
function lose(e: Engine): void {
  while (!e.isOver) {
    e.press('hardDrop');
    e.release('hardDrop');
    e.advanceTo(e.tick + 700);
  }
}

describe('the end of a game', () => {
  it('a stack that reached the top is a lost game', () => {
    const e = game('marathon');
    lose(e);
    expect(describeEnding(e, getMode('marathon'), 'blockOut', null, time)).toEqual({ title: 'Game over', detail: '', tone: 'lost' });
    expect(describeEnding(e, getMode('marathon'), 'blockOut', 1, time)).toEqual({ title: 'Game over', detail: 'New best score', tone: 'record' });
    expect(verdictOf(getMode('marathon'), '150', e.rules, 'blockOut')).toBe('The stack reached the top');
  });

  it('time that ran out is a finished game', () => {
    const e = game('ultra');
    expect(timeLeft(e)).toBeGreaterThan(60_000);
    e.advanceTo(1000);
    const left = timeLeft(e)!;
    e.advanceTo(2000);
    expect(left - timeLeft(e)!).toBe(1000);
    expect(verdictOf(getMode('ultra'), getMode('ultra').defaultVariant, e.rules, null)).toBe('Time is up');
  });

  it('a mode with a clock of its own runs out as well; one without time never does', () => {
    const e = game('countdown');
    const before = timeLeft(e)!;
    e.advanceTo(e.tick + 500);
    expect(before - timeLeft(e)!).toBe(500);
    expect(timeLeft(game('marathon'))).toBeNull();
    expect(verdictOf(getMode('countdown'), getMode('countdown').defaultVariant, e.rules, null)).toBe('Time is up');
  });

  it('lasting long is what counts in Survival, and is said', () => {
    const e = game('survival');
    lose(e);
    const mode = getMode('survival');
    expect(timeCounts(mode, false)).toBe(true);
    expect(describeEnding(e, mode, 'lockOut', null, time).detail).toBe(`You lasted ${e.tick} ms`);
    expect(describeEnding(e, mode, 'lockOut', e.tick - 1, time)).toMatchObject({ detail: 'New best time', tone: 'record' });
    expect(describeEnding(e, mode, 'lockOut', e.tick + 1, time)).toMatchObject({ detail: `You lasted ${e.tick} ms`, tone: 'lost' });
  });

  it('a race that was not finished has no time to be proud of', () => {
    const e = game('sprint', '40');
    lose(e);
    expect(timeCounts(getMode('sprint'), false)).toBe(false);
    expect(describeEnding(e, getMode('sprint'), 'blockOut', 999_999_999, time)).toEqual({ title: 'Game over', detail: '', tone: 'lost' });
    expect(verdictOf(getMode('sprint'), '40', e.rules, null)).toBe('40 Lines cleared');
  });

  it('modes with their own way to lose say so', () => {
    const e = game('purification');
    lose(e);
    expect(describeEnding(e, getMode('purification'), 'infected', null, time)).toEqual({ title: 'Infected', detail: 'Too much of the stack was infected', tone: 'lost' });
    expect(verdictOf(getMode('challenge'), 'x', e.rules, 'misses')).toBe('No chances left');
  });
});
