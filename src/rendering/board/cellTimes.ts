import type { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { freeFallSeconds } from '../../config/timing';
import { MAX_COLS, MAX_ROWS } from './well';

const LONG_AGO = -1000;

export interface CellTimesOptions {
  /** Seconds after a clear at which the rows above it start to fall. */
  readonly settle: number;
  /** Seconds the fall of rows after a clear takes. */
  readonly fall: number;
  /** Seconds the bombs of this frame need until the last of them has gone off. */
  readonly blast: number;
}

/**
 * When each block landed, and where it is coming from: the engine moves blocks at once, and the
 * picture follows. Every event that moves blocks moves these notes along with them, so a block
 * takes its light, its fading and its way with it wherever a mode throws it.
 */
export class CellTimes {
  readonly locked = new Float32Array(MAX_COLS * MAX_ROWS).fill(LONG_AGO);
  /** Rows the block is still above its place (below it when negative), columns it came from the side. */
  readonly rows = new Float32Array(MAX_COLS * MAX_ROWS);
  readonly shift = new Float32Array(MAX_COLS * MAX_ROWS);
  /** When it sets off, and whether it falls freely or comes down with the rows above a clear. */
  readonly start = new Float32Array(MAX_COLS * MAX_ROWS).fill(LONG_AGO);
  readonly free = new Uint8Array(MAX_COLS * MAX_ROWS);
  /** It turns round on the way: a triangle under a row that went. */
  readonly turns = new Uint8Array(MAX_COLS * MAX_ROWS);
  cols = 10;

  reset(cols: number): void {
    this.cols = cols;
    this.locked.fill(LONG_AGO);
    this.rows.fill(0);
    this.shift.fill(0);
    this.start.fill(LONG_AGO);
    this.free.fill(0);
    this.turns.fill(0);
  }

  index(x: number, y: number): number {
    return y * this.cols + x;
  }

  private still(i: number): void {
    this.rows[i] = 0;
    this.shift[i] = 0;
    this.start[i] = LONG_AGO;
    this.free[i] = 0;
    this.turns[i] = 0;
  }

  private copy(from: number, to: number): void {
    for (const a of [this.locked, this.rows, this.shift, this.start, this.free, this.turns]) a[to] = a[from] as number;
  }

  /** A block falls freely from `more` rows above where it is now, at `at` or when it is done with what it does. */
  private drop(i: number, more: number, at: number, now: number, fall: number): void {
    const rows = this.rows[i] as number;
    const start = this.start[i] as number;
    const busy = rows !== 0 && start + (this.free[i] ? freeFallSeconds(rows) : fall) > now;
    this.rows[i] = more + (busy ? rows : 0);
    this.shift[i] = 0;
    this.start[i] = busy ? Math.max(start, at) : at;
    this.free[i] = 1;
  }

  /** Whether anything about blocks in the well was moved by the event. */
  handle(engine: Engine, e: GameEvent, now: number, o: CellTimesOptions): void {
    const { cols } = this;
    const inside = (y: number): boolean => y < MAX_ROWS;
    switch (e.type) {
      case 'lock':
        for (const c of e.cells) {
          if (!inside(c.y)) continue;
          const i = this.index(c.x, c.y);
          this.still(i);
          this.locked[i] = now;
        }
        break;
      case 'lineClear': {
        const gone = new Set(e.rows);
        let below = 0;
        for (let y = 0; y < MAX_ROWS; y++) {
          if (gone.has(y)) {
            below++;
            continue;
          }
          // Triangles come down by halves of a cell. Every row that goes above one of theirs turns it round, and every other one back.
          const turns = engine.board.folds && (gone.size - below) % 2 === 1;
          for (let x = 0; x < cols; x++) {
            const to = this.index(x, y - below);
            this.locked[to] = this.locked[this.index(x, y)] as number;
            this.still(to);
            if (below === 0 && !turns) continue;
            this.rows[to] = below;
            this.turns[to] = turns ? 1 : 0;
            this.start[to] = now + o.settle;
          }
        }
        // Nothing stands in the rows that came free at the top.
        this.locked.fill(LONG_AGO, this.index(0, MAX_ROWS - below), this.index(0, MAX_ROWS));
        break;
      }
      case 'explosion':
      case 'cellsRemoved':
        for (const c of e.cells) if (inside(c.y)) this.locked[this.index(c.x, c.y)] = LONG_AGO;
        break;
      case 'cellsMoved':
        // Lowest first: no block is written over before it was moved.
        for (const m of e.moves) {
          if (!inside(m.from)) continue;
          const from = this.index(m.x, m.from);
          const to = this.index(m.x, m.to);
          this.copy(from, to);
          this.drop(to, m.from - m.to, now + (e.cause === 'sag' ? 0.04 : o.blast), now, o.fall);
          this.locked[from] = LONG_AGO;
          this.still(from);
        }
        break;
      case 'cellsAdded':
        for (const c of e.cells) {
          if (!inside(c.y)) continue;
          const i = this.index(c.x, c.y);
          this.still(i);
          this.locked[i] = now;
          if (e.from === 'above') this.drop(i, Math.max(4, engine.board.visibleRows - c.y + 1), now + c.x * 0.012, now, o.fall);
        }
        break;
      case 'garbage': {
        if (e.blocked) break;
        const n = e.rows * cols;
        for (const a of [this.locked, this.rows, this.shift, this.start, this.free, this.turns]) a.copyWithin(n, 0, cols * MAX_ROWS - n);
        for (let i = 0; i < cols * MAX_ROWS; i++) {
          this.still(i);
          // They come from below, so for a moment everything is still that much lower.
          this.rows[i] = -e.rows;
          this.start[i] = now;
          if (i < n) this.locked[i] = now;
        }
        break;
      }
      case 'rowShift':
        for (const { y, dx } of e.shifts) {
          if (!inside(y)) continue;
          const locked = this.locked.slice(this.index(0, y), this.index(0, y + 1));
          for (let x = 0; x < cols; x++) {
            const i = this.index((((x + dx) % cols) + cols) % cols, y);
            this.locked[i] = locked[x] as number;
            this.still(i);
            this.shift[i] = dx;
            this.start[i] = now;
          }
        }
        break;
      case 'orientation': {
        if (e.kind !== 'flip') break;
        // The whole stack, standing on its head, falls to the other side as one.
        const size = Math.min(MAX_ROWS, e.rows > 0 ? engine.board.visibleRows - e.rows : engine.board.stackHeight()) * cols;
        const locked = this.locked.slice(0, size).reverse();
        this.locked.set(locked);
        for (let i = 0; i < size; i++) {
          this.still(i);
          this.rows[i] = e.rows;
          this.start[i] = now;
          this.free[i] = 1;
        }
        break;
      }
      case 'boardReset':
        this.reset(cols);
        break;
      default:
        break;
    }
  }
}
