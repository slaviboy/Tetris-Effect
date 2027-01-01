import type { Board } from '../board/board';
import type { Engine } from '../core/engine';
import type { CellPos, GameAction } from '../core/types';
import { rotateState, type PieceType, type Rotation } from '../pieces/pieces';
import { centredColumn, kicksFor, shapeCells, spawnBottom, type PieceSize } from '../pieces/shapes';
import { choosePlacementOnLattice } from './latticeBot';

/** El-Tetris feature weights (Islam El-Ashi), tuned for line-clearing survival. */
const W = {
  landingHeight: -4.500158825082766,
  erodedCells: 3.4181268101392694,
  rowTransitions: -3.2178882868487753,
  columnTransitions: -9.348695305445199,
  holes: -7.899265427351652,
  wells: -3.3855972247263626,
};

export interface Placement {
  readonly useHold: boolean;
  readonly piece: PieceType;
  readonly rotation: Rotation;
  readonly x: number;
  readonly score: number;
  /** Actions to press after the hold (if any), ending with hardDrop; already the keys that do it in a turned or mirrored well. */
  readonly actions: readonly GameAction[];
}

interface Start {
  readonly x: number;
  readonly y: number;
  readonly rotation: Rotation;
  readonly size?: PieceSize;
  /** Cells a step sideways is. */
  readonly step: number;
  /** Another piece in the air: this one can neither pass through it nor be dropped onto it. */
  readonly around?: readonly CellPos[];
}

/** Reachable final (rotation, x, y) states via rotate-then-shift-then-drop, with their action lists. */
function enumerate(board: Board, type: PieceType, start: Start): { rotation: Rotation; x: number; y: number; actions: GameAction[] }[] {
  const { size, step, around = [] } = start;
  const hits = (rotation: Rotation, x: number, y: number): boolean => board.collidesCells(shapeCells(type, rotation, size), x, y) || meets(rotation, x, y);
  const meets = (rotation: Rotation, x: number, y: number): boolean => around.length > 0 && shapeCells(type, rotation, size).some((c) => around.some((o) => o.x === x + c.x && o.y === y + c.y));
  const results: { rotation: Rotation; x: number; y: number; actions: GameAction[] }[] = [];
  const rotationPlans: { deltas: (1 | 3 | 2)[]; actions: GameAction[] }[] = [
    { deltas: [], actions: [] },
    { deltas: [1], actions: ['rotateCW'] },
    { deltas: [1, 1], actions: ['rotateCW', 'rotateCW'] },
    { deltas: [3], actions: ['rotateCCW'] },
  ];
  const seen = new Set<string>();
  for (const plan of rotationPlans) {
    let { x, y, rotation } = start;
    let ok = true;
    for (const delta of plan.deltas) {
      const to = rotateState(rotation, delta);
      const kick = kicksFor(type, size, rotation, to).find(([dx, dy]) => dx % step === 0 && !hits(to, x + dx, y + dy));
      if (!kick) {
        ok = false;
        break;
      }
      x += kick[0];
      y += kick[1];
      rotation = to;
    }
    if (!ok) continue;
    for (const dir of [0, -1, 1]) {
      let cx = x;
      const moves: GameAction[] = [];
      while (true) {
        if (dir !== 0 || moves.length === 0) {
          let fy = y;
          while (!hits(rotation, cx, fy - 1)) fy--;
          const key = cellsKey(type, rotation, cx, fy, size);
          if (!seen.has(key) && !meets(rotation, cx, fy - 1)) {
            seen.add(key);
            results.push({ rotation, x: cx, y: fy, actions: [...plan.actions, ...moves, 'hardDrop'] });
          }
        }
        if (dir === 0) break;
        if (hits(rotation, cx + dir * step, y)) break;
        cx += dir * step;
        moves.push(dir < 0 ? 'moveLeft' : 'moveRight');
      }
    }
  }
  return results;
}

function cellsKey(type: PieceType, rotation: Rotation, x: number, y: number, size?: PieceSize): string {
  return shapeCells(type, rotation, size)
    .map((c) => `${x + c.x},${y + c.y}`)
    .sort()
    .join('|');
}

