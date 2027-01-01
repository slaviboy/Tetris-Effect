import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import { DEFAULT_HANDLING, type GameEvent } from '../core/types';
import { PIECE_TYPES } from '../pieces/pieces';
import { makeRules, type RuleConfig } from '../rules/rules';
import { deserializeReplay, serializeReplay, simulateReplay } from '../simulation/replay';
import { GameRunner } from '../simulation/runner';
import { choosePlacement } from '../ai/bot';
import { mash, playWithBot, tap } from '../testing/play';
import { boxOf, cellsInColumn, clearSize, fitsGround, middleOf, type LatticeKind } from './lattice';
import { STRIP_BAG } from './latticePieces';

const HEXAGONS: Partial<RuleConfig> = { grid: 'hexagon', boardWidth: 11 };
const TRIANGLES: Partial<RuleConfig> = { grid: 'triangle', boardWidth: 16, visibleRows: 14, spawnRow: 14 };
/** The easier way to play with triangles, as the mode has it. */
const STRIPS: Partial<RuleConfig> = { grid: 'triangle', pieceSet: 'strips', randomizer: { kind: 'bag', pieces: STRIP_BAG }, boardWidth: 12, visibleRows: 13, spawnRow: 13 };
const WELLS: readonly (readonly [LatticeKind, Partial<RuleConfig>])[] = [['hexagon', HEXAGONS], ['triangle', TRIANGLES], ['triangle', STRIPS]];

function begin(rules: Partial<RuleConfig>, seed = 7): Engine {
  const engine = new Engine({ rules: makeRules({ gravity: { kind: 'fixed', gravity: 0 }, rotation180: true, ...rules }), seed });
  engine.start();
  engine.drainEvents();
  return engine;
}

/** Middles of the falling piece's cells, as seen on the screen. */
function seen(engine: Engine, kind: LatticeKind): string {
  return engine.activeCells().map((c) => middleOf(kind, c.x, c.y)).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).sort().join(' ');
}

function middleX(engine: Engine, kind: LatticeKind): number {
  const cells = engine.activeCells();
  return cells.reduce((sum, c) => sum + middleOf(kind, c.x, c.y).x, 0) / cells.length;
}

