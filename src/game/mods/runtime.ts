import type { Board } from '../board/board';
import type { Engine } from '../core/engine';
import type { ActivePiece, BonusId, CellPos, GameAction, GameEvent, GameOverReason, GoneCell } from '../core/types';
import { EMPTY_CELL, GARBAGE_CELL, type Rotation } from '../pieces/pieces';
import { shapeCells, shapeOf } from '../pieces/shapes';
import { Rng } from '../random/rng';
import type { SpinKind } from '../scoring/scoring';
import { Abilities } from './abilities';
import { BOMB_KINDS, MARK, paramsOf, type BombKind, type ModId, type ModsConfig, type ModSpec } from './config';
import { addFlags, emptyStatus, noFlags, type Clear, type LiveFlags, type Modifier, type ModStatus } from './modifier';
import { createModifier } from './registry';
import { TakeTurns } from './modifiers/takeTurns';
import { rubble } from './modifiers/wells';

/** Its own stream of random numbers, so that the pieces come in the same order with and without modifiers. */
const SALT = 0x3a7d51c9;

/** What the runtime may do to the engine beyond its public face. */
export interface EngineControl {
  emit(e: GameEvent): void;
  /** Adds points after the factors in force; returns what was added. */
  addScore(points: number): number;
  win(): void;
  lose(reason: GameOverReason): void;
  /** Takes rows out of the well with all that belongs to a clear. */
  takeRows(rows: readonly number[], spin: SpinKind, chain: number): void;
  /** Every piece in the air. */
  falling(): ActivePiece[];
  /** The well changed around the falling pieces: frees them and looks again where they stand. */
  boardChanged(fresh: boolean): void;
  /** Turns or replaces the falling piece if there is room; false if not. */
  turnPiece(piece: ActivePiece, quarter: 1 | 2 | 3): boolean;
  reshape(piece: ActivePiece, next: Pick<ActivePiece, 'type'> & Partial<ActivePiece>): boolean;
  /** The held sideways keys change places. */
  swapSides(): void;
}

/** A place in the well that glows until its row is cleared (Target Hunt). */
export interface GlowCell extends CellPos {
  hit: boolean;
}

export interface BlockPut extends CellPos {
  readonly cell: number;
  readonly mark?: number;
}

interface Running {
  readonly spec: ModSpec;
  readonly mod: Modifier;
  /** How long it acts in all; -1: until further notice. */
  readonly ms: number;
  left: number;
  readonly surprise: boolean;
  done: boolean;
}

const range = (n: number): number[] => Array.from({ length: n * 2 + 1 }, (_, i) => i - n);
const square = (n: number): (readonly [number, number])[] => range(n).flatMap((dx) => range(n).map((dy) => [dx, dy] as const));

/** Cells each kind of bomb destroys around itself. */
export const BLAST: Readonly<Record<BombKind, readonly (readonly [number, number])[]>> = {
  cross: [...range(4).map((d) => [d, 0] as const), ...range(4).filter((d) => d !== 0).map((d) => [0, d] as const)],
  round: square(2).filter(([dx, dy]) => dx * dx + dy * dy <= 6),
  square: square(1),
  big: square(2),
};

/**
 * Hosts the modifiers of one game: starts and stops them, calls their hooks, and gives them the
 * means to change the well. All of it runs on engine ticks and the game's seed, so a replay of the
 * same inputs ends in the same state. The engine has none of this when a mode has no modifiers.
 */
export class ModRuntime {
  readonly rng: Rng;
  /**
   * How many cells wide and high a block is: two in a well where every piece is a giant. Everything
   * in it moves, slips and breaks by whole blocks then, and no gap is left that nothing fits into.
   */
  readonly unit: 1 | 2;
  /** Everything the acting modifiers switched on, put together. */
  live: LiveFlags = noFlags();
  /** The well stands on its head / is seen in a mirror. */
  turned = false;
  mirrored = false;
  /** The queue is dealt from its far end. */
  queueReversed = false;
  glow: readonly GlowCell[] = [];
  /** Rows that wait to push up from below. */
  pendingRows = 0;
  clock: { left: number; max: number } | null = null;
  lives: { left: number; readonly of: number } | null = null;
  readonly abilities: Abilities | null;

