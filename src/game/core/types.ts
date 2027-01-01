import type { AbilityId } from '../mods/abilities';
import type { BombKind, ModId, ModSpec } from '../mods/config';
import type { PieceType, Rotation } from '../pieces/pieces';
import type { PieceSize } from '../pieces/shapes';
import type { ClearKind, ClearScore, SpinKind } from '../scoring/scoring';

export const GAME_ACTIONS = [
  'moveLeft',
  'moveRight',
  'softDrop',
  'hardDrop',
  'rotateCW',
  'rotateCCW',
  'rotate180',
  'hold',
  // One-cell shifts without auto shift (mouse control). Appended so replay action indices stay stable.
  'nudgeLeft',
  'nudgeRight',
  // The three power-ups a player takes along (nothing in games without them).
  'ability1',
  'ability2',
  'ability3',
] as const;
export type GameAction = (typeof GAME_ACTIONS)[number];

export interface HandlingConfig {
  /** Delayed auto shift, ms. */
  readonly dasMs: number;
  /** Auto repeat rate, ms per cell; 0 = instant to wall. */
  readonly arrMs: number;
  /** Soft-drop gravity multiplier; Infinity = instant (no lock). */
  readonly softDropFactor: number;
  /** Auto-shift is suppressed this long after spawning/rotating. */
  readonly dasCutMs: number;
  /** Rotation/hold pressed during entry delay applies at spawn (IRS/IHS). */
  readonly bufferInitialActions: boolean;
  /** Hard drop pressed during entry delay applies at spawn. */
  readonly bufferHardDrop: boolean;
  /** A hard drop goes through blocks where the piece fits into an empty space under them (replays from before there was this have none). */
  readonly dropThrough?: boolean;
}

export const DEFAULT_HANDLING: HandlingConfig = {
  dasMs: 167,
  arrMs: 33,
  softDropFactor: 20,
  dasCutMs: 0,
  bufferInitialActions: true,
  bufferHardDrop: true,
  dropThrough: false,
};

export interface ActivePiece {
  type: PieceType;
  rotation: Rotation;
  x: number;
  y: number;
  /** Absent for the tetromino itself. */
  size?: PieceSize;
  /** One of its blocks is special: `cell` counts the cells of the spawn state, `id` is a MARK. */
  mark?: { readonly cell: number; readonly id: number };
  /** The way it last stepped sideways (it slides on that way on slippery ground). */
  momentum?: -1 | 0 | 1;
  /** Cells it may still slide now that it has landed; absent until it does. */
  slide?: number;
  /** How long it has clung to blocks beside it, ms. */
  clung?: number;
  /** ms until it changes by itself, and how. */
  mutateIn?: number;
  mutation?: 'turn' | 'morph';
}

export type EnginePhase = 'falling' | 'entry' | 'gameOver' | 'complete';
/** The last two belong to modes: the infection took over, or every chance is used up. */
export type GameOverReason = 'blockOut' | 'lockOut' | 'infected' | 'misses';

export interface CellPos {
  readonly x: number;
  readonly y: number;
}

/** A block that went, as it was: which piece it came from and what was special about it. */
export interface GoneCell extends CellPos {
  readonly cell: number;
  readonly mark?: number;
}

/** Rewards of modes beyond the ordinary score. */
export type BonusId = 'explosion' | 'infected' | 'purified' | 'target' | 'round' | 'clock' | 'chain' | 'combo' | 'objective' | 'puzzle';