describe('a game between hexagons or triangles', () => {
  it('moves pieces a column at a time, and back to where they were', () => {
    for (const [kind, rules] of WELLS) {
      const engine = begin(rules);
      const before = seen(engine, kind);
      const at = middleX(engine, kind);
      tap(engine, 'moveRight');
      expect(middleX(engine, kind) - at, kind).toBeCloseTo(Math.sqrt(3) / 2, 6);
      tap(engine, 'moveLeft');
      expect(seen(engine, kind), kind).toBe(before);
    }
  });

  it('turns pieces by a sixth, half of them with the key for it, and never leaves the well', () => {
    for (const [kind, rules] of WELLS) {
      for (let seed = 1; seed < 9; seed++) {
        const engine = begin(rules, seed);
        const before = seen(engine, kind);
        for (let i = 0; i < 6; i++) tap(engine, 'rotateCW');
        expect(seen(engine, kind), kind).toBe(before);
        tap(engine, 'rotateCW');
        tap(engine, 'rotateCW');
        tap(engine, 'rotateCW');
        const half = seen(engine, kind);
        tap(engine, 'rotateCCW');
        tap(engine, 'rotateCCW');
        tap(engine, 'rotateCCW');
        expect(seen(engine, kind), kind).toBe(before);
        tap(engine, 'rotate180');
        // Strips stay over their column with that key (see below); the others stand where three turns take them.
        if (rules.pieceSet) expect(engine.active?.rotation).toBe(3);
        else expect(seen(engine, kind), kind).toBe(half);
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
    for (const [kind, rules] of WELLS) {
      const engine = begin(rules);
      const columns = new Set<string>();
      for (let i = 0; i < 12; i++) tap(engine, 'moveLeft');
      for (let i = 0; i < 12; i++) {
        const xs = engine.activeCells().map((c) => c.x).sort().join();
        columns.add(xs);
        const rest = engine.restingCells();
        expect(rest.map((c) => c.x).sort().join(), kind).toBe(xs);
        expect(Math.min(...rest.map((c) => c.y)), kind).toBe(0);
        tap(engine, 'moveRight');
      }
      expect(columns.size, kind).toBeGreaterThan(rules.pieceSet ? 4 : 5);
      const rest = engine.restingCells();
      tap(engine, 'hardDrop');
      const locked = engine.drainEvents().find((e) => e.type === 'lock');
      expect(locked?.type === 'lock' && locked.cells, kind).toEqual(rest);
    }
  });

  it('does not let triangles slip through a triangle that points the other way', () => {
    const engine = begin(TRIANGLES);
    // One ◁ hangs in the fifth column of the well.
    engine.board.set(9, 6, 8);
    const inThere = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const cells = engine.restingCells();
      const under = cells.filter((c) => c.x >> 1 === 4);
      if (under.length === 0) expect(Math.min(...cells.map((c) => c.y)), `${engine.active?.type} ${i}`).toBe(0);
      for (const c of under) {
        inThere.add(c.x);
        // ▷ is the upper one of the two in this column: it may share the row.
        expect(c.y, `${engine.active?.type} ${i}`).toBeGreaterThanOrEqual(c.x === 8 ? 6 : 7);
      }
      tap(engine, i % 6 === 5 ? 'hold' : 'rotateCW');
      if (i % 9 < 4) tap(engine, 'moveRight');
      else if (i % 9 < 8) tap(engine, 'moveLeft');
      if (i % 12 === 11) tap(engine, 'hardDrop');
      engine.board.clear();
      engine.board.set(9, 6, 8);
      engine.advanceTo(engine.tick + 2);
    }
    expect([...inThere].sort()).toEqual([8, 9]);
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

  it('clears a row that goes across the well in a zigzag, and everything above comes down by one', () => {
    // A bend of three and a bowl of four lie in one row, where the floor has room for them.
    for (const [kind, rules, type, x] of [['hexagon', HEXAGONS, 'S', 5], ['triangle', TRIANGLES, 'O', 10]] as const) {
      const engine = begin(rules);
      const { board } = engine;
      engine.restore({ ...engine.snapshot(), active: { type, rotation: 0, x, y: 9 } });
      const landing = engine.restingCells();
      expect(new Set(landing.map((c) => c.y)), kind).toEqual(new Set([0]));
      for (let i = 0; i < board.width; i++) if (!landing.some((c) => c.x === i)) board.set(i, 0, 3);
      board.set(0, 1, 5);
      board.set(3, 2, 6);
      expect(engine.restingCells(), kind).toEqual(landing);
      tap(engine, 'hardDrop');
      const clear = engine.drainEvents().find((e) => e.type === 'lineClear');
      expect(clear?.type === 'lineClear' && clear.lines, kind).toBe(1);
      expect(clear?.type === 'lineClear' && clear.clearedCells.length, kind).toBe(board.width);
      expect([board.get(0, 0), board.get(3, 1), board.filledCount()], kind).toEqual([5, 6, 2]);
      expect(engine.lines).toBe(1);
    }
  });

  it('is played by the built-in player about as far as squares are', () => {
    for (const [kind, rules] of WELLS) {
      const engine = new Engine({ rules: makeRules(rules), seed: 11 });
      playWithBot(engine, 220, 350);
      expect(engine.isOver, kind).toBe(false);
      expect(engine.stats.pieces).toBe(220);
      // Nearly everything that came in has gone again.
      expect(engine.lines, kind).toBeGreaterThan(kind === 'hexagon' ? 65 : 48);
      expect(engine.board.stackHeight(), kind).toBeLessThan(engine.board.visibleRows);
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
      for (const seed of [1, 2, 3]) {
        const engine = new Engine({ rules: makeRules({ ...rules, topOut: 'clearBoard', rotation180: true }), seed, handling: { ...DEFAULT_HANDLING, dropThrough: seed === 2 } });
        mash(engine, 40_000, seed, 60);
        for (const c of engine.activeCells()) expect(c.x >= 0 && c.x < engine.board.width && engine.board.get(c.x, c.y) === 0, kind).toBe(true);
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
    }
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
      expect([...types].sort(), kind).toEqual(rules.pieceSet ? [...new Set(STRIP_BAG)].sort() : [...PIECE_TYPES].sort());
      const first = engine.active?.type;
      tap(engine, 'hold');
      expect(engine.hold, kind).toBe(first);
      expect(engine.active?.rotation).toBe(0);
    }
  });

  it('fills as much of the screen as a well of squares; the one for short strips is narrower', () => {
    const hexagons = boxOf('hexagon', 11, 20);
    expect(hexagons.width).toBeGreaterThan(9.7);
    expect(hexagons.width).toBeLessThan(10);
    const shape = (width: number, rows: number): number => boxOf('triangle', width, rows).width / boxOf('triangle', width, rows).height;
    expect(shape(16, 14)).toBeGreaterThan(0.47);
    expect(shape(12, 13)).toBeGreaterThan(0.38);
  });
});

describe('a game with short strips of triangles', () => {
  it('has a place without a gap for every piece nearly always, and the built-in player keeps it low', () => {
    const engine = new Engine({ rules: makeRules({ ...STRIPS, gravity: { kind: 'fixed', gravity: 0 } }), seed: 5 });
    engine.start();
    let [pieces, fits, high] = [0, 0, 0];
    for (; pieces < 200 && !engine.isOver; pieces++) {
      const choice = choosePlacement(engine);
      if (choice?.useHold) tap(engine, 'hold');
      for (const action of choice?.actions ?? []) {
        if (action === 'hardDrop' && fitsGround('triangle', engine.restingCells(), (x, y) => engine.board.get(x, y) !== 0)) fits++;
        tap(engine, action);
      }
      engine.advanceTo(engine.tick + 2);
      high = Math.max(high, engine.board.stackHeight());
    }
    expect(pieces).toBe(200);
    expect(fits).toBeGreaterThan(190);
    expect(high).toBeLessThan(8);
    expect(engine.lines).toBeGreaterThan(45);
  });

  it('can clear three rows at once: the most there is, and for the world as much as four', () => {
    const engine = begin(STRIPS);
    const { board } = engine;
    // The longest strip stands on one triangle, in a well that is full otherwise.
    board.set(cellsInColumn('triangle', 2)[0]!, 0, 1);
    const fits = (): boolean => fitsGround('triangle', engine.restingCells(), (x, y) => board.get(x, y) !== 0);
    engine.restore({ ...engine.snapshot(), active: { type: 'I', rotation: 0, x: 6, y: 8 } });
    if (!fits()) tap(engine, 'rotate180');
    expect(fits()).toBe(true);
    const landing = engine.restingCells();
    expect(new Set(landing.map((c) => c.y))).toEqual(new Set([0, 1, 2]));
    for (const y of [0, 1, 2]) for (let x = 0; x < board.width; x++) if (board.get(x, y) === 0 && !landing.some((c) => c.x === x && c.y === y)) board.set(x, y, 2);
    board.set(0, 3, 5);
    tap(engine, 'hardDrop');
    // Points are those of three rows.
    expect(engine.drainEvents().find((e) => e.type === 'lineClear')).toMatchObject({ lines: 3, size: 4, kind: 'triple', score: { base: 500 } });
    expect([engine.lines, engine.stats.triples, engine.stats.quads, board.filledCount()]).toEqual([3, 1, 0, 1]);
    for (const kind of ['square', 'hexagon', 'triangle'] as const) expect([1, 2, 3, 4].map((n) => clearSize(kind, n)), kind).toEqual(kind === 'triangle' ? [1, 2, 4, 5] : [1, 2, 3, 4]);
  });

  it('turns every strip over in its column with the key for half a turn, so that its other end comes down', () => {
    const engine = begin(STRIPS);
    const columns = (): number[] => [...new Set(engine.activeCells().map((c) => c.x >> 1))];
    const foot = (): number => engine.activeCells().reduce((a, b) => (middleOf('triangle', a.x, a.y).y < middleOf('triangle', b.x, b.y).y ? a : b)).x & 1;
    for (const type of STRIP_BAG) for (const x of [2, 4, 6, 8, 10, 12]) {
      engine.restore({ ...engine.snapshot(), active: { type, rotation: 0, x, y: 8 } });
      const before = { columns: columns(), foot: foot() };
      expect(before.columns, type).toEqual([x / 2 - 1]);
      tap(engine, 'rotate180');
      expect(engine.active?.rotation).toBe(3);
      expect(columns(), `${type} ${x}`).toEqual(before.columns);
      // One, three and five have another end there; two and four are the same again.
      expect(foot() !== before.foot, `${type} ${x}`).toBe('JTI'.includes(type));
      tap(engine, 'rotate180');
      expect({ columns: columns(), foot: foot() }, `${type} ${x}`).toEqual(before);
    }
    // It does not work where the rules have no such key.
    const without = begin({ ...STRIPS, rotation180: false });
    tap(without, 'rotate180');
    expect(without.active?.rotation).toBe(0);
  });
});