  private readonly running: Running[] = [];
  private readonly turns: TakeTurns | null;
  private readonly controls: 'screen' | 'board';
  private swappedKeys = false;
  private spinFrom = 0;
  private chain = 0;
  private rowsPending = false;
  private settled = true;
  /** Bombs that go off without their row being cleared. */
  private lit: CellPos[] = [];
  private blasted: GoneCell[] = [];

  constructor(
    readonly engine: Engine,
    readonly control: EngineControl,
    private readonly config: ModsConfig,
  ) {
    this.rng = new Rng((engine.seed ^ SALT) >>> 0);
    this.unit = !config.atOnce && engine.rules.boardWidth % 2 === 0 && config.list.some((s) => s.id === 'size' && paramsOf('size', s).size === 'giant') ? 2 : 1;
    this.controls = config.controls ?? 'screen';
    this.abilities = config.abilities && config.abilities.length > 0 ? new Abilities(this, config.abilities) : null;
    this.turns = config.atOnce && config.atOnce > 0 ? new TakeTurns(this, config.list, config.atOnce) : null;
  }

  get board(): Board {
    return this.engine.board;
  }

  get tickNow(): number {
    return this.engine.tick;
  }

  // ------------------------------------------------------------------ what acts

  /** Before the first piece. */
  start(): void {
    for (const spec of this.turns ? this.turns.steady : this.config.list) this.run(spec);
    this.turns?.begin();
    this.refresh();
  }

  /** Lets a modifier act, for `ms` or until further notice. A surprise is announced to the player. */
  run(spec: ModSpec, ms = -1, surprise = false): Modifier {
    const mod = createModifier(spec, this);
    this.running.push({ spec, mod, ms, left: ms, surprise, done: false });
    if (surprise) this.control.emit({ type: 'modStart', tick: this.tickNow, id: spec.id, spec, ms, surprise });
    mod.begin?.();
    this.refresh();
    return mod;
  }

  stop(mod: Modifier): void {
    const entry = this.running.find((r) => r.mod === mod && !r.done);
    if (entry) this.end(entry);
  }

  /** Whether a modifier of this kind acts right now. */
  has(id: ModId): boolean {
    return this.running.some((r) => !r.done && r.mod.id === id);
  }

  isRunning(mod: Modifier): boolean {
    return this.running.some((r) => r.mod === mod && !r.done);
  }

  private end(entry: Running): void {
    entry.done = true;
    entry.mod.end?.();
    this.refresh();
    if (entry.surprise) this.control.emit({ type: 'modEnd', tick: this.tickNow, id: entry.mod.id });
  }

  private sweep(): void {
    for (let i = this.running.length - 1; i >= 0; i--) if (this.running[i]?.done) this.running.splice(i, 1);
  }

  /** Puts the switches of everything that acts together again. */
  refresh(): void {
    const live = noFlags();
    for (const r of this.running) if (!r.done && r.mod.flags) addFlags(live, r.mod.flags);
    if (this.abilities) for (const f of this.abilities.flags()) addFlags(live, f);
    if (live.turnMs > 0 && this.live.turnMs === 0) this.spinFrom = this.tickNow;
    this.live = live;
    this.followKeys();
  }

  tick(): void {
    this.abilities?.tick();
    if (!this.live.frozen) {
      for (const r of this.running) {
        if (r.done) continue;
        r.mod.tick?.();
        if (this.engine.isOver) return;
        if (r.left > 0 && --r.left === 0) this.end(r);
      }
      this.turns?.tick();
      this.sweep();
    }
    if (this.live.turnMs > 0) this.followKeys();
  }

  warn(id: ModId, ms: number): void {
    this.control.emit({ type: 'modWarn', tick: this.tickNow, id, ms });
  }

  /** Something that clears is still under way: blocks must not be moved about now. */
  get busy(): boolean {
    return this.rowsPending || (!this.settled && this.engine.active === null);
  }

  // ------------------------------------------------------------------ which way is up

  /** How far a turning well has gone round, in turns (0 to 1). */
  get angle(): number {
    const { turnMs } = this.live;
    return turnMs > 0 ? ((this.tickNow - this.spinFrom) % turnMs) / turnMs : 0;
  }

