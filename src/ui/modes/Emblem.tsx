import type { ReactNode } from 'react';
import type { ModeId } from '../../game/modes/modes';
import { EMBLEMS, TONES } from './emblems';

const CELL = 10;
const GAP = 0.7;

function Block(props: { letter: string; x: number; y: number }): ReactNode {
  const { letter, x, y } = props;
  const at = (inset: number, size = CELL): { x: number; y: number; width: number; height: number } => ({ x: x * CELL + inset, y: y * CELL + inset, width: size - inset * 2, height: size - inset * 2 });
  if (letter === 'o') return <rect {...at(1.3)} rx={1.6} fill="none" stroke={TONES.b} strokeWidth={1.1} opacity={0.75} />;
  if (letter === 't') return <rect {...at(2.6)} rx={1.2} fill={TONES.w} />;
  if (letter === 'A') return <rect {...at(GAP, CELL * 2)} rx={3.2} fill={TONES.a} />;
  const round = letter === 'r' || letter === 'R';
  return <rect {...at(GAP)} rx={round ? 4 : 1.7} fill={TONES[round ? (letter === 'R' ? 'b' : 'a') : letter] ?? TONES.a} />;
}

/** The sign of a mode. */
export function Emblem(props: { mode: ModeId }): ReactNode {
  const data = EMBLEMS[props.mode];
  const w = Math.max(...data.rows.map((r) => r.length)) * CELL;
  const h = data.rows.length * CELL;
  // A stroke may stand out above the blocks.
  const top = props.mode === 'challenge' ? 15 : 0;
  return (
    <svg className="mode-emblem" viewBox={`0 ${-top} ${w} ${h + top}`} aria-hidden>
      {data.rows.flatMap((row, y) => [...row].map((letter, x) => (letter === '.' ? null : <Block key={`${x},${y}`} letter={letter} x={x} y={y} />)))}
      {data.stroke ? <path d={data.stroke} transform={`scale(${CELL})`} fill="none" stroke="#ffffff" strokeWidth={0.26} strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}
