import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import { DEFAULT_HANDLING, type GameEvent } from '../core/types';
import { PIECE_TYPES, type PieceType } from '../pieces/pieces';
import { makeRules, type RuleConfig } from '../rules/rules';
import { deserializeReplay, isReplayable, serializeReplay, simulateReplay } from '../simulation/replay';
import { GameRunner } from '../simulation/runner';
import { choosePlacement } from '../ai/bot';
import { mash, playWithBot, tap } from '../testing/play';
import { boxOf, fitsGround, middleOf, pointsRight, type LatticeKind } from './lattice';
import { SHORT_BAG } from './latticePieces';

const HEXAGONS: Partial<RuleConfig> = { grid: 'hexagon', boardWidth: 11 };
const TRIANGLES: Partial<RuleConfig> = { grid: 'triangle', pieceSet: 'long', boardWidth: 8, visibleRows: 28, spawnRow: 28 };
/** The easier way to play with triangles, as the mode has it. */
const SHORT: Partial<RuleConfig> = { ...TRIANGLES, pieceSet: 'short', randomizer: { kind: 'bag', pieces: SHORT_BAG } };
const WELLS: readonly (readonly [LatticeKind, Partial<RuleConfig>])[] = [['hexagon', HEXAGONS], ['triangle', TRIANGLES], ['triangle', SHORT]];

/** `fold`: which way a well of triangles lies. */
function begin(rules: Partial<RuleConfig>, seed = 7, fold: 0 | 1 = 0): Engine {
  const engine = new Engine({ rules: makeRules({ gravity: { kind: 'fixed', gravity: 0 }, rotation180: true, ...rules }), seed });
  engine.board.fold = fold;
  engine.start();
  engine.drainEvents();
  return engine;
}

/** Middles of the falling piece's cells, as seen on the screen. */
function seen(engine: Engine): string {
  return engine.activeCells().map((c) => middleOf(engine.grid.kind, c.x, c.y, engine.board.fold)).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).sort().join(' ');
}

function middleX(engine: Engine): number {
  const cells = engine.activeCells();
  return cells.reduce((sum, c) => sum + middleOf(engine.grid.kind, c.x, c.y, engine.board.fold).x, 0) / cells.length;
}

const fits = (engine: Engine): boolean => fitsGround(engine.restingCells(), (x, y) => engine.board.get(x, y) !== 0);

