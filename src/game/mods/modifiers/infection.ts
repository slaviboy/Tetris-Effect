import type { CellPos } from '../../core/types';
import { EMPTY_CELL } from '../../pieces/pieces';
import { MARK, paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';
import { shuffled } from './wells';

/** One infected block hands it on this often, ms. */
const SPREAD_MS = 7000;
/** After the last infected block is gone the next wave comes this soon, ms. */
const BREATHER_MS = 3500;

/**
 * Infected blocks sit in the stack and spread to their neighbours. Clearing their rows heals them;
 * a clean stack before the next wave is worth a bonus. Too many of them at once end the game.
 */
export function infection(m: ModRuntime, spec: ModSpec): Modifier {
  const { waves, limit, everyMs, fastestMs } = paramsOf('infection', spec);
  let wave = 0;
  let cleansed = 0;
  let left = 0;
  let spread = SPREAD_MS;
  let infected = 0;

  /** Cells of infected blocks as blocks: a giant one has four. */
  const blocks = (cells: number): number => Math.ceil(cells / (m.unit * m.unit));

  const count = (): void => {
    infected = blocks(m.countMark(MARK.infected));
    if (infected >= limit) m.control.lose('infected');
  };

  const tell = (cells: readonly CellPos[], spreading: boolean): void => {
    if (cells.length > 0) m.control.emit({ type: 'infect', tick: m.tickNow, spread: spreading, cells: cells.map(({ x, y }) => ({ x, y })) });
  };

  /** Infects the block at a place; returns its cells. */
  const mark = ({ x, y }: CellPos): CellPos[] => {
    const cells = m.blockAt(x, y).filter((c) => m.board.get(c.x, c.y) !== EMPTY_CELL && m.board.markAt(c.x, c.y) === MARK.none);
    for (const c of cells) m.board.setMark(c.x, c.y, MARK.infected);
    return cells;
  };

  const infect = (n: number): void => {
    const healthy = shuffled(m.rng, m.filled().filter((c) => (c.mark ?? 0) === 0));
    // Spread over as many rows as there are, so that one clear never heals a whole wave by luck.
    const rows = new Set<number>();
    const chosen = [...healthy.filter((c) => !rows.has(c.y) && rows.add(c.y)), ...healthy].slice(0, n);
    tell(chosen.flatMap(mark), false);
  };

  const nextWave = (): void => {
    wave++;
    left = Math.max(fastestMs, everyMs - (wave - 1) * 1600);
    if (m.live.shield) return;
    const n = Math.min(7, 2 + Math.floor(wave / 2));
    // An almost empty well has nothing to infect: the wave brings its own blocks.
    const filled = m.filled().length;
    if (filled < n + 8) m.raise(Array.from({ length: 2 }, () => m.rng.nextInt(m.columns)));
    infect(n);
    count();
  };

  return {
    id: 'infection',
    begin: () => {
      m.rubble(4);
      nextWave();
    },
    tick: () => {
      if (m.busy) return;
      left--;
      if (left === 4000 && infected > 0) m.warn('infection', 4000);
      if (left <= 0) nextWave();
      if (--spread > 0) return;
      spread = Math.max(3000, SPREAD_MS - wave * 250);
      if (m.live.shield) return;
      const next = shuffled(
        m.rng,
        m.filled().filter((c) => (c.mark ?? 0) === 0 && ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => m.board.markAt(c.x + dx, c.y + dy) === MARK.infected)),
      )[0];
      if (next) tell(mark(next), true);
      count();
    },
    cleared: (clear) => {
      const healed = blocks(clear.gone.filter((c) => c.mark === MARK.infected).length);
      if (healed === 0) return;
      m.reward('infected', healed * 120 * m.engine.level, healed);
      count();
      if (infected > 0) return;
      cleansed++;
      m.reward('purified', 600 * cleansed + Math.floor(left / 1000) * 25 * m.engine.level, cleansed);
      if (waves > 0 && cleansed >= waves) m.control.win();
      else left = Math.min(left, BREATHER_MS);
    },
    status: (s) => {
      s.gauges.push({ id: 'infection', unit: 'count', value: infected, max: limit, warn: infected >= limit * 0.6 });
      s.gauges.push({ id: 'infection', unit: 'ms', value: left, max: everyMs, warn: infected > 0 && left <= 4000, warnMs: 4000 });
    },
    state: () => [wave, cleansed, left, spread, infected],
  };
}