export type GameEvent =
  | { readonly type: 'spawn'; readonly tick: number; readonly piece: PieceType; readonly x: number; readonly y: number; readonly rotation: Rotation; readonly fromHold: boolean }
  | { readonly type: 'move'; readonly tick: number; readonly dx: number; readonly auto: boolean }
  | { readonly type: 'shiftBlocked'; readonly tick: number; readonly dir: -1 | 1 }
  | { readonly type: 'rotate'; readonly tick: number; readonly from: Rotation; readonly to: Rotation; readonly kick: number }
  | { readonly type: 'rotateFailed'; readonly tick: number }
  | { readonly type: 'softDrop'; readonly tick: number; readonly rows: number }
  | { readonly type: 'hardDrop'; readonly tick: number; readonly rows: number; readonly piece: PieceType; readonly cells: readonly CellPos[]; /** It went through blocks. */ readonly through?: boolean }
  | { readonly type: 'land'; readonly tick: number }
  | { readonly type: 'lockReset'; readonly tick: number; readonly remaining: number }
  | { readonly type: 'lock'; readonly tick: number; readonly piece: PieceType; readonly cells: readonly CellPos[]; readonly spin: SpinKind }
  | {
      readonly type: 'lineClear';
      readonly tick: number;
      readonly rows: readonly number[];
      readonly lines: number;
      /** How much that is in this well, from 1 to 4 and more (`clearSize`): for what shows and sounds, never for points. */
      readonly size: number;
      readonly spin: SpinKind;
      readonly kind: ClearKind;
      readonly backToBack: boolean;
      readonly backToBackCount: number;
      readonly combo: number;
      readonly perfectClear: boolean;
      readonly score: ClearScore;
      /** Snapshot of the cleared rows' cell values before removal (for effects). */
      readonly clearedCells: readonly GoneCell[];
      /** Clears this one set off without another piece: 0 or absent for the player's own. */
      readonly chain?: number;
    }
  | { readonly type: 'spinNoLines'; readonly tick: number; readonly spin: SpinKind; readonly kind: ClearKind; readonly points: number }
  | { readonly type: 'comboBreak'; readonly tick: number; readonly combo: number }
  | { readonly type: 'hold'; readonly tick: number; readonly held: PieceType; readonly swappedIn: PieceType }
  | { readonly type: 'holdDenied'; readonly tick: number }
  | { readonly type: 'levelUp'; readonly tick: number; readonly level: number }
  | { readonly type: 'goal'; readonly tick: number }
  | { readonly type: 'gameOver'; readonly tick: number; readonly reason: GameOverReason }
  | { readonly type: 'boardReset'; readonly tick: number }
  // ---- games with modifiers only
  /** A modifier begins to act, for `ms` (0: at once and over, -1: until further notice). */
  | { readonly type: 'modStart'; readonly tick: number; readonly id: ModId; readonly spec: ModSpec; readonly ms: number; readonly surprise: boolean }
  | { readonly type: 'modEnd'; readonly tick: number; readonly id: ModId }
  /** Something of this modifier happens in `ms`. */
  | { readonly type: 'modWarn'; readonly tick: number; readonly id: ModId; readonly ms: number }
  /** The well turned over, flipped like in a mirror, or gravity turned round (the stack fell `rows` to the other side). */
  | { readonly type: 'orientation'; readonly tick: number; readonly kind: 'turn' | 'mirror' | 'flip'; readonly turned: boolean; readonly mirrored: boolean; readonly rows: number }
  | { readonly type: 'cellsMoved'; readonly tick: number; readonly cause: 'sag' | 'fall'; readonly moves: readonly { readonly x: number; readonly from: number; readonly to: number }[] }
  | { readonly type: 'cellsRemoved'; readonly tick: number; readonly cause: 'crumble' | 'ability' | 'retry'; readonly cells: readonly GoneCell[] }
  /** Blocks set into the well by the mode: they come `from` above, or are simply there. */
  | { readonly type: 'cellsAdded'; readonly tick: number; readonly from: 'above' | 'place'; readonly cells: readonly CellPos[] }
  /** Blocks of the stack were infected: a new wave, or handed on by their neighbors (`spread`). */
  | { readonly type: 'infect'; readonly tick: number; readonly spread: boolean; readonly cells: readonly CellPos[] }
  | { readonly type: 'explosion'; readonly tick: number; readonly kind: BombKind; readonly x: number; readonly y: number; /** 0 for the first bomb, 1 for one it set off, … */ readonly order: number; readonly cells: readonly GoneCell[] }
  | { readonly type: 'garbage'; readonly tick: number; readonly rows: number; /** A shield took them. */ readonly blocked: boolean }
  | { readonly type: 'rowShift'; readonly tick: number; readonly shifts: readonly { readonly y: number; readonly dx: number }[] }
  | { readonly type: 'bonus'; readonly tick: number; readonly id: BonusId; readonly points: number; readonly value: number }
  | { readonly type: 'objective'; readonly tick: number; readonly state: 'new' | 'done' | 'missed'; readonly index: number }
  | { readonly type: 'ability'; readonly tick: number; readonly id: AbilityId; readonly state: 'used' | 'ended' | 'denied' | 'ready' }
  | { readonly type: 'life'; readonly tick: number; readonly left: number }
  | { readonly type: 'clock'; readonly tick: number; readonly addedMs: number }
  /** The falling piece changed by itself. */
  | { readonly type: 'mutate'; readonly tick: number; readonly piece: PieceType; readonly how: 'turn' | 'morph' }
  | { readonly type: 'queueTurn'; readonly tick: number; readonly reversed: boolean }
  /** The player took over the other of two falling pieces. */
  | { readonly type: 'swap'; readonly tick: number }
  | { readonly type: 'slide'; readonly tick: number; readonly dx: number };

export type GameEventType = GameEvent['type'];

export interface SessionStats {
  pieces: number;
  inputs: number;
  lines: number;
  singles: number;
  doubles: number;
  triples: number;
  quads: number;
  tSpins: number;
  tSpinMinis: number;
  perfectClears: number;
  maxCombo: number;
  maxBackToBack: number;
  softDropRows: number;
  hardDropRows: number;
  holds: number;
  /** Hard drops that went through blocks into an empty space. */
  through: number;
}

export function emptyStats(): SessionStats {
  return {
    pieces: 0,
    inputs: 0,
    lines: 0,
    singles: 0,
    doubles: 0,
    triples: 0,
    quads: 0,
    tSpins: 0,
    tSpinMinis: 0,
    perfectClears: 0,
    maxCombo: 0,
    maxBackToBack: 0,
    softDropRows: 0,
    hardDropRows: 0,
    holds: 0,
    through: 0,
  };
}