describe('a game between hexagons or triangles', () => {
  it('moves pieces a column at a time, and back to where they were', () => {
    for (const [kind, rules] of WELLS) for (const fold of [0, 1] as const) {
      const engine = begin(rules, 7, fold);
      const before = seen(engine);
      const at = middleX(engine);
      tap(engine, 'moveRight');
      expect(middleX(engine) - at, kind).toBeCloseTo(Math.sqrt(3) / 2, 6);
      tap(engine, 'moveLeft');
      expect(seen(engine), kind).toBe(before);
    }
  });

  it('turns pieces by a sixth, half of them with the key for it, and never leaves the well', () => {
    for (const [kind, rules] of WELLS) {
      for (let seed = 1; seed < 9; seed++) {
        const engine = begin(rules, seed);
        const before = seen(engine);
        for (let i = 0; i < 6; i++) tap(engine, 'rotateCW');
        expect(seen(engine), kind).toBe(before);
        for (let i = 0; i < 3; i++) tap(engine, 'rotateCW');
        const half = seen(engine);
        for (let i = 0; i < 3; i++) tap(engine, 'rotateCCW');
        expect(seen(engine), kind).toBe(before);
        tap(engine, 'rotate180');
        expect(engine.active?.rotation).toBe(3);
        // Triangles stay as near as they can to where they are with that key (see below); hexagons stand where three turns take them.
        if (kind === 'hexagon') expect(seen(engine), kind).toBe(half);
        // Against a wall it finds its place beside it.
        for (let i = 0; i < 12; i++) tap(engine, 'moveLeft');
        for (let i = 0; i < 6; i++) {
          tap(engine, 'rotateCW');
          for (const c of engine.activeCells()) expect(c.x >= 0 && c.x < engine.board.width && c.y >= 0, kind).toBe(true);
        }
        expect(engine.active?.rotation, kind).toBe(3);
      }
    }
  });

  it('drops straight down until something is in the way, in every column', () => {
    for (const [kind, rules] of WELLS) for (const fold of [0, 1] as const) {
      const engine = begin(rules, 7, fold);
      const columns = new Set<string>();
      for (let i = 0; i < 12; i++) tap(engine, 'moveLeft');
      for (let i = 0; i < 12; i++) {
        const xs = engine.activeCells().map((c) => c.x).sort().join();
        columns.add(xs);
        const rest = engine.restingCells();
        expect(rest.map((c) => c.x).sort().join(), kind).toBe(xs);
        // Triangles fall by two rows: where the lowest one points the wrong way for the ground, it stops a row above it.
        expect(Math.min(...rest.map((c) => c.y)), kind).toBeLessThanOrEqual(engine.grid.fall - 1);
        tap(engine, 'moveRight');
      }
      expect(columns.size, kind).toBeGreaterThan(4);
      const rest = engine.restingCells();
      tap(engine, 'hardDrop');
      const locked = engine.drainEvents().find((e) => e.type === 'lock');
      expect(locked?.type === 'lock' && locked.cells, kind).toEqual(rest);
    }
  });

  it('does not let triangles slip through a triangle that points the other way', () => {
    const engine = begin(TRIANGLES);
    // One ◁ hangs in the fifth column of the well.
    engine.board.set(4, 12, 8);
    const lowest = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const rows = engine.restingCells().filter((c) => c.x === 4).map((c) => c.y);
      if (rows.length > 0) {
        lowest.add(Math.min(...rows));
        expect(Math.min(...rows), `${engine.active?.type} ${i}`).toBeGreaterThan(12);
      }
      tap(engine, i % 6 === 5 ? 'hold' : 'rotateCW');
      if (i % 9 < 4) tap(engine, 'moveRight');
      else if (i % 9 < 8) tap(engine, 'moveLeft');
      if (i % 12 === 11) tap(engine, 'hardDrop');
      engine.board.clear();
      engine.board.set(4, 12, 8);
      engine.advanceTo(engine.tick + 2);
    }
    // Right on it, or a row higher with what points like it.
    expect([...lowest].sort()).toEqual([13, 14]);
  });

  it('climbs half a cell beside a block, but not a whole one', () => {
    const engine = begin(HEXAGONS);
    // A wall two high in column 8: a piece on the floor cannot get past it.
    for (const y of [0, 1, 2, 3, 4, 5]) engine.board.set(8, y, 8);
    while (engine.activeCells().some((c) => c.y > 3)) {
      engine.setGravityOverride(1 << 24);
      engine.advanceTo(engine.tick + 1);
      if (engine.isGrounded) break;
    }
    engine.setGravityOverride(0);
    for (let i = 0; i < 12; i++) tap(engine, 'moveRight');
    expect(Math.max(...engine.activeCells().map((c) => c.x))).toBeLessThan(8);
    expect(engine.drainEvents().some((e) => e.type === 'shiftBlocked')).toBe(true);
  });

  it('clears a row of hexagons that goes across the well in a zigzag, and everything above comes down by one', () => {
    const engine = begin(HEXAGONS);
    const { board } = engine;
    // A bend of three lies in one row, where the floor has room for it.
    engine.restore({ ...engine.snapshot(), active: { type: 'S', rotation: 0, x: 5, y: 9 } });
    const landing = engine.restingCells();
    expect(new Set(landing.map((c) => c.y))).toEqual(new Set([0]));
    for (let i = 0; i < board.width; i++) if (!landing.some((c) => c.x === i)) board.set(i, 0, 3);
    board.set(0, 1, 5);
    board.set(3, 2, 6);
    expect(engine.restingCells()).toEqual(landing);
    tap(engine, 'hardDrop');
    expect(engine.drainEvents().find((e) => e.type === 'lineClear')).toMatchObject({ lines: 1, rows: [0], clearedCells: { length: board.width } });
    expect([board.get(0, 0), board.get(3, 1), board.filledCount(), board.fold]).toEqual([5, 6, 2, 0]);
    expect(engine.lines).toBe(1);
  });

  it('is played by the built-in player about as far as squares are', () => {
    for (const [kind, rules] of WELLS) {
      const engine = new Engine({ rules: makeRules(rules), seed: 11 });
      playWithBot(engine, 220, 350);
      const name = `${kind} ${rules.pieceSet ?? ''}`;
      expect(engine.isOver, name).toBe(false);
      expect(engine.stats.pieces).toBe(220);
      // Nearly everything that came in has gone again.
      expect((engine.lines * engine.board.width) / (220 * engine.grid.blocks), name).toBeGreaterThan(0.85);
      expect(engine.board.stackHeight(), name).toBeLessThan(engine.board.visibleRows * 0.7);
    }
  });

  it('comes to an end when the stack reaches the top', () => {
    for (const [kind, rules] of WELLS) {
      const engine = new Engine({ rules: makeRules(rules), seed: 3 });
      engine.start();
      for (let i = 0; i < 200 && !engine.isOver; i++) {
        tap(engine, 'hardDrop');
        engine.advanceTo(engine.tick + 600);
      }
      expect(engine.isOver, kind).toBe(true);
      expect(engine.stats.pieces, kind).toBeGreaterThan(6);
    }
  });

  it('survives whatever keys are pressed, and a recording ends in the same state', () => {
    for (const [kind, rules] of WELLS) {
      for (const seed of [1, 2, 3, 4]) {
        const engine = new Engine({ rules: makeRules({ ...rules, topOut: 'clearBoard', rotation180: true }), seed, handling: { ...DEFAULT_HANDLING, dropThrough: seed % 2 === 0 } });
        mash(engine, 40_000, seed, 60);
        for (const c of engine.activeCells()) expect(c.x >= 0 && c.x < engine.board.width && engine.board.get(c.x, c.y) === 0, kind).toBe(true);
        // A piece of triangles never leaves the lattice, whichever way the well lies by now.
        if (kind === 'triangle' && engine.active) expect(pointsRight(engine.active.x, engine.active.y, engine.board.fold)).toBe(false);
      }
      const runner = new GameRunner({ rules: makeRules(rules), seed: 21, handling: DEFAULT_HANDLING, modeId: 'test', variantId: 'a' });
      const events: GameEvent[] = [];
      let now = 1000;
      runner.start(now);
      for (let i = 0; i < 50; i++) {
        const choice = choosePlacement(runner.engine);
        if (choice?.useHold) for (const down of [true, false]) runner.enqueue('hold', down, now);
        for (const action of choice?.actions ?? []) for (const down of [true, false]) runner.enqueue(action, down, now);
        for (let ms = 0; ms < 400; ms += 80) events.push(...runner.update((now += 80)));
      }
      expect(events.some((e) => e.type === 'lineClear'), kind).toBe(true);
      const replay = deserializeReplay(serializeReplay(runner.exportReplay()));
      expect(simulateReplay(replay).stateHash(), kind).toBe(replay.finalHash);
      expect(isReplayable(replay)).toBe(true);
    }
  });

  it('knows the games with triangles that were recorded when a row was twice as high', () => {
    const before = (rules: object): boolean => isReplayable({ rules: { ...makeRules({ grid: 'triangle', boardWidth: 12 }), ...rules } as RuleConfig });
    expect([before({}), before({ pieceSet: 'strips' }), before({ pieceSet: 'short' }), before({ pieceSet: 'long' })]).toEqual([false, false, true, true]);
    for (const grid of [undefined, 'square', 'hexagon'] as const) expect(isReplayable({ rules: makeRules(grid ? { grid } : {}) })).toBe(true);
  });

  it('brings every piece, and holds one', () => {
    for (const [kind, rules] of WELLS) {
      const engine = begin(rules);
      const types = new Set<string>();
      for (let i = 0; i < 7; i++) {
        types.add(engine.active?.type ?? '');
        tap(engine, 'hardDrop');
        engine.advanceTo(engine.tick + 5);
      }
      expect([...types].sort(), kind).toEqual(rules === SHORT ? [...new Set(SHORT_BAG)].sort() : [...PIECE_TYPES].sort());
      const first = engine.active?.type;
      tap(engine, 'hold');
      expect(engine.hold, kind).toBe(first);
      expect(engine.active?.rotation).toBe(0);
    }
  });

  it('fills as much of the screen as a well of squares', () => {
    const shape = (kind: LatticeKind, width: number, rows: number): number => boxOf(kind, width, rows).width / boxOf(kind, width, rows).height;
    expect(shape('hexagon', 11, 20)).toBeCloseTo(0.48, 2);
    expect(shape('triangle', 8, 28)).toBeCloseTo(0.48, 2);
  });
});