  /** The well's left is on the right of the screen. */
  get swapped(): boolean {
    const over = this.angle > 0.25 && this.angle < 0.75;
    return (this.turned !== this.mirrored) !== over;
  }

  /** The action the engine takes for a key: left stays left on the screen unless the mode says otherwise. */
  mapAction(action: GameAction): GameAction {
    const sides = this.controls === 'screen' && this.swapped;
    switch (action) {
      case 'moveLeft':
        return sides ? 'moveRight' : action;
      case 'moveRight':
        return sides ? 'moveLeft' : action;
      // In a mirror a piece turns the other way round: the key keeps the way that is seen.
      case 'rotateCW':
        return this.mirrored ? 'rotateCCW' : action;
      case 'rotateCCW':
        return this.mirrored ? 'rotateCW' : action;
      default:
        return action;
    }
  }

  /** A sideways key that is held while the well turns goes on in the same direction on the screen. */
  private followKeys(): void {
    const swapped = this.controls === 'screen' && this.swapped;
    if (swapped === this.swappedKeys) return;
    this.swappedKeys = swapped;
    this.control.swapSides();
  }

  /** Turns the well over, with everything in it. */
  turnOver(): void {
    this.turned = !this.turned;
    this.oriented('turn', 0);
  }

  flipMirror(): void {
    this.mirrored = !this.mirrored;
    this.oriented('mirror', 0);
  }

  /**
   * Gravity turns round. On the screen every block is where it was and then falls to the other side
   * as one; for the engine, where down is always down, the stack stands on its head on the floor.
   */
  flipGravity(): void {
    const { board } = this;
    const height = board.stackHeight();
    const size = height * board.width;
    const cells = board.cells.slice(0, size);
    const marks = board.marks.slice(0, size);
    for (let i = 0; i < size; i++) {
      board.cells[size - 1 - i] = cells[i] as number;
      board.marks[size - 1 - i] = marks[i] as number;
    }
    board.version++;
    for (const p of this.control.falling()) {
      const box = shapeOf(p.type, p.size).boxSize;
      p.x = board.width - box - p.x;
      p.y = board.visibleRows - box - p.y;
      p.rotation = ((p.rotation + 2) % 4) as Rotation;
      if (p.momentum) p.momentum = p.momentum === 1 ? -1 : 1;
    }
    this.turned = !this.turned;
    this.oriented('flip', Math.max(0, board.visibleRows - height));
    this.control.boardChanged(true);
  }

  private oriented(kind: 'turn' | 'mirror' | 'flip', rows: number): void {
    this.control.emit({ type: 'orientation', tick: this.tickNow, kind, turned: this.turned, mirrored: this.mirrored, rows });
    this.followKeys();
  }

  // ------------------------------------------------------------------ the life of a piece

  /** A piece is about to appear. One that was held has had its turn: it only takes the size of the moment. */
  dress(piece: ActivePiece, held: boolean): void {
    if (this.live.size !== 'normal') piece.size = this.live.size;
    if (!held) for (const r of this.running) if (!r.done) r.mod.dress?.(piece);
  }

  /** Where the special block of a piece is now, in the well. */
  markedCell(piece: ActivePiece): CellPos | null {
    if (!piece.mark) return null;
    const at = shapeOf(piece.type, piece.size).order[piece.rotation]?.[piece.mark.cell] ?? 0;
    const c = shapeCells(piece.type, piece.rotation, piece.size)[at];
    return c ? { x: piece.x + c.x, y: piece.y + c.y } : null;
  }

