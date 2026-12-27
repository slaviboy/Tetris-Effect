import { EMPTY_CELL } from '../../pieces/pieces';
import { MARK, paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';
import { shuffled } from './wells';

/** Rows push up from below, faster and faster. A clear holds back as many of them as it takes. */
export function garbage(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, fastestMs, stepMs } = paramsOf('garbage', spec);
  let left = everyMs;
  let sent = 0;
  let gap = m.rng.nextInt(m.columns);
  let sameGap = 4;
  let held = false;
  return {
    id: 'garbage',
    begin: () => {
      // As a surprise (no period) two rows come once.
      if (everyMs === 0) m.pendingRows += 2 * m.unit;
    },
    tick: () => {
      if (everyMs === 0) return;
      if (--left > 0) return;
      sent++;
      left = Math.max(fastestMs, everyMs - sent * stepMs);
      m.pendingRows += m.unit;
    },
    cleared: () => {
      held = true;
    },
    settled: () => {
      const wait = held;
      held = false;
      if (wait || m.pendingRows === 0) return 0;
      const rows = Math.min(4, m.pendingRows - (m.pendingRows % m.unit));
      m.pendingRows -= rows;
      if (m.live.shield) {
        m.control.emit({ type: 'garbage', tick: m.tickNow, rows, blocked: true });
        return 0;
      }
      const gaps = Array.from({ length: rows / m.unit }, () => {
        if (--sameGap <= 0) {
          gap = (gap + 1 + m.rng.nextInt(m.columns - 1)) % m.columns;
          sameGap = 2 + m.rng.nextInt(4);
        }
        return gap;
      });
      m.raise(gaps);
      return 140;
    },
    status: (s) => {
      if (everyMs > 0) s.gauges.push({ id: 'garbage', unit: 'ms', value: left, max: Math.max(fastestMs, everyMs - sent * stepMs), warn: m.pendingRows > 0 });
    },
    state: () => [left, sent, gap, sameGap],
  };
}

/** The ground shakes: after a rumble some rows slip one cell sideways, and what leaves on one side comes back on the other. */
export function quake(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, warnMs, rows } = paramsOf('quake', spec);
  // As a surprise (no period) it comes once, right after its rumble.
  let left = everyMs > 0 ? everyMs : warnMs;
  let over = false;

  const strike = (): void => {
    if (m.live.shield) return;
    const { unit, board } = m;
    // Rows of blocks: two rows of cells slip together among giants.
    const rowsOf = (row: number): number[] => Array.from({ length: unit }, (_, i) => row * unit + i);
    const occupied = Array.from({ length: Math.ceil(Math.min(board.stackHeight(), board.visibleRows) / unit) }, (_, row) => row).filter((row) => rowsOf(row).some((y) => !board.isRowEmpty(y)));
    const shifts: { y: number; dx: number }[] = [];
    for (const row of shuffled(m.rng, occupied).slice(0, rows)) {
      const dx = m.rng.nextInt(2) === 0 ? -unit : unit;
      const ys = rowsOf(row);
      for (const y of ys) m.shiftRow(y, dx);
      // A row that would slip into a falling piece stays.
      const hits = m.control.falling().some((p) => m.engine.cellsOf(p).some((c) => ys.includes(c.y) && board.get(c.x, c.y) !== EMPTY_CELL));
      if (hits) for (const y of ys) m.shiftRow(y, -dx);
      else shifts.push(...ys.map((y) => ({ y, dx })));
    }
    m.control.emit({ type: 'rowShift', tick: m.tickNow, shifts });
    m.control.boardChanged(false);
  };

  return {
    id: 'quake',
    begin: () => {
      if (everyMs === 0) m.warn('quake', warnMs);
    },
    tick: () => {
      if (over) return;
      if (left > 0) left--;
      if (everyMs > 0 && left === warnMs) m.warn('quake', warnMs);
      if (left > 0 || m.busy) return;
      strike();
      if (everyMs === 0) over = true;
      left = everyMs;
    },
    status: (s) => {
      if (everyMs > 0) s.gauges.push({ id: 'quake', unit: 'ms', value: left, max: everyMs, warn: left <= warnMs, warnMs });
    },
    state: () => [left],
  };
}

/** Blocks crack, and after a moment they fall out of the stack; what stood on them drops into the gap. */
export function unstable(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, warnMs, blocks } = paramsOf('unstable', spec);
  let left = everyMs;
  const cracked = (): { x: number; y: number }[] => m.filled().filter((c) => c.mark === MARK.cracked);
  const heal = (): void => {
    for (const c of cracked()) m.board.setMark(c.x, c.y, MARK.none);
  };
  return {
    id: 'unstable',
    end: heal,
    tick: () => {
      if (left > 0) left--;
      if (left === warnMs) {
        for (const { x, y } of shuffled(m.rng, m.filled().filter((b) => (b.mark ?? 0) === 0)).slice(0, blocks)) {
          for (const c of m.blockAt(x, y)) if (m.board.get(c.x, c.y) !== EMPTY_CELL && m.board.markAt(c.x, c.y) === MARK.none) m.board.setMark(c.x, c.y, MARK.cracked);
        }
        m.warn('unstable', warnMs);
      }
      if (left > 0 || m.busy) return;
      left = everyMs;
      if (m.live.shield) heal();
      else m.remove(cracked(), 'crumble');
    },
    status: (s) => {
      s.gauges.push({ id: 'unstable', unit: 'ms', value: left, max: everyMs, warn: left <= warnMs, warnMs });
    },
    state: () => [left],
  };
}

/** A clear takes the rows beside it along when they are nearly full, and those the next ones. */
export function chainReaction(m: ModRuntime, spec: ModSpec): Modifier {
  const { filled, most: mostBlocks } = paramsOf('chainReaction', spec);
  const most = mostBlocks * m.unit;
  const enough = Math.ceil((filled * m.board.width) / 10);
  /** Seams the last clear left: a row fell onto another there. */
  let seams: number[] = [];
  let taken = 0;
  return {
    id: 'chainReaction',
    placed: () => {
      seams = [];
      taken = 0;
    },
    cleared: (clear) => {
      if (clear.lines === 0) return;
      const rows = [...clear.rows].sort((a, b) => a - b);
      seams = [...new Set(rows.map((y, i) => y - i))];
      if (clear.chain > 0) m.reward('chain', clear.lines * 60 * clear.chain * m.engine.level, clear.chain);
    },
    more: () => {
      const rows = new Set<number>();
      for (const seam of seams) {
        for (const y of [seam - 1, seam]) {
          if (y < 0 || taken + rows.size >= most) continue;
          if (m.board.filledInRow(y) >= enough) rows.add(y);
        }
      }
      seams = [];
      taken += rows.size;
      return [...rows];
    },
    state: () => [taken],
  };
}
