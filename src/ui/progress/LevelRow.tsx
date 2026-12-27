import type { CSSProperties, ReactNode } from 'react';
import { levelAt } from '../../progress/levels';
import { formatScore } from '../format';
import { blocksOf, ROW, type Moment } from './filling';

const BLOCKS = Array.from({ length: ROW }, (_, i) => i);

/**
 * The way to the next level: a well one row high that fills up with blocks. When the row is full it
 * is cleared like any other, and the level rises.
 */
export function LevelRow(props: {
  xp: number;
  /** What it shows just now, if not all of these points. */
  moment?: Moment;
  /** Blocks that were there before: those beyond are lighter, they are what a game brought. */
  before?: number;
}): ReactNode {
  const now = levelAt(props.xp);
  const { moment } = props;
  const style = { '--fill': moment ? moment.fill : blocksOf(now), '--before': props.before ?? ROW, '--fill-ms': `${moment?.phase === 'filling' ? moment.ms : 0}ms` } as CSSProperties;
  return (
    <div
      className={`level-row${moment ? ` is-${moment.phase}` : ''}`}
      style={style}
      role="meter"
      aria-label={`Level ${now.level}`}
      aria-valuemin={0}
      aria-valuemax={now.size}
      aria-valuenow={now.into}
      aria-valuetext={`${formatScore(now.into)} of ${formatScore(now.size)} points`}
      data-testid="level-row"
    >
      {BLOCKS.map((i) => (
        <i key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}
