import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { GlowCell, ModRuntime } from '../runtime';
import { shuffled } from './wells';

/**
 * Places in the well glow, and only a clear in that very row counts. The places stay where they are
 * while the stack moves through them, so the player has to decide which row to finish, not just any.
 */
export function targets(m: ModRuntime, spec: ModSpec): Modifier {
  const { rounds, parMs } = paramsOf('targets', spec);
  let round = 0;
  let elapsed = 0;
  let cells: GlowCell[] = [];
  let due = false;

  const next = (): void => {
    round++;
    elapsed = 0;
    due = false;
    const n = Math.min(4, 1 + Math.floor(round / 3));
    // Within reach: never more than a row above the stack, and higher up only in later rounds.
    const top = Math.max(n - 1, Math.min(m.board.stackHeight() + 1, 1 + Math.floor((round + 1) / 2), 8));
    const rows = shuffled(m.rng, Array.from({ length: top + 1 }, (_, y) => y)).slice(0, n);
    cells = rows.map((y) => ({ x: m.rng.nextInt(m.board.width), y, hit: false }));
    m.setGlow(cells);
  };

  return {
    id: 'targets',
    begin: next,
    end: () => m.setGlow([]),
    tick: () => {
      elapsed++;
    },
    cleared: (clear) => {
      const hits = cells.filter((c) => !c.hit && clear.rows.includes(c.y));
      if (hits.length === 0) return;
      for (const c of hits) c.hit = true;
      m.setGlow([...cells]);
      m.reward('target', hits.length * 200 * m.engine.level, hits.length);
      if (cells.some((c) => !c.hit)) return;
      // Fast rounds are worth more: the bonus drains until the par time is over.
      const early = Math.max(0, parMs - elapsed);
      m.reward('round', 300 * round + Math.floor(early / 1000) * 20 * m.engine.level, round);
      if (rounds > 0 && round >= rounds) m.control.win();
      else due = true;
    },
    settled: () => {
      if (!due) return 0;
      next();
      return 150;
    },
    status: (s) => {
      s.gauges.push({ id: 'targets', unit: 'count', value: cells.filter((c) => c.hit).length, max: cells.length, warn: false });
      if (elapsed < parMs) s.gauges.push({ id: 'targets', unit: 'ms', value: parMs - elapsed, max: parMs, warn: false });
    },
    state: () => [round, elapsed],
  };
}
