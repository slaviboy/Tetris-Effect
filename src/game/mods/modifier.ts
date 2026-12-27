import type { ActivePiece, CellPos, GoneCell } from '../core/types';
import type { PieceSize } from '../pieces/shapes';
import type { SpinKind } from '../scoring/scoring';
import type { AbilityId } from './abilities';
import type { ModId, ModSpec } from './config';
import type { Objective } from './objectives';

/**
 * Plain switches and numbers a modifier turns while it acts. The runtime puts those of all acting
 * modifiers together; the engine and the drawing read the result (`ModRuntime.live`).
 */
export interface ModFlags {
  /** The next pieces, the held piece's use and the landing outline are taken away. */
  readonly hideNext?: boolean;
  readonly noHold?: boolean;
  readonly noGhost?: boolean;
  /** Blocks are jelly to look at. */
  readonly jelly?: boolean;
  /** After a clear every block sinks into the gaps below it. */
  readonly runny?: boolean;
  /** After a clear, blocks that hang together fall together. */
  readonly clumps?: boolean;
  /** Pieces hover before they lock. */
  readonly hover?: boolean;
  readonly size?: PieceSize;
  /** Blocks fade away this long after they landed, ms. */
  readonly fadeMs?: number;
  /** Only this many cells around the falling piece can be seen. */
  readonly darkRadius?: number;
  /** The well goes round once in this time, ms. */
  readonly turnMs?: number;
  /** Cells a piece slides after it landed. */
  readonly slide?: number;
  /** How long a piece may cling to blocks beside it, ms. */
  readonly clingMs?: number;
  /** Two pieces fall at once. */
  readonly twin?: boolean;
  /** Nothing falls and no clock runs. */
  readonly frozen?: boolean;
  /** The falling piece climbs. */
  readonly rising?: boolean;
  /** Nothing from outside touches the stack. */
  readonly shield?: boolean;
  /** Percent of the usual speed, lock delay and score. */
  readonly fall?: number;
  readonly lock?: number;
  readonly score?: number;
}

export interface LiveFlags {
  hideNext: boolean;
  noHold: boolean;
  noGhost: boolean;
  jelly: boolean;
  runny: boolean;
  clumps: boolean;
  hover: boolean;
  twin: boolean;
  frozen: boolean;
  rising: boolean;
  shield: boolean;
  size: PieceSize;
  /** 0 when off, like the next four. */
  fadeMs: number;
  darkRadius: number;
  turnMs: number;
  slide: number;
  clingMs: number;
  fall: number;
  lock: number;
  score: number;
}

export function noFlags(): LiveFlags {
  return {
    hideNext: false, noHold: false, noGhost: false, jelly: false, runny: false, clumps: false, hover: false, twin: false,
    frozen: false, rising: false, shield: false, size: 'normal', fadeMs: 0, darkRadius: 0, turnMs: 0, slide: 0, clingMs: 0,
    fall: 100, lock: 100, score: 100,
  };
}

/** Adds one modifier's switches: what is on stays on, percentages multiply, the stricter limit wins. */
export function addFlags(to: LiveFlags, f: ModFlags): void {
  if (f.hideNext) to.hideNext = true;
  if (f.noHold) to.noHold = true;
  if (f.noGhost) to.noGhost = true;
  if (f.jelly) to.jelly = true;
  if (f.runny) to.runny = true;
  if (f.clumps) to.clumps = true;
  if (f.hover) to.hover = true;
  if (f.twin) to.twin = true;
  if (f.frozen) to.frozen = true;
  if (f.rising) to.rising = true;
  if (f.shield) to.shield = true;
  if (f.size) to.size = f.size;
  if (f.fadeMs) to.fadeMs = to.fadeMs === 0 ? f.fadeMs : Math.min(to.fadeMs, f.fadeMs);
  if (f.darkRadius) to.darkRadius = to.darkRadius === 0 ? f.darkRadius : Math.min(to.darkRadius, f.darkRadius);
  if (f.turnMs) to.turnMs = f.turnMs;
  if (f.slide) to.slide = Math.max(to.slide, f.slide);
  if (f.clingMs) to.clingMs = Math.max(to.clingMs, f.clingMs);
  if (f.fall !== undefined) to.fall = Math.round((to.fall * f.fall) / 100);
  if (f.lock !== undefined) to.lock = Math.round((to.lock * f.lock) / 100);
  if (f.score !== undefined) to.score = Math.round((to.score * f.score) / 100);
}

