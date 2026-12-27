import { GARBAGE_CELL } from '../../pieces/pieces';
import type { Rng } from '../../random/rng';
import type { BlockPut } from '../runtime';

/** The same things in a new order. */
export function shuffled<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** `rows` rows of blocks with `gaps` gaps each, to begin a game with. No column stays shut from row to row. */
export function rubble(rng: Rng, width: number, rows: number, gaps: number): BlockPut[] {
  const out: BlockPut[] = [];
  let open: number[] = [];
  for (let y = 0; y < rows; y++) {
    const columns = shuffled(rng, Array.from({ length: width }, (_, x) => x));
    // One gap stands above a gap of the row below, so that every row can be reached.
    const keep = open.length > 0 ? [open[rng.nextInt(open.length)] as number] : [];
    open = [...new Set([...keep, ...columns])].slice(0, gaps);
    for (let x = 0; x < width; x++) if (!open.includes(x)) out.push({ x, y, cell: GARBAGE_CELL });
  }
  return out;
}
