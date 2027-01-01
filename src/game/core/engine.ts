import { Board } from '../board/board';
import { gridOf, type Grid, type Step } from '../grid/grid';
import { ROW_HEIGHT } from '../grid/lattice';
import { ModRuntime, type EngineControl } from '../mods/runtime';
import { pieceCellId, type Cell, type PieceType, type Rotation } from '../pieces/pieces';
import { centredColumn, shapeOf, spawnBottom } from '../pieces/shapes';
import { PieceQueue } from '../random/randomizer';
import { GRAVITY_ONE, TWENTY_G, gravityForLevel, guidelineGravity, lockDelayForLevel, type RuleConfig } from '../rules/rules';
import { detectSpin } from '../rules/spin';
import { classifyClear, isDifficult, scoreClear, type SpinKind } from '../scoring/scoring';
import {
  DEFAULT_HANDLING,
  emptyStats,
  type ActivePiece,
  type CellPos,
  type EnginePhase,
  type GameAction,
  type GameEvent,
  type GameOverReason,
  type GoneCell,
  type HandlingConfig,
  type SessionStats,
} from './types';

export const ENGINE_VERSION = 1;

/** A sliding piece moves one cell in this time, ms. */
const SLIDE_STEP_MS = 45;
/** A climbing piece rises one row in this time, ms. */
const RISE_STEP_MS = 90;

/** What the engine keeps about a piece in the air. */
interface Fall {
  gravityAcc: number;
  lockTimer: number;
  lockResets: number;
  lowestY: number;
  grounded: boolean;
  lastActionRotation: boolean;
  lastKickIndex: number;
  slideTimer: number;
}

function freshFall(): Fall {
  return { gravityAcc: 0, lockTimer: 0, lockResets: 0, lowestY: 0, grounded: false, lastActionRotation: false, lastKickIndex: -1, slideTimer: 0 };
}

export interface EngineOptions {
  readonly rules: RuleConfig;
  readonly seed: number;
  readonly handling?: HandlingConfig;
}

export interface EngineSnapshot {
  readonly cells: Uint8Array;
  /** Which way a well of triangles lies. */
  readonly fold?: 0 | 1;
  readonly active: ActivePiece | null;
  readonly hold: PieceType | null;
  readonly holdUsed: boolean;
  readonly queue: ReturnType<PieceQueue['snapshot']>;
  readonly score: number;
  readonly lines: number;
  readonly level: number;
  readonly combo: number;
  readonly backToBackActive: boolean;
  readonly backToBackCount: number;
  readonly stats: SessionStats;
}

/**
 * Deterministic falling-tetromino engine. Time advances in fixed 1 ms ticks via `step()`.
 * Inputs (`press`/`release`) take effect at the current tick. No DOM/clock access.
 */
export class Engine {
  readonly rules: RuleConfig;
  readonly seed: number;
  /** What the cells are, and with that how pieces look, move and turn. */
  readonly grid: Grid;
  readonly board: Board;
  readonly queue: PieceQueue;
  handling: HandlingConfig;

  tick = 0;
  phase: EnginePhase = 'entry';
  gameOverReason: GameOverReason | null = null;
  active: ActivePiece | null = null;
  hold: PieceType | null = null;
  holdUsed = false;
  score = 0;
  lines = 0;
  level: number;
  combo = -1;
  backToBackActive = false;
  backToBackCount = 0;
  stats: SessionStats = emptyStats();
  /** Incremented whenever the active piece changes position/rotation/type. */
  pieceVersion = 0;

  /** What the modifiers of the mode do; null in modes without any. */
  readonly mods: ModRuntime | null;

  private gravityOverride: number | null = null;
  private entryTimer = 0;
  /** How the falling piece falls. */
  private fall = freshFall();

  private leftHeld = false;
  private rightHeld = false;
  private softHeld = false;
  private dir: -1 | 0 | 1 = 0;
  private dasTimer = 0;
  private arrAcc = 0;
  private autoShifting = false;
  private dasCutUntil = 0;

  /** Turns clockwise a piece that is yet to come begins with. */
  private bufferedRotation = 0;
  private bufferedHold = false;
  private bufferedHardDrop = false;

  private heldMark: ActivePiece['mark'];
  /** The second piece in the air (Double Trouble), and when the next one of those comes. */
  private other: { piece: ActivePiece; fall: Fall } | null = null;
  private otherIn = 0;
  /** With two pieces in the air the well settles while the other one falls: ms until its next step, 0: settled. */
  private settleIn = 0;

  private events: GameEvent[] = [];

  constructor(options: EngineOptions) {
    this.rules = options.rules;
    this.seed = options.seed >>> 0;
    this.handling = options.handling ?? DEFAULT_HANDLING;
    this.grid = gridOf(this.rules.grid, this.rules.pieceSet);
    this.board = new Board(this.rules.boardWidth, this.rules.visibleRows, Math.max(4, this.rules.hiddenRows), this.grid.kind === 'triangle');
    this.queue = new PieceQueue(this.seed, this.rules.randomizer);
    this.level = Math.max(1, this.rules.startLevel);
    this.entryTimer = 0;
    this.mods = this.rules.mods ? new ModRuntime(this, this.control(), this.rules.mods) : null;
  }

  // ------------------------------------------------------------------ queries

  /** How high the stack is that can end the game; walls that belong to a mode do not count. */
  get dangerHeight(): number {
    return this.mods?.dangerHeight() ?? this.board.stackHeight();
  }

  /** How much room is left between that height and the top of the well, in rows of square blocks. */
  get roomAbove(): number {
    return (this.board.visibleRows - this.dangerHeight) * ROW_HEIGHT[this.grid.kind];
  }

  get isOver(): boolean {
    return this.phase === 'gameOver' || this.phase === 'complete';
  }

  get currentGravity(): number {
    const gravity = this.gravityOverride ?? gravityForLevel(this.rules, this.level);
    return this.mods ? Math.floor((gravity * this.mods.live.fall) / 100) : gravity;
  }

