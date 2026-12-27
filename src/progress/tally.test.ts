import { describe, expect, it } from 'vitest';
import { Engine } from '../game/core/engine';
import type { GameEvent } from '../game/core/types';
import { buildModeRules, getMode, type ModeId } from '../game/modes/modes';
import { choosePlacement } from '../game/ai/bot';
import { tap } from '../game/testing/play';
import { addTally, GameTally, type Counts, type Tally } from './tally';

/** A game played by the bot, a piece a second, with everything that happens in it counted. */
function played(modeId: ModeId, pieces: number, seed = 11): { readonly engine: Engine; readonly tally: Tally; readonly events: readonly GameEvent[] } {
  const mode = getMode(modeId);
  const engine = new Engine({ rules: buildModeRules(mode, mode.defaultVariant, {}), seed });
  const tally = new GameTally();
  const events: GameEvent[] = [];
  engine.start();
  for (let i = 0; i < pieces * 3 && !engine.isOver && engine.stats.pieces < pieces; i++) {
    const next = engine.tick + 1000;
    const choice = choosePlacement(engine);
    if (choice?.useHold) tap(engine, 'hold');
    for (const action of choice?.actions ?? []) tap(engine, action);
    engine.advanceTo(next);
    const now = engine.drainEvents();
    events.push(...now);
    tally.count(now);
  }
  return { engine, tally: tally.total(engine, engine.phase === 'complete'), events };
}

describe('the tally of a game', () => {
  it('has the numbers of the engine in it', () => {
    const { engine, tally } = played('marathon', 60);
    expect(tally).toMatchObject({ games: 1, wins: 0, pieces: engine.stats.pieces, lines: engine.lines, score: engine.score, level: engine.level, timeMs: engine.tick });
    expect(engine.lines).toBeGreaterThan(10);
  });

  it('counts what modifiers do', () => {
    const bombs = played('bomb', 160);
    expect(bombs.tally.bombs).toBe(bombs.events.filter((e) => e.type === 'explosion').length);
    expect(bombs.tally.bombs).toBeGreaterThan(5);
    expect(bombs.tally.blast).toBeGreaterThanOrEqual(1);
    const flips = played('gravityFlip', 160);
    expect(flips.tally.flips).toBe(flips.events.filter((e) => e.type === 'orientation' && e.kind === 'flip').length);
    expect(flips.tally.flips).toBeGreaterThan(2);
    const mystery = played('mystery', 120);
    expect(mystery.tally.surprises).toBeGreaterThan(5);
    const waves = played('purification', 160);
    expect(waves.tally.purified).toBeGreaterThan(5);
  });

  it('knows which power-ups were used, and not those that were refused', () => {
    const tally = new GameTally();
    const ability = (id: 'bomb' | 'freeze', state: 'used' | 'denied' | 'ended'): GameEvent => ({ type: 'ability', tick: 0, id, state });
    tally.count([ability('bomb', 'used'), ability('bomb', 'ended'), ability('freeze', 'denied'), ability('bomb', 'used'), ability('freeze', 'used')]);
    const { engine } = played('marathon', 1);
    expect(tally.total(engine, true)).toMatchObject({ power: 3, 'power.bomb': 2, 'power.freeze': 1, wins: 1 });
  });

  it('keeps the shaft of the Combo mode apart from combos anywhere else', () => {
    const { tally, events } = played('combo', 40);
    const most = Math.max(...events.map((e) => (e.type === 'bonus' && e.id === 'combo' ? e.value : 0)));
    expect(most).toBeGreaterThan(1);
    expect(tally).toMatchObject({ streak: most, combo: 0 });
  });
});

describe('counts over many games', () => {
  it('add up, and keep the most of one game', () => {
    const counts: Counts = { sum: {}, best: {} };
    addTally(counts, { lines: 40, combo: 5, score: 1000 });
    addTally(counts, { lines: 60, combo: 3, score: 400 });
    expect(counts).toEqual({ sum: { lines: 100 }, best: { lines: 60, combo: 5, score: 1000 } });
  });

  it('are not harmed by what is nothing, or no number', () => {
    const counts: Counts = { sum: { lines: 5 }, best: {} };
    addTally(counts, { lines: 0, quads: 0, pieces: NaN, level: -1 });
    expect(counts).toEqual({ sum: { lines: 5 }, best: {} });
  });
});