  /** A piece was written into the well. Modifiers may move its cells; the ones returned count. */
  placed(piece: ActivePiece, cells: CellPos[]): CellPos[] {
    this.settled = false;
    this.chain = 0;
    const marked = this.markedCell(piece);
    if (marked && piece.mark) this.board.setMark(marked.x, marked.y, piece.mark.id);
    for (const r of this.running) if (!r.done) r.mod.placed?.(piece, cells);
    // A thrown bomb goes off where it lands; two others when they touch.
    for (const c of cells) {
      const mark = this.board.markAt(c.x, c.y);
      if (!BOMB_KINDS[mark]) continue;
      if (mark === MARK.bombBig) this.lit.push(c);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        for (const other of this.blockAt(c.x + dx * this.unit, c.y + dy * this.unit)) {
          if (BOMB_KINDS[this.board.markAt(other.x, other.y)]) this.lit.push(c, other);
        }
      }
    }
    return cells;
  }

  /** Bombs in rows that go, and those that were set off, explode. What they destroy leaves the well. */
  explode(rows: readonly number[]): void {
    const { board } = this;
    const inRows = new Set(rows);
    const seen = new Set<number>();
    const bombs: { x: number; y: number; kind: BombKind; order: number }[] = [];
    const light = (x: number, y: number, order: number): void => {
      const kind = BOMB_KINDS[board.markAt(x, y)];
      const i = board.index(x, y);
      if (!kind || seen.has(i)) return;
      seen.add(i);
      bombs.push({ x, y, kind, order });
    };
    for (const y of rows) for (let x = 0; x < board.width; x++) light(x, y, 0);
    for (const c of this.lit) light(c.x, c.y, 0);
    this.lit = [];
    this.blasted = [];
    // The list grows while it is worked through: a bomb within reach of another goes off as well.
    for (const bomb of bombs) {
      const cells: GoneCell[] = [];
      for (const { x, y } of this.reach(bomb)) {
        if (board.get(x, y) === EMPTY_CELL) continue;
        light(x, y, bomb.order + 1);
        if (inRows.has(y)) continue;
        cells.push({ x, y, cell: board.get(x, y), mark: board.markAt(x, y) });
        board.set(x, y, EMPTY_CELL);
      }
      this.blasted.push(...cells);
      this.control.emit({ type: 'explosion', tick: this.tickNow, kind: bomb.kind, x: bomb.x, y: bomb.y, order: bomb.order, cells });
    }
    const n = this.blasted.length;
    if (n > 0) this.reward('explosion', n * 30 * this.engine.level * (1 + (bombs.length - 1) / 2), n);
  }

  /** The cells a bomb destroys. Among giants it takes whole blocks, and a thrown one is no bigger than the others. */
  private reach(bomb: CellPos & { readonly kind: BombKind }): CellPos[] {
    const blast = BLAST[bomb.kind === 'big' && this.unit > 1 ? 'square' : bomb.kind];
    return blast.flatMap(([dx, dy]) => this.blockAt(bomb.x + dx * this.unit, bomb.y + dy * this.unit));
  }

  /** The rows are out and the stack came down: what hangs over a crater falls, soft and sticky stacks settle. */
  collapse(rows: readonly number[]): void {
    const holes = this.blasted.map((c) => ({ x: c.x, y: c.y - rows.filter((r) => r < c.y).length }));
    if (holes.length > 0) this.sink(holes);
    if (rows.length === 0 && holes.length === 0) return;
    if (this.live.runny) this.settleColumns();
    else if (this.live.clumps) this.settleClumps();
  }

  /** Tells the modifiers what a piece cleared, or that it cleared nothing. */
  finish(clear: Clear): void {
    const gone = [...clear.gone, ...this.blasted];
    const nothing = clear.lines === 0 && gone.length === 0;
    this.blasted = [];
    if (clear.lines > 0) {
      this.abilities?.charge(clear);
      // Rows on their way up are held back, one for each that was cleared.
      this.pendingRows = Math.max(0, this.pendingRows - clear.lines);
    }
    for (const r of this.running) {
      if (r.done) continue;
      if (nothing) r.mod.missed?.();
      else r.mod.cleared?.({ ...clear, gone });
      if (this.engine.isOver) return;
    }
  }

  /**
   * Goes on after a clear, step by step: rows that became full by falling, rows a chain reaction
   * takes along, and at last whatever modifiers do between two pieces. Returns the ms until the
   * next step, 0 when the next piece may come.
   */
  settle(): number {
    if (this.rowsPending) {
      this.rowsPending = false;
      const rows = this.board.fullRows();
      if (rows.length > 0) return this.goOn(rows);
    }
    const more = new Set<number>();
    for (const r of this.running) if (!r.done) for (const y of r.mod.more?.() ?? []) more.add(y);
    if (more.size > 0) return this.goOn([...more].sort((a, b) => a - b));
    if (this.settled) return 0;
    this.settled = true;
    let wait = 0;
    for (const r of this.running) {
      if (r.done) continue;
      wait = Math.max(wait, r.mod.settled?.() ?? 0);
      if (this.engine.isOver) return 0;
    }
    this.sweep();
    return this.rowsPending ? Math.max(1, wait) : wait;
  }

  private goOn(rows: readonly number[]): number {
    this.chain++;
    this.control.takeRows(rows, 'none', this.chain);
    return Math.max(120, this.engine.rules.lineClearDelayMs) + 160;
  }

  /** Which clear in a chain this is (0: the piece's own). */
  get chainNow(): number {
    return this.chain;
  }

  /** No room for the next piece: true when a modifier made some. */
  toppedOut(): boolean {
    return this.running.some((r) => !r.done && r.mod.toppedOut?.() === true);
  }

  // ------------------------------------------------------------------ changing the well

  /** Points beyond the ordinary score, told to the player. */
  reward(id: BonusId, points: number, value = 0): void {
    const added = this.control.addScore(Math.floor(points));
    this.control.emit({ type: 'bonus', tick: this.tickNow, id, points: added, value });
  }

  addTime(ms: number): void {
    if (!this.clock) return;
    const before = this.clock.left;
    this.clock.left = Math.min(this.clock.max, before + Math.round(ms));
    if (this.clock.left !== before) this.control.emit({ type: 'clock', tick: this.tickNow, addedMs: this.clock.left - before });
  }

  /** One chance less; the game ends with the last one. */
  loseLife(): void {
    if (!this.lives) return;
    this.lives.left--;
    this.control.emit({ type: 'life', tick: this.tickNow, left: this.lives.left });
    if (this.lives.left <= 0) this.control.lose('misses');
  }

  setGlow(cells: readonly GlowCell[]): void {
    this.glow = cells;
  }

  /** Occupied cells from the bottom up: those of the visible well, or of so many rows. */
  filled(rows = this.board.visibleRows): BlockPut[] {
    const { board } = this;
    const out: BlockPut[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < board.width; x++) {
        const cell = board.get(x, y);
        if (cell !== EMPTY_CELL) out.push({ x, y, cell, mark: board.markAt(x, y) });
      }
    }
    return out;
  }

  /** The cells of the block at a place: that cell, or all four of a giant block. Nothing outside the well. */
  blockAt(x: number, y: number): CellPos[] {
    const { unit, board } = this;
    if (unit === 1) return board.inBounds(x, y) ? [{ x, y }] : [];
    const left = x - (((x % unit) + unit) % unit);
    const bottom = y - (((y % unit) + unit) % unit);
    const cells: CellPos[] = [];
    for (let dy = 0; dy < unit; dy++) for (let dx = 0; dx < unit; dx++) if (board.inBounds(left + dx, bottom + dy)) cells.push({ x: left + dx, y: bottom + dy });
    return cells;
  }

  /** Columns of blocks in the well. */
  get columns(): number {
    return this.board.width / this.unit;
  }

  countMark(mark: number): number {
    let n = 0;
    for (const m of this.board.marks) if (m === mark) n++;
    return n;
  }

  /** Rows of blocks to begin a game with, three gaps in ten. */
  rubble(rows: number): void {
    const { unit, columns } = this;
    const blocks = rubble(this.rng, columns, Math.max(2, rows / unit), Math.max(1, Math.round(columns * 0.3)));
    this.put(unit === 1 ? blocks : blocks.flatMap((b) => this.blockAt(b.x * unit, b.y * unit).map((c) => ({ ...c, cell: b.cell }))), 'place');
  }

  /** Pushes rows up from below, each with a gap one block wide; the gaps are given in columns of blocks. */
  raise(gaps: readonly number[]): void {
    const { board, unit } = this;
    const n = gaps.length * unit;
    if (n === 0) return;
    const w = board.width;
    board.cells.copyWithin(n * w, 0, (board.height - n) * w);
    board.marks.copyWithin(n * w, 0, (board.height - n) * w);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < w; x++) board.set(x, y, Math.floor(x / unit) === gaps[Math.floor(y / unit)] ? EMPTY_CELL : GARBAGE_CELL);
    }
    this.control.emit({ type: 'garbage', tick: this.tickNow, rows: n, blocked: false });
    this.control.boardChanged(false);
  }

  /** Sets blocks into the well. */
  put(cells: readonly BlockPut[], from: 'above' | 'place'): void {
    for (const c of cells) this.board.set(c.x, c.y, c.cell, c.mark ?? 0);
    this.control.emit({ type: 'cellsAdded', tick: this.tickNow, from, cells: cells.map(({ x, y }) => ({ x, y })) });
    this.control.boardChanged(false);
  }

  /** Takes blocks out of the well; what stands on them falls into the gaps if `sink` says so. */
  remove(cells: readonly CellPos[], cause: 'crumble' | 'ability' | 'retry', sink = true): readonly GoneCell[] {
    const { board } = this;
    const gone = cells.filter((c) => board.get(c.x, c.y) !== EMPTY_CELL).map((c) => ({ x: c.x, y: c.y, cell: board.get(c.x, c.y), mark: board.markAt(c.x, c.y) }));
    if (gone.length === 0) return gone;
    for (const c of gone) board.set(c.x, c.y, EMPTY_CELL);
    this.control.emit({ type: 'cellsRemoved', tick: this.tickNow, cause, cells: gone });
    if (sink) this.sink(gone);
    this.control.boardChanged(false);
    return gone;
  }

  /** Moves one row sideways by `dx`; what leaves on one side comes back on the other. */
  shiftRow(y: number, dx: number): void {
    const { board } = this;
    const w = board.width;
    const from = y * w;
    const cells = board.cells.slice(from, from + w);
    const marks = board.marks.slice(from, from + w);
    for (let x = 0; x < w; x++) {
      const to = from + ((((x + dx) % w) + w) % w);
      board.cells[to] = cells[x] as number;
      board.marks[to] = marks[x] as number;
    }
    board.version++;
  }

  /** Blocks standing above the emptied cells fall by as many as went below them; gaps that were there before stay. */
  private sink(holes: readonly CellPos[]): void {
    const { board } = this;
    const columns = new Map<number, Set<number>>();
    for (const h of holes) {
      let column = columns.get(h.x);
      if (!column) columns.set(h.x, (column = new Set()));
      column.add(h.y);
    }
    const moves: { x: number; from: number; to: number }[] = [];
    for (const [x, ys] of columns) {
      let to = Math.min(...ys);
      for (let y = to; y < board.height; y++) {
        if (ys.has(y)) continue;
        if (this.move(x, y, to)) moves.push({ x, from: y, to });
        to++;
      }
    }
    this.moved(moves, 'fall');
  }

  /** Every column closes its gaps. */
  private settleColumns(): void {
    const { board } = this;
    const moves: { x: number; from: number; to: number }[] = [];
    for (let x = 0; x < board.width; x++) {
      let to = 0;
      for (let y = 0; y < board.height; y++) {
        if (board.get(x, y) === EMPTY_CELL) continue;
        if (this.move(x, y, to)) moves.push({ x, from: y, to });
        to++;
      }
    }
    this.moved(moves, 'fall');
  }

  /** Blocks that hang together fall together until something holds them. */
  private settleClumps(): void {
    const { board } = this;
    const { width: w, height: h } = board;
    const label = new Int16Array(w * h).fill(-1);
    const clumps: { x: number; y: number }[][] = [];
    for (let i = 0; i < label.length; i++) {
      if (board.cells[i] === EMPTY_CELL || label[i] !== -1) continue;
      const clump: { x: number; y: number }[] = [];
      const stack = [i];
      label[i] = clumps.length;
      while (stack.length > 0) {
        const at = stack.pop() as number;
        const x = at % w;
        const y = (at - x) / w;
        clump.push({ x, y });
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
          if (!board.inBounds(nx, ny)) continue;
          const n = board.index(nx, ny);
          if (board.cells[n] === EMPTY_CELL || label[n] !== -1) continue;
          label[n] = clumps.length;
          stack.push(n);
        }
      }
      clumps.push(clump);
    }
    const fell = new Array<number>(clumps.length).fill(0);
    for (let again = true; again; ) {
      again = false;
      clumps.forEach((clump, id) => {
        const free = clump.every(({ x, y }) => {
          const below = y - fell[id]! - 1;
          if (below < 0) return false;
          const other = label[board.index(x, below)] as number;
          return other === -1 || other === id;
        });
        if (!free) return;
        // One row at a time, all of the clump at once.
        for (const c of clump) label[board.index(c.x, c.y - fell[id]!)] = -1;
        fell[id]!++;
        for (const c of clump) label[board.index(c.x, c.y - fell[id]!)] = id;
        again = true;
      });
    }
    const moves: { x: number; from: number; to: number }[] = [];
    clumps.forEach((clump, id) => {
      if (fell[id]! > 0) for (const c of clump) moves.push({ x: c.x, from: c.y, to: c.y - fell[id]! });
    });
    moves.sort((a, b) => a.from - b.from);
    const old = moves.map((m) => ({ cell: board.get(m.x, m.from), mark: board.markAt(m.x, m.from) }));
    for (const m of moves) board.set(m.x, m.from, EMPTY_CELL);
    moves.forEach((m, i) => board.set(m.x, m.to, old[i]!.cell, old[i]!.mark));
    this.moved(moves, 'fall');
  }

  /** Lets single cells sag, lowest first, by at most so many blocks each. Changes the list in place. */
  sag(cells: CellPos[], blocks: number): void {
    const rows = blocks * this.unit;
    const moves: { x: number; from: number; to: number }[] = [];
    cells.sort((a, b) => a.y - b.y || a.x - b.x);
    cells.forEach((c, i) => {
      let to = c.y;
      while (to > 0 && c.y - to < rows && this.board.get(c.x, to - 1) === EMPTY_CELL) to--;
      if (!this.move(c.x, c.y, to)) return;
      moves.push({ x: c.x, from: c.y, to });
      cells[i] = { x: c.x, y: to };
    });
    if (moves.length > 0) this.control.emit({ type: 'cellsMoved', tick: this.tickNow, cause: 'sag', moves });
  }

  /** Moves one block down its column with its mark; false when there was nothing to move. */
  private move(x: number, from: number, to: number): boolean {
    if (from === to) return false;
    const cell = this.board.get(x, from);
    if (cell === EMPTY_CELL) return false;
    const mark = this.board.markAt(x, from);
    this.board.set(x, from, EMPTY_CELL);
    this.board.set(x, to, cell, mark);
    return true;
  }

  private moved(moves: readonly { x: number; from: number; to: number }[], cause: 'sag' | 'fall'): void {
    if (moves.length === 0) return;
    this.rowsPending = true;
    this.control.emit({ type: 'cellsMoved', tick: this.tickNow, cause, moves });
  }

  // ------------------------------------------------------------------ for the outside

  status(): ModStatus {
    const s = emptyStatus();
    s.turned = this.turned;
    s.pendingRows = this.pendingRows;
    if (this.clock) s.clock = { left: this.clock.left, warn: this.clock.left <= 10_000 };
    if (this.lives) s.lives = { left: this.lives.left, of: this.lives.of };
    if (this.abilities) s.energy = this.abilities.status();
    for (const r of this.running) {
      if (r.done) continue;
      if (r.surprise) s.acting.push({ spec: r.spec, left: Math.max(0, r.left), ms: r.ms });
      r.mod.status?.(s);
    }
    return s;
  }

  /** How high the stack is that can end the game (`Engine.dangerHeight`); null: all of it counts. */
  dangerHeight(): number | null {
    for (const r of this.running) {
      const height = r.done ? undefined : r.mod.height?.();
      if (height !== undefined) return height;
    }
    return null;
  }

  /** The state that modifiers add to a game, as numbers. */
  *state(): Iterable<number> {
    yield (this.turned ? 1 : 0) | (this.mirrored ? 2 : 0) | (this.queueReversed ? 4 : 0);
    yield this.pendingRows;
    yield this.clock?.left ?? 0;
    yield this.lives?.left ?? 0;
    yield* this.rng.getState();
    for (let i = 0; i < this.board.marks.length; i++) if (this.board.marks[i] !== 0) yield i * 16 + (this.board.marks[i] as number);
    for (const c of this.glow) yield c.y * 100 + c.x + (c.hit ? 10_000 : 0);
    if (this.abilities) yield* this.abilities.state();
    for (const r of this.running) {
      yield r.left;
      yield* r.mod.state?.() ?? [];
    }
  }
}
