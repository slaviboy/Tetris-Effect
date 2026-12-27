import { levelAt, type PlayerLevel } from '../../progress/levels';

/** Blocks in the row that stands for a level. */
export const ROW = 10;

/** How full the row is, in blocks. */
export const blocksOf = ({ into, size }: PlayerLevel): number => (into / size) * ROW;

/** What the row does for a while: it fills, stands there white when it is full, breaks up, or is still. */
export interface Moment {
  readonly phase: 'still' | 'filling' | 'full' | 'breaking';
  readonly level: number;
  /** Blocks at the end of the moment. */
  readonly fill: number;
  readonly ms: number;
}

const WAIT_MS = 450;
const BLOCK_MS = 95;
const FULL_MS = 240;
const BREAK_MS = 460;
/** Of many levels at once only so many full rows are shown. */
const MOST_ROWS = 3;

/** How the row gets from what the player had to what a game brought, one moment after the other. */
export function momentsOf(from: number, xp: number): readonly Moment[] {
  const start = levelAt(from);
  const end = levelAt(from + xp);
  const moments: Moment[] = [{ phase: 'still', level: start.level, fill: blocksOf(start), ms: WAIT_MS }];
  const fill = (level: number, was: number, to: number): void => {
    moments.push({ phase: 'filling', level, fill: to, ms: Math.max(260, Math.round((to - was) * BLOCK_MS)) });
  };
  let was = blocksOf(start);
  const rows = Math.min(MOST_ROWS, end.level - start.level);
  for (let i = 0; i < rows; i++) {
    const next = i === rows - 1 ? end.level : start.level + i + 1;
    fill(next - 1, was, ROW);
    moments.push({ phase: 'full', level: next - 1, fill: ROW, ms: FULL_MS }, { phase: 'breaking', level: next, fill: ROW, ms: BREAK_MS }, { phase: 'still', level: next, fill: 0, ms: 40 });
    was = 0;
  }
  if (blocksOf(end) > was) fill(end.level, was, blocksOf(end));
  moments.push({ phase: 'still', level: end.level, fill: blocksOf(end), ms: 0 });
  return moments;
}