  get currentLockDelay(): number {
    const delay = lockDelayForLevel(this.rules, this.level);
    return this.mods ? Math.round((delay * this.mods.live.lock) / 100) : delay;
  }

  /** The second piece in the air, which falls without the player (Double Trouble). */
  get companion(): ActivePiece | null {
    return this.other?.piece ?? null;
  }

  /** Remaining lock delay in [0, 1] (1 = full), for lock-progress visuals. */
  get lockProgress(): number {
    if (!this.active || !this.fall.grounded || this.rules.lockResetMode === 'infinite') return 0;
    return Math.min(1, this.fall.lockTimer / Math.max(1, this.currentLockDelay));
  }

  /** How far the piece is on its way to where it falls next, in [0, 1): 0 where something is under it. For drawing only. */
  get fallProgress(): number {
    if (!this.active || this.fall.grounded || this.mods?.live.rising) return 0;
    return Math.min(1, this.fall.gravityAcc / GRAVITY_ONE);
  }

  get lockResetsRemaining(): number {
    return Math.max(0, this.rules.maxLockResets - this.fall.lockResets);
  }

  get isGrounded(): boolean {
    return this.fall.grounded;
  }

  preview(count = this.rules.previewCount): readonly PieceType[] {
    return this.queue.peek(count);
  }

  /** Y position the active piece would land at (ghost). */
  ghostY(): number {
    return this.resting()?.y ?? 0;
  }

  activeCells(): CellPos[] {
    return this.active ? this.cellsOf(this.active) : [];
  }

  /** The cells a piece fills in the well. */
  cellsOf(p: ActivePiece): CellPos[] {
    return this.grid.cells(p.type, p.rotation, p.size, p.x).map((c) => ({ x: p.x + c.x, y: p.y + c.y }));
  }

  /**
   * Where a falling piece would come to rest if it were dropped now: on the stack, after its slide
   * on slippery ground, and on top of the other piece when that one gets there first. Or under
   * blocks, where the player lets their drops go through them.
   */
  resting(p: ActivePiece | null = this.active): { x: number; y: number } | null {
    if (!p) return null;
    const gap = p === this.active ? this.gapUnder(p) : null;
    if (gap !== null) return { x: p.x, y: gap };
    const below = p === this.active ? this.companion : this.active;
    const first = below && below.y < p.y ? this.restCells(below) : NO_CELLS;
    let x = p.x;
    let y = this.dropFrom(p, x, p.y, first);
    const dir = (p.momentum ?? 0) * this.unit;
    for (let left = p.slide ?? this.mods?.live.slide ?? 0; left > 0 && dir !== 0; left--) {
      if (this.hits(this.grid.cells(p.type, p.rotation, p.size, x + dir), x + dir, y, first)) break;
      x += dir;
      y = this.dropFrom(p, x, y, first);
    }
    return { x, y };
  }

  /** The cells of `resting()`, for the outline that shows where the piece will land. */
  restingCells(p: ActivePiece | null = this.active): CellPos[] {
    const at = this.resting(p);
    return p && at ? this.cellsOf({ ...p, x: at.x, y: at.y }) : [];
  }

  private restCells(p: ActivePiece): CellPos[] {
    return this.cellsOf({ ...p, y: this.dropFrom(p, p.x, p.y) });
  }

  /**
   * With drops that go through blocks: the empty space under the stack's top that a piece fits into. It
   * lies on something there, as everywhere. Of several it is the one where the piece fills the most
   * rows, then the lowest. Null where there is none: the piece lands on the stack.
   */
  private gapUnder(p: ActivePiece): number | null {
    if (!this.handling.dropThrough) return null;
    const { fall } = this.grid;
    const cells = this.grid.cells(p.type, p.rotation, p.size, p.x);
    const below = this.grid.below(p.type, p.rotation, p.size, p.x);
    const top = this.dropFrom(p, p.x, p.y);
    let gap: number | null = null;
    let most = -1;
    // 0 minus it, as the lowest place is 0 and never -0: it ends up in saved states.
    const floor = 0 - Math.min(...cells.map((c) => c.y));
    for (let y = floor + ((top - floor) % fall); y < top; y += fall) {
      if (this.taken(p, cells, p.x, y) || !this.taken(p, below, p.x, y - fall)) continue;
      const rows = this.rowsFilled(cells, y);
      if (rows > most) [gap, most] = [y, rows];
    }
    return gap;
  }

  /** How many rows would be full with a piece's cells at height `y`. */
  private rowsFilled(cells: readonly Cell[], y: number): number {
    const added = new Map<number, number>();
    for (const c of cells) added.set(y + c.y, (added.get(y + c.y) ?? 0) + 1);
    return [...added].filter(([row, n]) => this.board.filledInRow(row) + n === this.board.width).length;
  }

  private hits(cells: readonly Cell[], x: number, y: number, also: readonly CellPos[]): boolean {
    if (this.board.collidesCells(cells, x, y)) return true;
    return also.length > 0 && cells.some((c) => also.some((o) => o.x === x + c.x && o.y === y + c.y));
  }

  private dropFrom(p: ActivePiece, x: number, from: number, also: readonly CellPos[] = NO_CELLS): number {
    const { fall } = this.grid;
    const way = this.grid.below(p.type, p.rotation, p.size, x);
    let y = from;
    while (!this.hits(way, x, y - fall, also)) y -= fall;
    return y;
  }

  drainEvents(): GameEvent[] {
    if (this.events.length === 0) return EMPTY_EVENTS;
    const out = this.events;
    this.events = [];
    return out;
  }

  // ------------------------------------------------------------------ control

  setHandling(handling: HandlingConfig): void {
    // The piece may land somewhere else from now on.
    if (handling.dropThrough !== this.handling.dropThrough) this.pieceVersion++;
    this.handling = handling;
  }

  /** Used by modes (e.g. Voyage legs) to drive speed externally. */
  setLevel(level: number): void {
    const next = Math.max(1, Math.floor(level));
    if (next !== this.level) {
      this.level = next;
      this.emit({ type: 'levelUp', tick: this.tick, level: next });
    }
  }

