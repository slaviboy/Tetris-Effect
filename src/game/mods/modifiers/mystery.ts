import { paramsOf, ROOM, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';
import { shuffled } from './wells';

interface Surprise {
  readonly spec: ModSpec;
  /** How long it acts, in percent of the mode's usual time; 0: at once and over. */
  readonly time: number;
}

/** Everything Mystery can come up with. Hard ones act for a shorter time, and some of them are presents. */
export const SURPRISES: readonly Surprise[] = [
  { spec: { id: 'hideNext' }, time: 100 },
  { spec: { id: 'noHold' }, time: 100 },
  { spec: { id: 'noGhost' }, time: 100 },
  { spec: { id: 'mirror', everyMs: 0 }, time: 100 },
  { spec: { id: 'upsideDown' }, time: 100 },
  { spec: { id: 'size', size: 'giant' }, time: 45 },
  { spec: { id: 'size', size: 'tiny' }, time: 100 },
  { spec: { id: 'garbage', everyMs: 0 }, time: 0 },
  { spec: { id: 'quake', everyMs: 0 }, time: 30 },
  { spec: { id: 'rush', percent: 900 }, time: 60 },
  { spec: { id: 'bonus', percent: 300 }, time: 100 },
  { spec: { id: 'bombs', everyPieces: 1 }, time: 80 },
  { spec: { id: 'gravityFlip', everyMs: 0 }, time: 100 },
  { spec: { id: 'darkness', radius: 4.2 }, time: 90 },
  { spec: { id: 'invisible', afterMs: 1200 }, time: 90 },
  { spec: { id: 'slippery', cells: 3 }, time: 100 },
  { spec: { id: 'floating' }, time: 100 },
  { spec: { id: 'randomizer', chance: 100 }, time: 90 },
  { spec: { id: 'jelly' }, time: 120 },
  { spec: { id: 'doubleTrouble' }, time: 80 },
];

/** Whether there is room in the well for a surprise: a piece that does not fit in would end the game. */
function fits(m: ModRuntime, { spec }: Surprise): boolean {
  const { width, visibleRows } = m.board;
  // Where all pieces are giants already, another size would only leave gaps that nothing fits into.
  if (spec.id === 'size') return m.unit === 1 && (spec.size !== 'giant' || (width >= ROOM.giant.width && visibleRows >= ROOM.giant.height));
  return spec.id !== 'doubleTrouble' || width >= ROOM.twins.width;
}

/**
 * Every few pieces a surprise from the bag, one at a time. Every surprise comes once before any
 * comes again; a new one waits until the last is over.
 */
export function mystery(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyPieces, ms } = paramsOf('mystery', spec);
  let left = Math.min(4, everyPieces);
  let bag: Surprise[] = [];
  let acting: Modifier | null = null;

  const busy = (): boolean => acting !== null && m.isRunning(acting);

  return {
    id: 'mystery',
    end: () => {
      if (acting) m.stop(acting);
    },
    settled: () => {
      if (left > 0) left--;
      if (left === 1 && !busy()) m.warn('mystery', 0);
      if (left > 0 || busy()) return 0;
      left = everyPieces;
      if (bag.length === 0) bag = shuffled(m.rng, SURPRISES.filter((s) => fits(m, s)));
      const next = bag.pop() as Surprise;
      // What acts at once still needs a name on the screen for a moment.
      acting = m.run(next.spec, next.time === 0 ? 2500 : Math.round((ms * next.time) / 100), true);
      return 0;
    },
    status: (s) => {
      if (!busy()) s.gauges.push({ id: 'mystery', unit: 'pieces', value: left, max: everyPieces, warn: left <= 1 });
    },
    state: () => [left, bag.length],
  };
}