describe('a game with triangles', () => {
  /** Puts a piece high over column `x`, the right way for the well as it lies. */
  const hang = (engine: Engine, type: PieceType, x: number): void => {
    const y = 20 + ((x + engine.board.fold) % 2);
    engine.restore({ ...engine.snapshot(), active: { type, rotation: 0, x, y } });
  };
  /** Fills a row but for some of its columns. */
  const fill = (engine: Engine, y: number, open: readonly number[], value = 3): void => {
    for (let x = 0; x < engine.board.width; x++) if (!open.includes(x)) engine.board.set(x, y, value);
  };

  it('clears the first line on its own: four pairs side by side, <><><><>', () => {
    for (const fold of [0, 1] as const) {
      const engine = begin(SHORT, 7, fold);
      // Every triangle of the row stands on the floor, whichever way it points: single ones fill it.
      for (let x = 0; x < 8; x++) {
        hang(engine, 'J', x + 1);
        if (!fits(engine)) tap(engine, 'rotate180');
        expect(engine.restingCells(), `${fold} ${x}`).toEqual([{ x, y: 0 }]);
        expect(engine.lines).toBe(0);
        tap(engine, 'hardDrop');
      }
      expect([engine.lines, engine.stats.singles, engine.board.filledCount()]).toEqual([1, 1, 0]);
    }
  });

  it('folds the floor when a line goes: what stood above keeps its shape, and only what is under the line turns round', () => {
    const engine = begin(SHORT);
    const { board } = engine;
    fill(engine, 0, [6]); // an open row under the line
    fill(engine, 1, [2]);
    board.set(5, 2, 5);
    board.set(5, 3, 6);
    board.set(0, 2, 7);
    const look = (x: number, y: number): readonly [number, boolean] => [board.get(x, y), pointsRight(x, y, board.fold)];
    const above = [look(5, 2), look(5, 3), look(0, 2)];
    const under = look(3, 0);
    hang(engine, 'J', 3);
    if (!fits(engine)) tap(engine, 'rotate180');
    expect(engine.restingCells()).toEqual([{ x: 2, y: 1 }]);
    tap(engine, 'hardDrop');
    expect(engine.drainEvents().find((e) => e.type === 'lineClear')).toMatchObject({ lines: 1, rows: [1], clearedCells: { length: 8 } });
    expect(board.fold).toBe(1);
    expect([look(5, 1), look(5, 2), look(0, 1)]).toEqual(above);
    expect(look(3, 0)).toEqual([under[0], !under[1]]);
    expect(board.filledCount()).toBe(7 + 3);
  });

  it('can clear as many lines at once as squares can, and lies as before after two or four', () => {
    for (const lines of [1, 2, 3, 4, 5]) {
      const engine = begin(SHORT);
      const { board } = engine;
      // The longest strip stands in a well that is full otherwise.
      for (let y = 0; y < lines; y++) fill(engine, y, [3]);
      board.set(3, 0, 0);
      hang(engine, 'I', 4);
      if (!fits(engine)) tap(engine, 'rotate180');
      expect(engine.restingCells().map((c) => c.y)).toEqual([0, 1, 2, 3, 4]);
      tap(engine, 'hardDrop');
      const clear = engine.drainEvents().find((e) => e.type === 'lineClear');
      expect(clear, `${lines}`).toMatchObject({ lines, kind: ['single', 'double', 'triple', 'quad', 'quad'][lines - 1] });
      expect([engine.lines, board.filledCount(), board.fold]).toEqual([lines, 5 - lines, lines % 2]);
    }
  });

  it('goes back to the way the well lay when a move is taken back, and both ways are different states', () => {
    const engine = begin(SHORT);
    const before = engine.snapshot();
    fill(engine, 0, [2]);
    const filled = engine.snapshot();
    hang(engine, 'J', 3);
    if (!fits(engine)) tap(engine, 'rotate180');
    tap(engine, 'hardDrop');
    expect([engine.board.fold, engine.lines]).toEqual([1, 1]);
    const copy = engine.board.clone();
    expect(copy.fold).toBe(1);
    engine.restore(filled);
    expect([engine.board.fold, engine.board.filledCount()]).toEqual([0, 7]);
    copy.copyFrom(engine.board);
    expect(copy.fold).toBe(0);
    engine.restore(before);
    const hash = engine.stateHash();
    engine.board.fold = 1;
    expect(engine.stateHash()).not.toBe(hash);
  });

  it('has a place without a gap for every short piece nearly always, and the built-in player keeps it low', () => {
    const engine = new Engine({ rules: makeRules({ ...SHORT, gravity: { kind: 'fixed', gravity: 0 } }), seed: 5 });
    engine.start();
    let [pieces, fitting, high] = [0, 0, 0];
    for (; pieces < 200 && !engine.isOver; pieces++) {
      const choice = choosePlacement(engine);
      if (choice?.useHold) tap(engine, 'hold');
      for (const action of choice?.actions ?? []) {
        if (action === 'hardDrop' && fits(engine)) fitting++;
        tap(engine, action);
      }
      engine.advanceTo(engine.tick + 2);
      high = Math.max(high, engine.board.stackHeight());
    }
    expect(pieces).toBe(200);
    expect(fitting).toBeGreaterThan(190);
    expect(high).toBeLessThan(13);
    expect(engine.lines).toBeGreaterThan(70);
  });

  it('turns every strip over in its column with the key for half a turn, so that its other end comes down', () => {
    for (const fold of [0, 1] as const) {
      const engine = begin(SHORT, 7, fold);
      const columns = (): number[] => [...new Set(engine.activeCells().map((c) => c.x))];
      const foot = (): boolean => {
        const lowest = engine.activeCells().reduce((a, b) => (a.y < b.y ? a : b));
        return pointsRight(lowest.x, lowest.y, fold);
      };
      for (const type of SHORT_BAG) for (const x of [1, 2, 3, 4, 5, 6]) {
        hang(engine, type, x);
        const before = { columns: columns(), foot: foot() };
        expect(before.columns, type).toEqual([x - 1]);
        tap(engine, 'rotate180');
        expect(engine.active?.rotation).toBe(3);
        expect(columns(), `${type} ${x}`).toEqual(before.columns);
        // One, three and five have another end there; two and four are the same again.
        expect(foot() !== before.foot, `${type} ${x}`).toBe('JTI'.includes(type));
        tap(engine, 'rotate180');
        expect({ columns: columns(), foot: foot() }, `${type} ${x}`).toEqual(before);
      }
    }
    // It does not work where the rules have no such key.
    const without = begin({ ...SHORT, rotation180: false });
    tap(without, 'rotate180');
    expect(without.active?.rotation).toBe(0);
  });

  it('goes through blocks into an empty space that a piece fits, if the player wants that', () => {
    for (const fold of [0, 1] as const) {
      const engine = begin(SHORT, 7, fold);
      // Two rows with a gap of one in the lower, and a lid on it.
      fill(engine, 0, [2]);
      fill(engine, 1, [5, 6]);
      hang(engine, 'J', 3);
      // A single triangle fits into the gap one way round; the other way it comes to rest on top.
      const pointing = (): boolean => pointsRight(2, engine.activeCells()[0]!.y, fold);
      if (pointing() !== pointsRight(2, 0, fold)) tap(engine, 'rotate180');
      expect(engine.restingCells()[0]!.y).toBeGreaterThan(1);
      engine.setHandling({ ...engine.handling, dropThrough: true });
      expect(engine.restingCells()).toEqual([{ x: 2, y: 0 }]);
      tap(engine, 'rotate180');
      expect(engine.restingCells()[0]!.y).toBeGreaterThan(1);
      tap(engine, 'rotate180');
      tap(engine, 'hardDrop');
      expect([engine.lines, engine.stats.through, engine.board.fold]).toEqual([1, 1, 1 - fold]);
    }
  });
});
