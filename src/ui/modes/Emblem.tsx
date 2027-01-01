import type { ReactNode } from 'react';
import { boxOf, CELL_HEIGHT, middleOf, pointsRight, type GridKind, type LatticeKind } from '../../game/grid/lattice';
import type { ModeDefinition } from '../../game/modes/modes';
import type { ModId } from '../../game/mods/config';
import { blockPath } from '../blockPath';
import { emblemOfMod, emblemsOf, TONES, type EmblemData } from './emblems';

const CELL = 10;
const GAP = 0.7;
/** Room between the signs of a mode that has several, and above one whose stroke stands out over its blocks. */
const BETWEEN = 16;
const LIFT = 15;
/** How high a block is. */
const heightOfBlock = (grid: GridKind): number => CELL * CELL_HEIGHT[grid];

function Block(props: { letter: string; x: number; y: number }): ReactNode {
  const { letter, x, y } = props;
  const at = (inset: number, size = CELL): { x: number; y: number; width: number; height: number } => ({ x: x * CELL + inset, y: y * CELL + inset, width: size - inset * 2, height: size - inset * 2 });
  if (letter === 'o') return <rect {...at(1.3)} rx={1.6} fill="none" stroke={TONES.b} strokeWidth={1.1} opacity={0.75} />;
  if (letter === 't') return <rect {...at(2.6)} rx={1.2} fill={TONES.w} />;
  if (letter === 'A') return <rect {...at(GAP, CELL * 2)} rx={3.2} fill={TONES.a} />;
  const round = letter === 'r' || letter === 'R';
  return <rect {...at(GAP)} rx={round ? 4 : 1.7} fill={TONES[round ? (letter === 'R' ? 'b' : 'a') : letter] ?? TONES.a} />;
}

/** A hexagon or a triangle; `x` counts as in a well, `y` the rows from the floor up. */
function LatticeBlock(props: { grid: LatticeKind; letter: string; x: number; y: number; height: number }): ReactNode {
  const { grid, letter, x, y } = props;
  const size = heightOfBlock(grid);
  const at = middleOf(grid, x, y);
  return <path d={blockPath(grid, pointsRight(x, y), size, GAP, 1.7)} transform={`translate(${at.x * size} ${props.height - at.y * size})`} fill={TONES[letter] ?? TONES.a} />;
}

const boxOfSign = (data: EmblemData): { readonly width: number; readonly height: number } => {
  const grid: GridKind = data.grid ?? 'square';
  const { width, height } = boxOf(grid, Math.max(...data.rows.map((r) => r.length)), data.rows.length);
  return { width: width * heightOfBlock(grid), height: height * heightOfBlock(grid) };
};
const widthOf = (data: EmblemData): number => boxOfSign(data).width;
const heightOf = (data: EmblemData): number => boxOfSign(data).height;
const liftOf = (data: EmblemData): number => (data.stroke?.includes('V-') ? LIFT : 0);

/** One or more signs in a row, each in the middle of the height. */
function Signs(props: { signs: readonly EmblemData[] }): ReactNode {
  const { signs } = props;
  const height = Math.max(...signs.map((s) => heightOf(s) + liftOf(s)));
  const starts = signs.map((_, i) => signs.slice(0, i).reduce((x, s) => x + widthOf(s) + BETWEEN, 0));
  const width = (starts[starts.length - 1] ?? 0) + widthOf(signs[signs.length - 1] as EmblemData);
  return (
    <svg className="mode-emblem" viewBox={`0 0 ${width} ${height}`} aria-hidden>
      {signs.map((data, n) => (
        <g key={n} transform={`translate(${starts[n]} ${(height - heightOf(data) - liftOf(data)) / 2 + liftOf(data)})`}>
          {data.rows.flatMap((row, y) =>
            [...row].map((letter, x) => {
              if (letter === '.') return null;
              const key = `${x},${y}`;
              return data.grid ? <LatticeBlock key={key} grid={data.grid} letter={letter} x={x} y={data.rows.length - 1 - y} height={heightOf(data)} /> : <Block key={key} letter={letter} x={x} y={y} />;
            }),
          )}
          {data.stroke ? <path d={data.stroke} transform={`scale(${CELL})`} fill="none" stroke="#ffffff" strokeWidth={0.26} strokeLinecap="round" strokeLinejoin="round" /> : null}
        </g>
      ))}
    </svg>
  );
}

/** Any other sign that is laid out of blocks. */
export function Sign(props: { sign: EmblemData }): ReactNode {
  return <Signs signs={[props.sign]} />;
}

/** The sign of a mode. */
export function Emblem(props: { mode: Pick<ModeDefinition, 'id' | 'recipe'> }): ReactNode {
  return <Signs signs={emblemsOf(props.mode)} />;
}

/** The sign of a modifier. */
export function ModSign(props: { id: ModId }): ReactNode {
  return <Signs signs={[emblemOfMod(props.id)]} />;
}