  /** Overrides gravity (fixed-point rows/ms); null restores the level curve. */
  setGravityOverride(gravity: number | null): void {
    this.gravityOverride = gravity;
  }

  /** Releases every held input (focus loss, pause). */
  releaseAll(): void {
    this.leftHeld = this.rightHeld = this.softHeld = false;
    this.dir = 0;
    this.autoShifting = false;
  }

  press(key: GameAction): void {
    if (this.isOver) return;
    this.stats.inputs++;
    const action = this.mods ? this.mods.mapAction(key) : key;
    switch (action) {
      case 'moveLeft':
      case 'moveRight': {
        const d: -1 | 1 = action === 'moveLeft' ? -1 : 1;
        if (d === -1) this.leftHeld = true;
        else this.rightHeld = true;
        this.dir = d;
        this.dasTimer = 0;
        this.arrAcc = 0;
        this.autoShifting = false;
        if (this.active) {
          if (!this.shift(d, false)) this.emit({ type: 'shiftBlocked', tick: this.tick, dir: d });
          if (this.handling.dasMs === 0) this.beginAutoShift();
        }
        break;
      }
      case 'nudgeLeft':
      case 'nudgeRight': {
        const d: -1 | 1 = action === 'nudgeLeft' ? -1 : 1;
        if (this.active && !this.shift(d, false)) this.emit({ type: 'shiftBlocked', tick: this.tick, dir: d });
        break;
      }
      case 'softDrop':
        this.softHeld = true;
        if (this.active && this.handling.softDropFactor === Infinity) this.sonicDrop(true);
        break;
      case 'hardDrop':
        if (this.active) this.hardDrop();
        else if (this.phase === 'entry' && this.handling.bufferHardDrop) this.bufferedHardDrop = true;
        break;
      case 'rotateCW':
      case 'rotateCCW':
      case 'rotate180': {
        const { turns } = this.grid;
        const delta = action === 'rotateCW' ? 1 : action === 'rotateCCW' ? turns - 1 : turns / 2;
        if (action === 'rotate180' && !this.rules.rotation180) break;
        if (this.active) this.turn(delta);
        else if (this.phase === 'entry' && this.handling.bufferInitialActions) this.bufferedRotation = delta;
        break;
      }
      case 'hold':
        if (this.mods?.live.twin) this.switchPiece();
        else if (this.active) this.doHold();
        else if (this.phase === 'entry' && this.handling.bufferInitialActions) this.bufferedHold = true;
        break;
      case 'ability1':
        this.mods?.abilities?.use(0);
        break;
      case 'ability2':
        this.mods?.abilities?.use(1);
        break;
      case 'ability3':
        this.mods?.abilities?.use(2);
        break;
    }
  }

  release(key: GameAction): void {
    const action = this.mods ? this.mods.mapAction(key) : key;
    switch (action) {
      case 'moveLeft':
        this.leftHeld = false;
        if (this.dir === -1) this.switchDirection(this.rightHeld ? 1 : 0);
        break;
      case 'moveRight':
        this.rightHeld = false;
        if (this.dir === 1) this.switchDirection(this.leftHeld ? -1 : 0);
        break;
      case 'softDrop':
        this.softHeld = false;
        break;
      default:
        break;
    }
  }

  /** Advances simulation time by one millisecond. */
  step(): void {
    if (this.isOver) return;
    this.tick++;
    if (this.dir !== 0) this.dasTimer++;
    if (this.mods) {
      this.mods.tick();
      if (this.isOver) return;
    }

    if (this.phase === 'entry') {
      this.entryTimer--;
      if (this.entryTimer <= 0) this.nextPiece();
    } else if (this.phase === 'falling' && this.active) {
      if (this.active.slide === undefined) this.updateAutoShift();
      this.updateFall();
    }
    if (this.mods && (this.other || this.settleIn > 0 || this.mods.live.twin)) this.updateOther();

    const goal = this.rules.goal;
    if (goal.kind === 'time' && !this.isOver && this.tick >= goal.ms) this.complete();
  }

  /** Steps until `targetTick` (inclusive) or the game ends. */
  advanceTo(targetTick: number): void {
    while (this.tick < targetTick && !this.isOver) this.step();
  }

  /** Begins the game: spawns the first piece. */
  start(): void {
    if (this.phase !== 'entry' || this.active || this.tick !== 0 || this.stats.pieces !== 0) return;
    this.mods?.start();
    if (!this.isOver) this.spawn(null, false);
  }

  // ------------------------------------------------------------------ snapshots (Practice undo)

  snapshot(): EngineSnapshot {
    return {
      cells: this.board.cells.slice(),
      ...(this.board.folds ? { fold: this.board.fold } : {}),
      active: this.active ? { ...this.active } : null,
      hold: this.hold,
      holdUsed: this.holdUsed,
      queue: this.queue.snapshot(),
      score: this.score,
      lines: this.lines,
      level: this.level,
      combo: this.combo,
      backToBackActive: this.backToBackActive,
      backToBackCount: this.backToBackCount,
      stats: { ...this.stats },
    };
  }

  restore(s: EngineSnapshot): void {
    this.board.cells.set(s.cells);
    this.board.fold = s.fold ?? 0;
    this.board.version++;
    this.active = s.active ? { ...s.active } : null;
    this.hold = s.hold;
    this.holdUsed = s.holdUsed;
    this.queue.restore(s.queue);
    this.score = s.score;
    this.lines = s.lines;
    this.level = s.level;
    this.combo = s.combo;
    this.backToBackActive = s.backToBackActive;
    this.backToBackCount = s.backToBackCount;
    this.stats = { ...s.stats };
    this.phase = this.active ? 'falling' : 'entry';
    this.entryTimer = 0;
    this.resetPieceState();
    this.pieceVersion++;
  }

