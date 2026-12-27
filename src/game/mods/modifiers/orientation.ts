import { paramsOf, type ModSpec } from '../config';
import type { Modifier, ModStatus } from '../modifier';
import type { ModRuntime } from '../runtime';

/** The well stands on its head: pieces come from below and rise. It may turn over again every few lines. */
export function upsideDown(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyLines } = paramsOf('upsideDown', spec);
  let over = false;
  let left = everyLines;
  const turn = (): void => {
    over = !over;
    m.turnOver();
  };
  return {
    id: 'upsideDown',
    begin: turn,
    end: () => {
      if (over) turn();
    },
    cleared: (clear) => {
      left -= clear.lines;
    },
    settled: () => {
      if (everyLines === 0 || left > 0) return 0;
      left += everyLines;
      turn();
      // The next piece waits until the well stands still again.
      return 500;
    },
    status: (s: ModStatus) => {
      if (everyLines > 0) s.gauges.push({ id: 'upsideDown', unit: 'lines', value: Math.max(0, left), max: everyLines, warn: left <= 2 });
    },
    state: () => [left, over ? 1 : 0],
  };
}

/** The well is seen in a mirror. With a period it flips back and forth, at moments nobody can count on. */
export function mirror(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, spreadMs, warnMs } = paramsOf('mirror', spec);
  let over = false;
  const next = (): number => everyMs + m.rng.nextInt(spreadMs + 1);
  let left = everyMs > 0 ? next() : 0;
  const flip = (): void => {
    over = !over;
    m.flipMirror();
  };
  return {
    id: 'mirror',
    begin: flip,
    end: () => {
      if (over) flip();
    },
    tick: () => {
      if (everyMs === 0) return;
      left--;
      if (left === warnMs) m.warn('mirror', warnMs);
      if (left > 0) return;
      left = next();
      flip();
    },
    // Nobody knows when it comes: it shows only once the warning has been given.
    status: (s) => {
      if (everyMs > 0 && left <= warnMs) s.gauges.push({ id: 'mirror', unit: 'ms', value: left, max: warnMs, warn: true, warnMs });
    },
    state: () => [left, over ? 1 : 0],
  };
}

/** Gravity turns round, after a time or after a number of pieces, and always with a warning. */
export function gravityFlip(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyMs, everyPieces, warnMs } = paramsOf('gravityFlip', spec);
  const byPieces = everyPieces > 0;
  let leftMs = everyMs;
  let leftPieces = everyPieces;
  let flips = 0;
  const flip = (): void => {
    flips++;
    m.flipGravity();
  };
  return {
    id: 'gravityFlip',
    begin: () => {
      // As a surprise it turns round at once and back again when it is over.
      if (everyMs === 0 && !byPieces) flip();
    },
    end: () => {
      if (everyMs === 0 && !byPieces && flips % 2 === 1) flip();
    },
    tick: () => {
      if (byPieces || everyMs === 0) return;
      if (leftMs > 0) leftMs--;
      if (leftMs === warnMs) m.warn('gravityFlip', warnMs);
      // It never falls into the middle of a clear.
      if (leftMs > 0 || m.busy) return;
      leftMs = everyMs;
      flip();
    },
    settled: () => {
      if (!byPieces) return 0;
      leftPieces--;
      if (leftPieces === 2) m.warn('gravityFlip', 0);
      if (leftPieces > 0) return 0;
      leftPieces = everyPieces;
      flip();
      return 500;
    },
    status: (s) => {
      if (byPieces) s.gauges.push({ id: 'gravityFlip', unit: 'pieces', value: leftPieces, max: everyPieces, warn: leftPieces <= 2 });
      else if (everyMs > 0) s.gauges.push({ id: 'gravityFlip', unit: 'ms', value: leftMs, max: everyMs, warn: leftMs <= warnMs, warnMs });
    },
    state: () => [leftMs, leftPieces, flips],
  };
}
