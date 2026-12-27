import { shapeCells } from '../../pieces/shapes';
import { MARK, paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';

/** The clock of a mode: the game is over when it has run out, and what counts is what was reached until then. */
export function clock(m: ModRuntime, spec: ModSpec): Modifier {
  const { startMs, maxMs, perLineMs } = paramsOf('clock', spec);
  return {
    id: 'clock',
    begin: () => {
      m.clock = { left: startMs, max: maxMs };
    },
    tick: () => {
      if (!m.clock) return;
      m.clock.left--;
      if (m.clock.left === 10_000) m.warn('clock', 10_000);
      if (m.clock.left <= 0) m.control.win();
    },
    cleared: (clear) => {
      if (perLineMs > 0) m.addTime(clear.lines * perLineMs);
    },
  };
}

/** Every few pieces one carries a clock: clearing its row gives time back, less of it the higher the level. */
export function clockBlocks(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyPieces, gainMs } = paramsOf('clockBlocks', spec);
  let left = 3;
  return {
    id: 'clockBlocks',
    dress: (piece) => {
      if (piece.mark || --left > 0) return;
      left = everyPieces;
      piece.mark = { cell: m.rng.nextInt(shapeCells(piece.type, 0, piece.size).length), id: MARK.clock };
    },
    cleared: (clear) => {
      const n = clear.gone.filter((c) => c.mark === MARK.clock).length;
      if (n === 0) return;
      m.addTime(n * Math.max(gainMs / 2, gainMs - (m.engine.level - 1) * 300));
      m.reward('clock', n * 250 * m.engine.level, n);
    },
    state: () => [left],
  };
}

/** The level rises with time. */
export function speedUp(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs } = paramsOf('speedUp', spec);
  let left = everyMs;
  return {
    id: 'speedUp',
    tick: () => {
      if (--left > 0) return;
      left = everyMs;
      m.engine.setLevel(m.engine.level + 1);
    },
    state: () => [left],
  };
}

/** Now and then everything falls much faster for a while, and counts double. */
export function speedBurst(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, warnMs, ms, factor } = paramsOf('speedBurst', spec);
  let left = everyMs;
  let bursting = false;
  const mod: Modifier = {
    id: 'speedBurst',
    get flags() {
      return bursting ? { fall: factor * 100, score: 200 } : undefined;
    },
    tick: () => {
      left--;
      if (!bursting && left === warnMs) m.warn('speedBurst', warnMs);
      if (left > 0) return;
      bursting = !bursting;
      left = bursting ? ms : everyMs;
      m.refresh();
      m.control.emit(bursting ? { type: 'modStart', tick: m.tickNow, id: 'speedBurst', spec, ms, surprise: false } : { type: 'modEnd', tick: m.tickNow, id: 'speedBurst' });
    },
    status: (s) => {
      if (bursting) s.acting.push({ spec, left, ms });
      else s.gauges.push({ id: 'speedBurst', unit: 'ms', value: left, max: everyMs, warn: left <= warnMs, warnMs });
    },
    state: () => [left, bursting ? 1 : 0],
  };
  return mod;
}