  /** FNV-1a hash of the observable game state (replay verification). */
  stateHash(): number {
    let h = 0x811c9dc5;
    const mix = (v: number): void => {
      h ^= v & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (v >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (v >>> 16) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (v >>> 24) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    };
    for (let i = 0; i < this.board.cells.length; i++) mix(this.board.cells[i] as number);
    mix(this.score);
    mix(this.lines);
    mix(this.level);
    mix(this.tick);
    mix(this.stats.pieces);
    if (this.active) {
      mix(pieceCellId(this.active.type));
      mix(this.active.rotation);
      mix(this.active.x + 100);
      mix(this.active.y + 100);
    }
    for (const p of this.queue.peek(7)) mix(pieceCellId(p));
    if (this.board.folds) mix(this.board.fold);
    if (this.mods) {
      for (const v of this.mods.state()) mix(v);
      const second = this.other?.piece;
      if (second) for (const v of [pieceCellId(second.type), second.rotation, second.x + 100, second.y + 100]) mix(v);
    }
    return h >>> 0;
  }

  // ------------------------------------------------------------------ internals

  private emit(e: GameEvent): void {
    this.events.push(e);
  }

  private switchDirection(next: -1 | 0 | 1): void {
    this.dir = next;
    this.dasTimer = 0;
    this.arrAcc = 0;
    this.autoShifting = false;
  }

  private resetPieceState(): void {
    this.fall = freshFall();
    this.fall.lowestY = this.active ? this.active.y : 0;
    this.fall.grounded = this.active ? this.stands(this.active) : false;
  }

  /** Something is in the way where the piece would be: a wall, the stack, or the other piece in the air. */
  private collides(p: ActivePiece, dx: number, dy: number, rotation: Rotation = p.rotation): boolean {
    return this.taken(p, this.grid.cells(p.type, rotation, p.size, p.x + dx), p.x + dx, p.y + dy);
  }

  private taken(p: ActivePiece, cells: readonly Cell[], x: number, y: number): boolean {
    if (this.board.collidesCells(cells, x, y)) return true;
    return this.other !== null && this.other.piece !== p && this.meets(cells, x, y, this.other.piece);
  }

  private meets(cells: readonly Cell[], x: number, y: number, other: ActivePiece): boolean {
    const theirs = this.grid.cells(other.type, other.rotation, other.size, other.x);
    return cells.some((c) => theirs.some((o) => o.x + other.x === c.x + x && o.y + other.y === c.y + y));
  }

  /** The piece cannot fall: something is right under it, be it the other piece in the air. */
  private lies(p: ActivePiece): boolean {
    return this.taken(p, this.grid.below(p.type, p.rotation, p.size, p.x), p.x, p.y - this.grid.fall);
  }

  /** The stack or the floor holds the piece (the other piece in the air does not). */
  private stands(p: ActivePiece): boolean {
    return this.board.collidesCells(this.grid.below(p.type, p.rotation, p.size, p.x), p.x, p.y - this.grid.fall);
  }

  /** The step to the side that is free, null if none is. */
  private aside(p: ActivePiece, dir: number): Step | null {
    const ways = this.grid.aside(p.type, p.rotation, p.size, p.x, p.y, dir * this.unit);
    return ways.find((way) => !this.taken(p, way.cells, p.x + way.dx, p.y + way.dy)) ?? null;
  }

  /** The well may still have something to do before the next piece comes. */
  private nextPiece(): void {
    if (this.mods) {
      const wait = this.mods.settle();
      if (this.isOver) return;
      if (wait > 0) {
        this.entryTimer = wait;
        return;
      }
    }
    const goal = this.rules.goal;
    if (goal.kind === 'pieces' && this.stats.pieces >= goal.pieces) {
      this.complete();
      return;
    }
    this.spawn(null, false);
  }

  /** `aside`: the piece comes beside the one the player steers, and falls without them. */
  private spawn(forced: PieceType | null, fromHold: boolean, aside = false): void {
    const type = forced ?? this.queue.next();
    const piece: ActivePiece = { type, rotation: 0, x: 0, y: 0 };
    if (this.mods) {
      if (forced !== null && this.heldMark) piece.mark = this.heldMark;
      this.mods.dress(piece, forced !== null);
    }
    this.toSpawn(piece);
    if (this.board.collidesCells(this.grid.cells(type, 0, piece.size, piece.x), piece.x, piece.y)) {
      if (this.mods?.toppedOut()) {
        // A mode made room: the next piece tries again.
        if (!this.isOver) this.spawn(null, false, aside);
        return;
      }
      if (this.isOver) return;
      if (this.rules.topOut === 'clearBoard') {
        this.board.clear();
        this.emit({ type: 'boardReset', tick: this.tick });
      } else {
        this.active = null;
        this.gameOver('blockOut');
        return;
      }
    }
    this.active = piece;
    this.phase = 'falling';
    this.resetPieceState();
    this.pieceVersion++;
    this.emit({ type: 'spawn', tick: this.tick, piece: type, x: piece.x, y: piece.y, rotation: 0, fromHold });

    // Initial hold / rotation (buffered during entry delay).
    if (this.bufferedHold) {
      this.bufferedHold = false;
      if (this.doHold()) return;
    }
    if (this.bufferedRotation !== 0) {
      const delta = this.bufferedRotation;
      this.bufferedRotation = 0;
      this.turn(delta);
    }
    if (this.rules.spawnDrop && this.active && !this.lies(this.active)) {
      this.active.y -= this.grid.fall;
      this.fall.lowestY = this.active.y;
    }
    if (!this.active) return;
    if (this.currentGravity >= TWENTY_G && !this.held) this.sonicDrop(false);
    if (aside) {
      this.updateGrounded();
      return;
    }
    this.dasCutUntil = this.tick + this.handling.dasCutMs;
    if (this.dir !== 0 && this.dasTimer >= this.handling.dasMs) this.beginAutoShift();
    if (this.softHeld && this.handling.softDropFactor === Infinity) this.sonicDrop(true);
    this.updateGrounded();
    if (this.bufferedHardDrop) {
      this.bufferedHardDrop = false;
      this.hardDrop();
    }
  }

  /** Puts a piece where new ones come in: in the middle, or beside the one that is already in the air. */
  private toSpawn(p: ActivePiece): void {
    const { width } = this.board;
    const middle = this.grid.start(p.type, p.size, width, this.rules.spawnRow, this.board.fold);
    p.x = middle.x - (middle.x % this.unit);
    p.y = middle.y;
    if (!this.mods?.live.twin) return;
    const half = Math.floor(width / 2);
    const box = shapeOf(p.type, p.size).boxSize;
    const near = this.other?.piece;
    const right = near ? this.cellsOf(near).reduce((sum, c) => sum + c.x, 0) / this.cellsOf(near).length < (width - 1) / 2 : false;
    p.x = Math.max(0, Math.min(width - box, centredColumn(p.type, p.size, half, right ? width - half : 0)));
    p.x -= p.x % this.unit;
  }

  /** How many cells a step sideways is: two where every piece is a giant. */
  private get unit(): number {
    return this.mods?.unit ?? 1;
  }

  /** Nothing falls and nothing locks: everything is frozen, or the piece climbs. */
  private get held(): boolean {
    const live = this.mods?.live;
    return live !== undefined && (live.frozen || live.rising);
  }

  private shift(dir: number, auto: boolean): boolean {
    const p = this.active;
    const way = p && p.slide === undefined ? this.aside(p, dir) : null;
    if (!p || !way) return false;
    p.x += way.dx;
    p.y += way.dy;
    if (this.mods) p.momentum = way.dx > 0 ? 1 : -1;
    this.fall.lastActionRotation = false;
    this.afterMove();
    this.emit({ type: 'move', tick: this.tick, dx: way.dx, auto });
    return true;
  }

  private shiftToWall(dir: number, auto: boolean): void {
    const p = this.active;
    if (!p || p.slide !== undefined) return;
    let moved = 0;
    for (let way = this.aside(p, dir); way; way = this.aside(p, dir)) {
      p.x += way.dx;
      p.y += way.dy;
      moved += way.dx;
    }
    if (moved !== 0) {
      if (this.mods) p.momentum = moved > 0 ? 1 : -1;
      this.fall.lastActionRotation = false;
      this.afterMove();
      this.emit({ type: 'move', tick: this.tick, dx: moved, auto });
    }
  }

  private beginAutoShift(): void {
    if (!this.active || this.dir === 0 || this.tick < this.dasCutUntil) return;
    this.autoShifting = true;
    this.arrAcc = 0;
    if (this.handling.arrMs === 0) this.shiftToWall(this.dir, true);
    else this.shift(this.dir, true);
  }

  private updateAutoShift(): void {
    if (this.dir === 0 || this.dasTimer < this.handling.dasMs || this.tick < this.dasCutUntil) return;
    if (!this.autoShifting) {
      this.beginAutoShift();
      return;
    }
    if (this.handling.arrMs === 0) {
      this.shiftToWall(this.dir, true);
      return;
    }
    this.arrAcc++;
    while (this.arrAcc >= this.handling.arrMs && this.active) {
      this.arrAcc -= this.handling.arrMs;
      if (!this.shift(this.dir, true)) {
        this.arrAcc = 0;
        break;
      }
    }
  }

  /** One millisecond of falling, sliding or lying on the ground. */
  private updateFall(): void {
    const p = this.active;
    if (!p) return;
    if (p.slide !== undefined) {
      this.updateSlide(p);
      return;
    }
    this.updateGravity();
    if (this.active) this.updateLock();
  }

  private softGravity(): number {
    const base = Math.max(this.currentGravity, guidelineGravity(1));
    return Math.min(base * this.handling.softDropFactor, TWENTY_G);
  }

  private updateGravity(): void {
    const p = this.active;
    if (!p) return;
    const soft = this.softHeld;
    if (this.mods && !soft) {
      const { live } = this.mods;
      if (live.frozen) return;
      if (live.rising) {
        this.rise(p);
        return;
      }
      // Sticky blocks: the piece hangs on to what it touches for a moment, then falls on.
      if (live.clingMs > 0 && (p.clung ?? 0) < live.clingMs && !this.stands(p) && this.touches(p)) {
        p.clung = (p.clung ?? 0) + 1;
        return;
      }
    }
    const g = soft ? this.softGravity() : this.currentGravity;
    if (g >= TWENTY_G) {
      this.sonicDrop(soft);
      return;
    }
    if (this.lies(p)) {
      this.fall.gravityAcc = 0;
      return;
    }
    this.fall.gravityAcc += g;
    let rows = 0;
    while (this.fall.gravityAcc >= GRAVITY_ONE) {
      this.fall.gravityAcc -= GRAVITY_ONE;
      if (this.lies(p)) {
        this.fall.gravityAcc = 0;
        break;
      }
      p.y -= this.grid.fall;
      rows++;
    }
    if (rows > 0) this.onFell(rows, soft);
  }

  /** A block of the stack is right beside the piece. */
  private touches(p: ActivePiece): boolean {
    return this.cellsOf(p).some((c) => this.board.get(c.x - 1, c.y) !== 0 || this.board.get(c.x + 1, c.y) !== 0);
  }

  /** Gravity Control: the piece climbs back, no higher than where it came in. */
  private rise(p: ActivePiece): void {
    this.fall.gravityAcc++;
    this.fall.lockTimer = 0;
    if (this.fall.gravityAcc < RISE_STEP_MS) return;
    this.fall.gravityAcc = 0;
    if (p.y >= spawnBottom(p.type, p.size, this.rules.spawnRow) - 1 || this.collides(p, 0, 1)) return;
    p.y++;
    this.fall.lowestY = p.y;
    this.fall.lockResets = 0;
    this.fall.lastActionRotation = false;
    this.pieceVersion++;
    this.updateGrounded();
  }

  /** On slippery ground a piece that would lock slides on first. True: it does. */
  private beginSlide(): boolean {
    const p = this.active;
    const cells = this.mods?.live.slide ?? 0;
    if (!p || cells === 0 || !p.momentum || p.slide !== undefined || this.collides(p, p.momentum * this.unit, 0)) return false;
    p.slide = cells;
    this.fall.slideTimer = SLIDE_STEP_MS;
    return true;
  }

  private updateSlide(p: ActivePiece): void {
    if (--this.fall.slideTimer > 0) return;
    this.fall.slideTimer = SLIDE_STEP_MS;
    const dir = (p.momentum ?? 0) * this.unit;
    if (dir === 0 || !p.slide || this.collides(p, dir, 0)) {
      this.lockPiece();
      return;
    }
    p.slide--;
    p.x += dir;
    while (!this.lies(p)) p.y -= this.grid.fall;
    this.fall.lastActionRotation = false;
    this.pieceVersion++;
    this.emit({ type: 'slide', tick: this.tick, dx: dir });
  }

  /** Drops the piece to the floor without locking (20G gravity or instant soft drop). */
  private sonicDrop(soft: boolean): void {
    const p = this.active;
    if (!p) return;
    let rows = 0;
    while (!this.lies(p)) {
      p.y -= this.grid.fall;
      rows++;
    }
    this.fall.gravityAcc = 0;
    if (rows > 0) this.onFell(rows, soft);
  }

  private onFell(rows: number, soft: boolean): void {
    const p = this.active as ActivePiece;
    this.fall.lastActionRotation = false;
    if (soft) {
      this.stats.softDropRows += rows;
      this.addScore(rows * this.rules.scoring.softDropPerRow);
      this.emit({ type: 'softDrop', tick: this.tick, rows });
    }
    if (p.y < this.fall.lowestY) {
      this.fall.lowestY = p.y;
      if (this.rules.lockResetMode !== 'infinite') {
        this.fall.lockResets = 0;
        this.fall.lockTimer = 0;
      }
    }
    this.pieceVersion++;
    this.updateGrounded();
  }

  private updateGrounded(): void {
    const p = this.active;
    if (!p) return;
    const was = this.fall.grounded;
    this.fall.grounded = this.stands(p);
    if (this.fall.grounded && !was) this.emit({ type: 'land', tick: this.tick });
  }

  /** Lock-delay bookkeeping after a successful translation/rotation. */
  private afterMove(): void {
    const p = this.active as ActivePiece;
    const wasGrounded = this.fall.grounded;
    this.pieceVersion++;
    if (p.y < this.fall.lowestY) {
      this.fall.lowestY = p.y;
      this.fall.lockResets = 0;
      this.fall.lockTimer = 0;
    }
    this.updateGrounded();
    if (this.rules.lockResetMode === 'move' && (wasGrounded || this.fall.grounded)) {
      if (this.fall.lockResets < this.rules.maxLockResets) {
        this.fall.lockResets++;
        this.fall.lockTimer = 0;
        this.emit({ type: 'lockReset', tick: this.tick, remaining: this.rules.maxLockResets - this.fall.lockResets });
      }
    }
  }

  private updateLock(): void {
    if (!this.fall.grounded || this.rules.lockResetMode === 'infinite' || this.held) return;
    this.fall.lockTimer++;
    if (this.fall.lockTimer >= this.currentLockDelay && !this.beginSlide()) this.lockPiece();
  }

  /** Turns the piece clockwise, by `delta` of the turns the grid knows. */
  private turn(delta: number): boolean {
    const p = this.active;
    if (!p || p.slide !== undefined) return false;
    const from = p.rotation;
    const to = ((from + delta) % this.grid.turns) as Rotation;
    const tests = this.grid.kicks(p.type, p.size, from, to, p.x, p.y);
    for (let i = 0; i < tests.length; i++) {
      const [dx, dy] = tests[i] as readonly [number, number];
      if (dx % this.unit === 0 && !this.collides(p, dx, dy, to)) {
        p.rotation = to;
        p.x += dx;
        p.y += dy;
        this.afterMove();
        this.fall.lastActionRotation = true;
        this.fall.lastKickIndex = i;
        this.dasCutUntil = Math.max(this.dasCutUntil, this.tick + this.handling.dasCutMs);
        this.emit({ type: 'rotate', tick: this.tick, from, to, kick: i });
        return true;
      }
    }
    this.emit({ type: 'rotateFailed', tick: this.tick });
    return false;
  }

  /** `through`: the piece may go through blocks, if the player's drops do (`gapUnder`). */
  private hardDrop(through = true): void {
    const p = this.active;
    if (!p || p.slide !== undefined) return;
    const gap = through ? this.gapUnder(p) : null;
    if (gap === null && this.other && this.otherIsUnder(p)) {
      // The piece below goes down first, then this one lands on it.
      this.exchange();
      this.hardDrop(false);
      if (this.isOver) return;
      if (this.other) {
        // It slides on slippery ground and is not out of the way yet.
        this.exchange();
        return;
      }
    }
    const { fall } = this.grid;
    let rows = 0;
    if (gap !== null) {
      rows = (p.y - gap) / fall;
      p.y = gap;
      this.stats.through++;
    }
    while (!this.lies(p)) {
      p.y -= fall;
      rows++;
    }
    if (rows > 0) this.fall.lastActionRotation = false;
    this.stats.hardDropRows += rows;
    this.addScore(rows * this.rules.scoring.hardDropPerRow);
    this.pieceVersion++;
    this.emit({ type: 'hardDrop', tick: this.tick, rows, piece: p.type, cells: this.activeCells(), ...(gap === null ? {} : { through: true }) });
    // In a gap there is nowhere to slide to.
    if (gap !== null || !this.beginSlide()) this.lockPiece();
  }

  /** The other piece in the air is in the way of this one down. */
  private otherIsUnder(p: ActivePiece): boolean {
    let y = p.y;
    const cells = this.grid.cells(p.type, p.rotation, p.size, p.x);
    while (!this.board.collidesCells(cells, p.x, y - 1)) {
      y--;
      if (this.other && this.meets(cells, p.x, y, this.other.piece)) return true;
    }
    return false;
  }

  /** The two pieces in the air change places: the other one is the player's now. */
  private exchange(): void {
    const mine = this.active;
    if (!this.other || !mine) return;
    const { piece, fall } = this.other;
    this.other = { piece: mine, fall: this.fall };
    this.active = piece;
    this.fall = fall;
  }

  private switchPiece(): void {
    if (!this.other || !this.active) {
      this.emit({ type: 'holdDenied', tick: this.tick });
      return;
    }
    this.exchange();
    this.pieceVersion++;
    this.emit({ type: 'swap', tick: this.tick });
  }

  /** The second piece in the air: it falls and locks by itself, and after each lock another one comes. */
  private updateOther(): void {
    const { mods } = this;
    if (this.isOver || !mods) return;
    if (this.settleIn > 0 && --this.settleIn === 0) {
      this.settleIn = mods.settle();
      if (this.isOver) return;
    }
    if (this.other) {
      const soft = this.softHeld;
      this.softHeld = false;
      this.exchange();
      this.updateFall();
      // If it locked, the player's piece is back in their hands already.
      this.exchange();
      this.softHeld = soft;
      return;
    }
    if (!mods.live.twin || !this.active || this.settleIn > 0 || --this.otherIn > 0) return;
    const first = this.active;
    const type = this.queue.peek(1)[0];
    if (!type) return;
    this.other = { piece: first, fall: this.fall };
    const probe: ActivePiece = { type, rotation: 0, x: 0, y: 0, ...(mods.live.size === 'normal' ? {} : { size: mods.live.size }) };
    this.toSpawn(probe);
    if (this.meets(this.grid.cells(type, 0, probe.size, probe.x), probe.x, probe.y, first)) {
      // The player's piece is still in the way.
      this.other = null;
      return;
    }
    this.active = null;
    this.spawn(null, false, true);
    this.exchange();
  }

  /** Returns true when the hold succeeded (a new piece was spawned). */
  private doHold(): boolean {
    const p = this.active;
    if (!p || !this.rules.holdEnabled || p.slide !== undefined) return false;
    if ((this.holdUsed && !this.rules.infiniteHold) || this.mods?.live.noHold || p.size === 'single') {
      this.emit({ type: 'holdDenied', tick: this.tick });
      return false;
    }
    const current = p.type;
    const previous = this.hold;
    this.hold = current;
    this.stats.holds++;
    this.active = null;
    // Set before spawning: a buffered hard drop inside spawn() locks and must reset it.
    this.holdUsed = true;
    this.emit({ type: 'hold', tick: this.tick, held: current, swappedIn: previous ?? this.queue.peek(1)[0] ?? current });
    // A special block stays with its piece.
    const mark = p.mark;
    this.spawn(previous, true);
    this.heldMark = mark;
    return true;
  }

  private lockPiece(): void {
    const p = this.active;
    if (!p) return;
    // Spins are what a T does between squares.
    const spin: SpinKind = p.size || this.grid.kind !== 'square'
      ? 'none'
      : detectSpin(
          this.board,
          { type: p.type, rotation: p.rotation, x: p.x, y: p.y, lastActionRotation: this.fall.lastActionRotation, lastKickIndex: this.fall.lastKickIndex },
          this.rules.allSpin,
        );
    let cells: CellPos[] = this.board.placeCells(this.grid.cells(p.type, p.rotation, p.size, p.x), p.x, p.y, pieceCellId(p.type));
    this.active = null;
    this.pieceVersion++;
    this.stats.pieces++;
    this.holdUsed = false;
    this.emit({ type: 'lock', tick: this.tick, piece: p.type, cells, spin });
    if (this.mods) cells = this.mods.placed(p, [...cells]);

    if (this.rules.lockOut && cells.every((c) => c.y >= this.board.visibleRows)) {
      if (this.mods?.toppedOut()) {
        if (this.isOver) return;
      } else if (this.rules.topOut === 'clearBoard') {
        this.board.clear();
        this.emit({ type: 'boardReset', tick: this.tick });
      } else {
        this.gameOver('lockOut');
        return;
      }
    }

    const lines = this.takeRows(this.board.fullRows(), spin, 0, p);
    if (this.isOver) return;
    this.autoShifting = false;
    const wait = (lines > 0 ? this.rules.lineClearDelayMs : 0) + this.rules.areMs;
    if (this.other) {
      // Two were in the air: the player goes on with the one that is left.
      this.active = this.other.piece;
      this.fall = this.other.fall;
      this.other = null;
      this.otherIn = this.twinDelay;
      this.settleIn = Math.max(1, wait);
      this.boardChanged(false);
      return;
    }
    this.phase = 'entry';
    this.entryTimer = wait;
    this.otherIn = this.twinDelay;
    if (this.entryTimer <= 0) this.nextPiece();
  }

  /** ms after which a second piece follows the first. */
  private get twinDelay(): number {
    const spec = this.rules.mods?.list.find((m) => m.id === 'doubleTrouble');
    return spec?.id === 'doubleTrouble' ? (spec.delayMs ?? TWIN_DELAY_MS) : TWIN_DELAY_MS;
  }

  /**
   * Takes rows out of the well and settles everything that belongs to it: score, combo, back to
   * back, level, goal. `chain` counts clears that followed without another piece.
   */
  private takeRows(rows: readonly number[], spin: SpinKind, chain: number, piece: ActivePiece | null = null): number {
    const lines = rows.length;
    this.mods?.explode(rows);
    const clearedCells: GoneCell[] = [];
    for (const y of rows) {
      for (let x = 0; x < this.board.width; x++) {
        const mark = this.board.markAt(x, y);
        const cell = this.board.get(x, y);
        // Rows a chain reaction takes along have gaps.
        if (cell !== 0) clearedCells.push(mark ? { x, y, cell, mark } : { x, y, cell });
      }
    }
    this.board.clearRows(rows);
    const perfectClear = lines > 0 && this.board.isEmpty();

    if (chain === 0) {
      const prevCombo = this.combo;
      this.combo = lines > 0 ? this.combo + 1 : -1;
      if (lines === 0 && prevCombo >= 1) this.emit({ type: 'comboBreak', tick: this.tick, combo: prevCombo });
    }

    const result = scoreClear(
      { lines, spin, level: this.level, backToBackActive: chain === 0 && this.backToBackActive, combo: chain === 0 ? this.combo : 0, perfectClear },
      this.rules.scoring,
    );
    // More than four rows at a time happen with big pieces and explosions only.
    const beyond = Math.max(0, lines - 4) * 250 * this.level;
    const points = this.addScore((result.total + beyond) * (chain + 1));

    if (lines > 0) {
      if (chain === 0) {
        if (isDifficult(lines, spin)) {
          if (this.backToBackActive) this.backToBackCount++;
          else {
            this.backToBackActive = true;
            this.backToBackCount = 0;
          }
        } else {
          this.backToBackActive = false;
          this.backToBackCount = 0;
        }
      }
      this.updateClearStats(lines, spin, perfectClear);
      this.emit({
        type: 'lineClear',
        tick: this.tick,
        rows,
        lines,
        spin,
        kind: result.kind,
        backToBack: result.backToBack,
        backToBackCount: this.backToBackCount,
        combo: this.combo,
        perfectClear,
        score: this.mods ? { ...result, total: points } : result,
        clearedCells,
        ...(chain > 0 ? { chain } : {}),
      });
      this.lines += lines;
      this.stats.lines = this.lines;
      this.updateLevel();
    } else if (spin !== 'none') {
      if (spin === 'full') this.stats.tSpins++;
      else this.stats.tSpinMinis++;
      this.emit({ type: 'spinNoLines', tick: this.tick, spin, kind: classifyClear(0, spin), points });
    }
    if (this.mods) {
      this.mods.collapse(rows);
      this.mods.finish({ rows, lines, spin, chain, piece, gone: clearedCells, perfect: perfectClear });
      if (this.isOver) return lines;
      if (this.other || (chain > 0 && this.active)) this.boardChanged(false);
    }

    const goal = this.rules.goal;
    if (goal.kind === 'lines' && this.lines >= goal.lines) this.complete();
    return lines;
  }

  /** Adds points after the factors in force; returns what was added. */
  private addScore(points: number): number {
    const added = this.mods ? Math.round((points * this.mods.live.score) / 100) : points;
    this.score += added;
    return added;
  }

  /** The well changed around the pieces in the air: whoever is inside a block now is pushed up, and stands or falls anew. */
  private boardChanged(fresh: boolean): void {
    const look = (): void => {
      const p = this.active;
      if (!p) return;
      while (this.collides(p, 0, 0)) p.y++;
      if (fresh) this.resetPieceState();
      else {
        this.fall.lowestY = Math.min(this.fall.lowestY, p.y);
        this.updateGrounded();
      }
    };
    look();
    if (this.other) {
      this.exchange();
      look();
      this.exchange();
    }
    this.pieceVersion++;
  }

  /** What the modifiers may do to the engine beyond its public face. */
  private control(): EngineControl {
    const on = (piece: ActivePiece, act: () => boolean): boolean => {
      if (piece === this.active) return act();
      if (piece !== this.other?.piece) return false;
      this.exchange();
      const done = act();
      this.exchange();
      return done;
    };
    return {
      emit: (e) => this.emit(e),
      addScore: (points) => this.addScore(points),
      win: () => {
        if (!this.isOver) this.complete();
      },
      lose: (reason) => {
        if (!this.isOver) this.gameOver(reason);
      },
      takeRows: (rows, spin, chain) => void this.takeRows(rows, spin, chain),
      falling: () => [this.active, this.other?.piece].filter((p): p is ActivePiece => p !== null && p !== undefined),
      boardChanged: (fresh) => this.boardChanged(fresh),
      turnPiece: (piece, quarter) => on(piece, () => this.turn(quarter)),
      reshape: (piece, next) =>
        on(piece, () => {
          const changed: ActivePiece = { ...piece, ...next };
          // A little room upwards is enough; without it the piece stays what it is.
          for (let dy = 0; dy <= 2; dy++) {
            if (this.collides(changed, 0, dy)) continue;
            Object.assign(piece, next, { y: changed.y + dy });
            this.fall.lowestY = Math.min(this.fall.lowestY, piece.y);
            this.fall.lastActionRotation = false;
            this.pieceVersion++;
            this.updateGrounded();
            return true;
          }
          return false;
        }),
      swapSides: () => {
        [this.leftHeld, this.rightHeld] = [this.rightHeld, this.leftHeld];
        if (this.dir !== 0) this.dir = this.dir === 1 ? -1 : 1;
      },
    };
  }

  private updateClearStats(lines: number, spin: SpinKind, perfectClear: boolean): void {
    const s = this.stats;
    if (lines === 1) s.singles++;
    else if (lines === 2) s.doubles++;
    else if (lines === 3) s.triples++;
    else if (lines >= 4) s.quads++;
    if (spin === 'full') s.tSpins++;
    else if (spin === 'mini') s.tSpinMinis++;
    if (perfectClear) s.perfectClears++;
    s.maxCombo = Math.max(s.maxCombo, this.combo);
    if (this.backToBackActive) s.maxBackToBack = Math.max(s.maxBackToBack, this.backToBackCount);
  }

  private updateLevel(): void {
    const linesPerLevel = Math.max(1, this.rules.linesPerLevel);
    let target = Math.max(1, this.rules.startLevel) + Math.floor(this.lines / linesPerLevel);
    if (this.rules.maxLevel > 0) target = Math.min(target, this.rules.maxLevel);
    if (target > this.level) {
      this.level = target;
      this.emit({ type: 'levelUp', tick: this.tick, level: target });
    }
  }

  private gameOver(reason: GameOverReason): void {
    this.phase = 'gameOver';
    this.gameOverReason = reason;
    this.active = null;
    this.emit({ type: 'gameOver', tick: this.tick, reason });
  }

  private complete(): void {
    this.phase = 'complete';
    this.active = null;
    this.pieceVersion++;
    this.emit({ type: 'goal', tick: this.tick });
  }
}

const EMPTY_EVENTS: GameEvent[] = [];
const NO_CELLS: readonly CellPos[] = [];
const TWIN_DELAY_MS = 350;