/** One clear as modifiers see it. Rows and cells are where they were before anything moved. */
export interface Clear {
  readonly rows: readonly number[];
  readonly lines: number;
  readonly spin: SpinKind;
  /** 0: the player's own clear; 1 and up: what it set off. */
  readonly chain: number;
  /** The piece that did it (null for clears nobody placed a piece for). */
  readonly piece: ActivePiece | null;
  /** Everything that went: the rows, and what explosions took along. */
  readonly gone: readonly GoneCell[];
  readonly perfect: boolean;
}

/**
 * What a modifier may do and when. Every hook is optional; most modifiers need one or two. They
 * act through the runtime they were made with and keep their own state.
 */
export interface Modifier {
  readonly id: ModId;
  /** Read anew whenever the runtime is told to `refresh()`. */
  readonly flags?: ModFlags;
  begin?(): void;
  end?(): void;
  /** Every millisecond, unless everything is frozen. */
  tick?(): void;
  /** A piece is about to appear; it may be given a size or a special block. */
  dress?(piece: ActivePiece): void;
  /** A piece has been written into the well; full rows are still there. `cells` may be moved. */
  placed?(piece: ActivePiece, cells: CellPos[]): void;
  /** Rows went. */
  cleared?(clear: Clear): void;
  /** More rows that go now without being full (called until nobody has any). */
  more?(): readonly number[];
  /** A piece locked and nothing was cleared. */
  missed?(): void;
  /** Nothing moves any more and the next piece is due. Returns ms it should still wait. */
  settled?(): number;
  /** There is no room for the next piece. True: the modifier made some, the game goes on. */
  toppedOut?(): boolean;
  /** How high the stack is, where walls of the mode's own stand higher. */
  height?(): number;
  /** Adds what a player has to know to the status. */
  status?(status: ModStatus): void;
  /** Numbers that belong to the state of the game, for its hash. */
  state?(): readonly number[];
}

/** A counter that runs towards something: a gauge beside the well. */
export interface ModGauge {
  readonly id: ModId;
  readonly unit: 'ms' | 'pieces' | 'lines' | 'count';
  readonly value: number;
  readonly max: number;
  /** It is about to happen (or about to be too much). */
  readonly warn: boolean;
  /** How long before it happens the player is warned with a sign over the well, ms. */
  readonly warnMs?: number;
}

export interface AbilitySlot {
  readonly id: AbilityId;
  readonly cost: number;
  /** ms until it can be used again, and out of how many. */
  readonly cooldown: number;
  readonly cooldownMs: number;
  /** ms it still acts (0: it does not), and out of how many. */
  readonly acting: number;
  readonly actingMs: number;
  readonly ready: boolean;
}

/** What the HUD shows of the modifiers, put together on demand. */
export interface ModStatus {
  /** Modifiers that act for now, with the time left out of `ms` (-1: until another takes their place). */
  acting: { readonly spec: ModSpec; readonly left: number; readonly ms: number }[];
  gauges: ModGauge[];
  objective: { readonly objective: Objective; readonly progress: number; readonly index: number; readonly of: number; /** Pieces left for it; -1: no limit. */ readonly piecesLeft: number } | null;
  /** ms on the clock of the mode. */
  clock: { readonly left: number; readonly warn: boolean } | null;
  lives: { readonly left: number; readonly of: number } | null;
  /** The chain of a combo mode, and how many pieces may still miss. */
  chain: { readonly count: number; readonly grace: number } | null;
  /** The well stands on its head. */
  turned: boolean;
  /** Rows waiting to push up. */
  pendingRows: number;
  energy: { readonly value: number; readonly max: number; readonly slots: readonly AbilitySlot[] } | null;
}

/** Gauges for the panel of a mode: when the well flips over is only told on the well itself. */
export const panelGauges = (s: ModStatus): readonly ModGauge[] => s.gauges.filter((g) => g.id !== 'mirror');

/** What there is for the panel to show: nothing, gauges and chances (1), or something with words of its own (2). */
export function panelOf(s: ModStatus): 0 | 1 | 2 {
  if (s.objective || s.chain || s.acting.length > 0) return 2;
  return s.lives || panelGauges(s).length > 0 ? 1 : 0;
}

export function emptyStatus(): ModStatus {
  return { acting: [], gauges: [], objective: null, clock: null, lives: null, chain: null, turned: false, pendingRows: 0, energy: null };
}
