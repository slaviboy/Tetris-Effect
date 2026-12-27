import { GARBAGE_CELL, type PieceType } from '../../pieces/pieces';
import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import { PUZZLES, type Puzzle } from '../puzzles';
import type { BlockPut, ModRuntime } from '../runtime';

const MIRRORED: Readonly<Record<PieceType, PieceType>> = { I: 'I', O: 'O', T: 'T', S: 'Z', Z: 'S', J: 'L', L: 'J' };

/** Puzzles of a level are used up before the next level begins to come. */
const PER_LEVEL = 3;

/**
 * Puzzles with a sure solution: a few blocks and a few pieces that empty the well exactly. When the
 * pieces run out and something is left, the same puzzle starts again and the row of successes is
 * over.
 */
export function perfectClear(m: ModRuntime, spec: ModSpec): Modifier {
  const { gainMs, lives } = paramsOf('perfectClear', spec);
  let solved = 0;
  let streak = 0;
  let current: { cells: readonly BlockPut[]; pieces: readonly PieceType[] } | null = null;
  let last = -1;

  const pick = (): void => {
    const level = Math.min(Math.max(...PUZZLES.map((p) => p.pieces.length)), 2 + Math.floor(solved / PER_LEVEL));
    const fitting = PUZZLES.map((p, i) => ({ p, i })).filter(({ p, i }) => p.pieces.length === level && i !== last);
    const chosen = fitting[m.rng.nextInt(fitting.length)] as { p: Puzzle; i: number };
    last = chosen.i;
    // Seen in a mirror it is another puzzle.
    const flipped = m.rng.nextInt(2) === 1;
    const w = m.board.width;
    current = {
      pieces: chosen.p.pieces.map((t) => (flipped ? MIRRORED[t] : t)),
      cells: chosen.p.rows.flatMap((row, i) => [...row].flatMap((c, x) => (c === '.' ? [] : [{ x: flipped ? w - 1 - x : x, y: chosen.p.rows.length - 1 - i, cell: GARBAGE_CELL }]))),
    };
  };

  const set = (): void => {
    if (!current) return;
    m.board.clear();
    m.put(current.cells, 'place');
    m.engine.queue.give(current.pieces);
  };

  const fail = (): void => {
    streak = 0;
    m.loseLife();
    if (m.engine.isOver) return;
    m.remove(m.filled(), 'retry', false);
    set();
  };

  return {
    id: 'perfectClear',
    begin: () => {
      if (lives > 0) m.lives = { left: lives, of: lives };
      pick();
      set();
    },
    settled: () => {
      if (m.board.isEmpty()) {
        solved++;
        streak++;
        m.reward('puzzle', 400 * (current?.pieces.length ?? 1) * Math.min(5, streak), streak);
        m.addTime(gainMs);
        pick();
        set();
        return 350;
      }
      if ((m.engine.queue.left ?? 0) > 0) return 0;
      fail();
      return m.engine.isOver ? 0 : 450;
    },
    toppedOut: () => {
      fail();
      return true;
    },
    status: (s) => {
      s.gauges.push({ id: 'perfectClear', unit: 'count', value: solved, max: 0, warn: false });
    },
    state: () => [solved, streak],
  };
}
