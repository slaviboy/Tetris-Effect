import { EMPTY_CELL, GARBAGE_CELL } from '../../pieces/pieces';
import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { BlockPut, ModRuntime } from '../runtime';

const SHAFT = 4;

/**
 * An endless shaft four cells wide between high walls. Three blocks lie at its foot; every piece
 * can clear a row from there, for ever. The walls grow as fast as rows go. Pieces that clear
 * nothing use up the grace, then the chain breaks, and with the third break the game is over.
 */
export function comboWell(m: ModRuntime, spec: ModSpec): Modifier {
  const { lives, grace, height } = paramsOf('comboWell', spec);
  const left = Math.floor((m.board.width - SHAFT) / 2);
  const wall = (x: number): boolean => x < left || x >= left + SHAFT;
  let count = 0;
  let spare = grace;
  let best = 0;

  const build = (): void => {
    const cells: BlockPut[] = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < m.board.width; x++) if (wall(x)) cells.push({ x, y, cell: GARBAGE_CELL });
    const gap = m.rng.nextInt(SHAFT);
    for (let i = 0; i < SHAFT; i++) if (i !== gap) cells.push({ x: left + i, y: 0, cell: GARBAGE_CELL });
    m.put(cells, 'place');
  };

  const broken = (): void => {
    count = 0;
    spare = grace;
    m.loseLife();
    if (m.engine.isOver) return;
    m.remove(m.filled(), 'retry', false);
    m.board.clear();
    build();
  };

  return {
    id: 'comboWell',
    begin: () => {
      m.lives = { left: lives, of: lives };
      build();
    },
    cleared: (clear) => {
      if (clear.lines === 0) return;
      count++;
      best = Math.max(best, count);
      spare = grace;
      m.reward('combo', clear.lines * 80 * count, count);
      // The walls stay as high as they were.
      const cells: BlockPut[] = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < m.board.width; x++) if (wall(x) && m.board.get(x, y) === EMPTY_CELL) cells.push({ x, y, cell: GARBAGE_CELL });
      }
      m.put(cells, 'above');
    },
    missed: () => {
      if (spare > 0) spare--;
      else broken();
    },
    toppedOut: () => {
      broken();
      return !m.engine.isOver;
    },
    height: () => {
      for (let y = m.board.visibleRows - 1; y >= 0; y--) for (let i = 0; i < SHAFT; i++) if (m.board.get(left + i, y) !== EMPTY_CELL) return y + 1;
      return 0;
    },
    status: (s) => {
      s.chain = { count, grace: spare };
    },
    state: () => [count, spare, best],
  };
}