function evaluate(board: Board, type: PieceType, rotation: Rotation, x: number, y: number, size?: PieceSize): number {
  const b = board.clone();
  const cells = b.placeCells(shapeCells(type, rotation, size), x, y, 1);
  const full = b.fullRows();
  const removedPieceCells = cells.filter((c) => full.includes(c.y)).length;
  b.clearRows(full);
  const ys = cells.map((c) => c.y);
  const landingHeight = (Math.min(...ys) + Math.max(...ys)) / 2 + 1;
  const top = Math.min(b.height, b.visibleRows + 4);

  let rowTransitions = 0;
  for (let ry = 0; ry < top; ry++) {
    let prev = true;
    for (let cx = 0; cx < b.width; cx++) {
      const filled = b.get(cx, ry) !== 0;
      if (filled !== prev) rowTransitions++;
      prev = filled;
    }
    if (!prev) rowTransitions++;
  }

  let columnTransitions = 0;
  let holes = 0;
  let wells = 0;
  for (let cx = 0; cx < b.width; cx++) {
    let prev = true;
    let covered = false;
    for (let ry = top - 1; ry >= 0; ry--) {
      const filled = b.get(cx, ry) !== 0;
      if (filled) covered = true;
      else if (covered) holes++;
    }
    for (let ry = 0; ry < top; ry++) {
      const filled = b.get(cx, ry) !== 0;
      if (filled !== prev) columnTransitions++;
      prev = filled;
    }
    let depth = 0;
    for (let ry = top - 1; ry >= 0; ry--) {
      const empty = b.get(cx, ry) === 0;
      const leftFilled = cx === 0 || b.get(cx - 1, ry) !== 0;
      const rightFilled = cx === b.width - 1 || b.get(cx + 1, ry) !== 0;
      if (empty && leftFilled && rightFilled) {
        depth++;
        wells += depth;
      } else if (!empty) {
        depth = 0;
      }
    }
  }

  return (
    W.landingHeight * landingHeight +
    W.erodedCells * full.length * removedPieceCells +
    W.rowTransitions * rowTransitions +
    W.columnTransitions * columnTransitions +
    W.holes * holes +
    W.wells * wells
  );
}

function bestFor(board: Board, type: PieceType, start: Start, useHold: boolean): Placement | null {
  let best: Placement | null = null;
  for (const option of enumerate(board, type, start)) {
    const score = evaluate(board, type, option.rotation, option.x, option.y, start.size);
    if (!best || score > best.score) {
      best = { useHold, piece: type, rotation: option.rotation, x: option.x, score, actions: option.actions };
    }
  }
  return best;
}

/** Chooses the best placement for the current piece, optionally considering hold. */
export function choosePlacement(engine: Engine, considerHold = true): Placement | null {
  const active = engine.active;
  if (!active || active.slide !== undefined) return null;
  if (engine.grid.kind !== 'square') return choosePlacementOnLattice(engine, considerHold);
  const live = engine.mods?.live;
  const around = engine.companion ? engine.cellsOf(engine.companion) : [];
  const step = engine.mods?.unit ?? 1;
  const current = bestFor(engine.board, active.type, { x: active.x, y: active.y, rotation: active.rotation, size: active.size, step, around }, false);
  // With two pieces in the air Hold is another key, and some modifiers take it away.
  const canHold = considerHold && engine.rules.holdEnabled && !engine.holdUsed && !live?.noHold && !live?.twin && active.size !== 'single';
  const alt = canHold ? (engine.hold ?? engine.preview(1)[0]) : undefined;
  let chosen = current;
  if (alt) {
    const size = live && live.size !== 'normal' ? live.size : undefined;
    const middle = centredColumn(alt, size, engine.board.width);
    const altStart = {
      x: middle - (middle % step),
      y: spawnBottom(alt, size, engine.rules.spawnRow) - (engine.rules.spawnDrop ? 1 : 0),
      rotation: 0 as Rotation,
      size,
      step,
    };
    if (!engine.board.collidesCells(shapeCells(alt, 0, size), altStart.x, altStart.y)) {
      const held = bestFor(engine.board, alt, altStart, true);
      if (held && (!current || held.score > current.score + 1e-6)) chosen = held;
    }
  }
  const { mods } = engine;
  // The engine maps keys to actions; mapping twice gives the key for an action.
  return chosen && mods ? { ...chosen, actions: chosen.actions.map((a) => mods.mapAction(a)) } : chosen;
}
