import type { Board } from '../board/board';
import type { Engine } from '../core/engine';
import type { CellPos, GameAction } from '../core/types';
import type { Grid } from '../grid/grid';
import { cellsInColumn, columnsOf, type LatticeKind } from '../grid/lattice';
import type { PieceType, Rotation } from '../pieces/pieces';
import type { Placement } from './bot';

/** What a place is worth: the same questions as for squares, with answers found by playing thousands of games in each grid. */
const WEIGHTS: Readonly<Record<LatticeKind, { readonly height: number; readonly eroded: number; readonly across: number; readonly upwards: number; readonly holes: number; readonly wells: number }>> = {
  hexagon: { height: -6.8, eroded: 4.49, across: -3.97, upwards: -10.89, holes: -13.59, wells: -2.67 },
  triangle: { height: -5.96, eroded: 3, across: -4.26, upwards: -18.86, holes: -11.42, wells: -0.61 },
};

const TURNS: readonly (readonly GameAction[])[] = [
  [],
  ['rotateCW'],
  ['rotateCW', 'rotateCW'],
  ['rotateCCW'],
  ['rotateCCW', 'rotateCCW'],
  ['rotateCW', 'rotateCW', 'rotateCW'],
];

interface Place {
  readonly rotation: Rotation;
  readonly x: number;
  readonly cells: readonly CellPos[];
  readonly actions: readonly GameAction[];
}

/** Every place a piece gets to by turning it, then moving it to one side, then dropping it. */
function placesOf(board: Board, grid: Grid, type: PieceType, start: CellPos & { readonly rotation: Rotation }): Place[] {
  const places: Place[] = [];
  const seen = new Set<string>();
  for (const turns of TURNS) {
    let { x, y, rotation } = start;
    let turned = true;
    for (const action of turns) {
      const to = ((rotation + (action === 'rotateCW' ? 1 : grid.turns - 1)) % grid.turns) as Rotation;
      const kick = grid.kicks(type, undefined, rotation, to, x).find(([dx, dy]) => !board.collidesCells(grid.cells(type, to, undefined, x + dx), x + dx, y + dy));
      if (!kick) {
        turned = false;
        break;
      }
      x += kick[0];
      y += kick[1];
      rotation = to;
    }
    if (!turned) continue;
    for (const dir of [-1, 1]) {
      let at = { x, y };
      const moves: GameAction[] = [];
      for (;;) {
        const below = grid.below(type, rotation, undefined, at.x);
        let floor = at.y;
        while (!board.collidesCells(below, at.x, floor - 1)) floor--;
        const { x: column } = at;
        const cells = grid.cells(type, rotation, undefined, column).map((c) => ({ x: column + c.x, y: floor + c.y }));
        const key = cells.map((c) => `${c.x},${c.y}`).sort().join(' ');
        if (!seen.has(key)) {
          seen.add(key);
          places.push({ rotation, x: column, cells, actions: [...turns, ...moves, 'hardDrop'] });
        }
        const from = at;
        const way = grid.aside(type, rotation, undefined, from.x, dir).find((w) => !board.collidesCells(w.cells, from.x + w.dx, from.y + w.dy));
        if (!way) break;
        at = { x: from.x + way.dx, y: from.y + way.dy };
        moves.push(dir < 0 ? 'moveLeft' : 'moveRight');
      }
    }
  }
  return places;
}

function worth(board: Board, kind: LatticeKind, cells: readonly CellPos[]): number {
  const b = board.clone();
  for (const c of cells) b.set(c.x, c.y, 1);
  const full = b.fullRows();
  const eroded = cells.filter((c) => full.includes(c.y)).length;
  b.clearRows(full);
  const rows = Math.min(b.height, b.stackHeight() + 1);

  let across = 0;
  for (let y = 0; y < rows; y++) {
    let before = true;
    for (let x = 0; x < b.width; x++) {
      const filled = b.get(x, y) !== 0;
      if (filled !== before) across++;
      before = filled;
    }
    if (!before) across++;
  }

  // Each column from the floor up; two triangles in a row stand one over the other.
  const columns = columnsOf(kind, b.width);
  let upwards = 0;
  let holes = 0;
  const heights: number[] = [];
  for (let column = 0; column < columns; column++) {
    const order = cellsInColumn(kind, column);
    let before = true;
    let count = 0;
    let filledCells = 0;
    let top = 0;
    for (let y = 0; y < rows; y++) for (const x of order) {
      const filled = b.get(x, y) !== 0;
      if (filled !== before) upwards++;
      before = filled;
      count++;
      if (!filled) continue;
      filledCells++;
      top = count;
    }
    holes += top - filledCells;
    heights.push(top / order.length);
  }
  let wells = 0;
  heights.forEach((h, i) => {
    const deep = Math.min(heights[i - 1] ?? Infinity, heights[i + 1] ?? Infinity) - h;
    if (deep > 1) wells += (deep * (deep + 1)) / 2;
  });

  const ys = cells.map((c) => c.y);
  const w = WEIGHTS[kind];
  return (
    w.height * ((Math.min(...ys) + Math.max(...ys)) / 2 + 1) +
    w.eroded * full.length * eroded +
    w.across * across +
    w.upwards * upwards +
    w.holes * holes +
    w.wells * wells
  );
}

/** The built-in player for wells of hexagons and triangles. */
export function choosePlacementOnLattice(engine: Engine, considerHold: boolean): Placement | null {
  const { active, board, grid, rules } = engine;
  const { kind } = grid;
  if (!active || kind === 'square') return null;
  const best = (type: PieceType, start: CellPos & { readonly rotation: Rotation }, useHold: boolean): Placement | null => {
    let found: Placement | null = null;
    for (const place of placesOf(board, grid, type, start)) {
      const score = worth(board, kind, place.cells);
      if (!found || score > found.score) found = { useHold, piece: type, rotation: place.rotation, x: place.x, score, actions: place.actions };
    }
    return found;
  };
  const current = best(active.type, active, false);
  if (!considerHold || !rules.holdEnabled || engine.holdUsed) return current;
  const other = engine.hold ?? engine.preview(1)[0];
  if (!other) return current;
  const at = grid.start(other, undefined, board.width, rules.spawnRow);
  if (board.collidesCells(grid.cells(other, 0, undefined, at.x), at.x, at.y)) return current;
  const held = best(other, { x: at.x, y: at.y - (rules.spawnDrop ? 1 : 0), rotation: 0 }, true);
  return held && (!current || held.score > current.score + 1e-6) ? held : current;
}
