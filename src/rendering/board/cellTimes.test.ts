import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE } from '../../config/palette';
import { choosePlacement } from '../../game/ai/bot';
import { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { MARK, type ModSpec } from '../../game/mods/config';
import { MODES, buildModeRules, getMode } from '../../game/modes/modes';
import { makeRules } from '../../game/rules/rules';
import { tap } from '../../game/testing/play';
import { packShape, packState } from '../materials/blockMaterial';
import { resolveBlockPreset } from '../materials/blockPresets';
import { BoardView } from './BoardView';
import { CellTimes, type CellTimesOptions } from './cellTimes';
import { MAX_ROWS, getWell, setWell } from './well';

const TIMES: CellTimesOptions = { settle: 0.1, fall: 0.12, blast: 0 };

afterEach(() => setWell({ cols: 10, rows: 20, mirrored: false }));

function game(...list: ModSpec[]): { engine: Engine; cells: CellTimes; feed: (now: number) => GameEvent[] } {
  const engine = new Engine({ rules: makeRules({ mods: { list } }), seed: 1 });
  const cells = new CellTimes();
  cells.reset(10);
  engine.start();
  engine.drainEvents();
  return {
    engine,
    cells,
    feed: (now) => {
      const events = engine.drainEvents();
      for (const e of events) cells.handle(engine, e, now, TIMES);
      return events;
    },
  };
}

describe('the notes about every block', () => {
  it('go to the other side with the stack when gravity flips, and the stack falls from where it was', () => {
    const { engine, cells, feed } = game({ id: 'gravityFlip' });
    engine.board.set(2, 0, 1);
    engine.board.set(7, 3, 2);
    cells.locked[cells.index(2, 0)] = 5;
    cells.locked[cells.index(7, 3)] = 8;
    engine.mods?.flipGravity();
    feed(10);
    // Four rows high, so what was at the bottom left is now in the fourth row on the right.
    expect(engine.board.get(7, 3)).toBe(1);
    expect(cells.locked[cells.index(7, 3)]).toBe(5);
    expect(cells.locked[cells.index(2, 0)]).toBe(8);
    expect(cells.rows[cells.index(7, 3)]).toBe(16);
    expect(cells.free[cells.index(7, 3)]).toBe(1);
  });

  it('rise with rows from below, and move to the side in a quake', () => {
    const { engine, cells, feed } = game();
    const mods = new Engine({ rules: makeRules({ mods: { list: [] } }), seed: 1 });
    mods.start();
    cells.locked[cells.index(4, 0)] = 3;
    cells.handle(engine, { type: 'garbage', tick: 1, rows: 2, blocked: false }, 9, TIMES);
    expect(cells.locked[cells.index(4, 2)]).toBe(3);
    expect(cells.rows[cells.index(4, 2)]).toBe(-2);
    expect(cells.locked[cells.index(4, 0)]).toBe(9);
    cells.handle(engine, { type: 'garbage', tick: 1, rows: 2, blocked: true }, 9, TIMES);
    expect(cells.locked[cells.index(4, 2)]).toBe(3);
    cells.handle(engine, { type: 'rowShift', tick: 1, shifts: [{ y: 2, dx: -1 }] }, 11, TIMES);
    expect(cells.locked[cells.index(3, 2)]).toBe(3);
    expect(cells.shift[cells.index(3, 2)]).toBe(-1);
    // What leaves on one side comes back on the other.
    cells.locked[cells.index(0, 5)] = 4;
    cells.handle(engine, { type: 'rowShift', tick: 1, shifts: [{ y: 5, dx: -1 }] }, 12, TIMES);
    expect(cells.locked[cells.index(9, 5)]).toBe(4);
    feed(12);
  });

  it('add a fall to one that is still going on', () => {
    const { engine, cells } = game();
    cells.handle(engine, { type: 'lineClear', tick: 1, rows: [0], lines: 1 } as unknown as GameEvent, 5, TIMES);
    expect(cells.rows[cells.index(3, 4)]).toBe(1);
    cells.handle(engine, { type: 'cellsMoved', tick: 1, cause: 'fall', moves: [{ x: 3, from: 4, to: 2 }] }, 5, TIMES);
    const i = cells.index(3, 2);
    expect(cells.rows[i]).toBe(3);
    expect(cells.start[i]).toBeCloseTo(5.1, 5);
    expect(cells.free[i]).toBe(1);
    expect(cells.rows[cells.index(3, 4)]).toBe(0);
  });
});

describe('the notes about triangles', () => {
  /** A game of Triangles in which something lies in every row, and what the notes say after these rows went. */
  const cleared = (...rows: number[]): { rows: number[]; turns: number[]; start: number[] } => {
    const engine = new Engine({ rules: buildModeRules('triangles', getMode('triangles').defaultVariant), seed: 1 });
    const cells = new CellTimes();
    cells.reset(8);
    cells.handle(engine, { type: 'lineClear', tick: 1, rows, lines: rows.length } as unknown as GameEvent, 5, TIMES);
    const at = (a: ArrayLike<number>): number[] => [0, 1, 2, 3, 4].map((y) => Math.round((a[cells.index(2, y)] as number) * 10) / 10);
    return { rows: at(cells.rows), turns: at(cells.turns), start: at(cells.start) };
  };

  it('what was above a row that went comes down and keeps its shape; what was below it turns round', () => {
    expect(cleared(0)).toEqual({ rows: [1, 1, 1, 1, 1], turns: [0, 0, 0, 0, 0], start: [5.1, 5.1, 5.1, 5.1, 5.1] });
    expect(cleared(2)).toEqual({ rows: [0, 0, 1, 1, 1], turns: [1, 1, 0, 0, 0], start: [5.1, 5.1, 5.1, 5.1, 5.1] });
  });

  it('nothing turns where an even number of rows went above it', () => {
    expect(cleared(2, 3)).toEqual({ rows: [0, 0, 2, 2, 2], turns: [0, 0, 0, 0, 0], start: [-1000, -1000, 5.1, 5.1, 5.1] });
    // Between two of them it comes down and turns round.
    expect(cleared(1, 3)).toEqual({ rows: [0, 1, 2, 2, 2], turns: [0, 1, 0, 0, 0], start: [-1000, 5.1, 5.1, 5.1, 5.1] });
  });

  it('no other block ever turns round', () => {
    const { engine, cells } = game();
    cells.handle(engine, { type: 'lineClear', tick: 1, rows: [2], lines: 1 } as unknown as GameEvent, 5, TIMES);
    expect(cells.turns.some((t) => t !== 0)).toBe(false);
  });
});

describe('every small number of a block in one', () => {
  it('fits into a float without a loss, and leaves an ordinary block its neighbours', () => {
    const seen = new Set<number>();
    for (const ao of [0, 5, 15]) for (const mark of Object.values(MARK)) for (const shift of [-8, -1, 0, 7]) for (const falls of [false, true]) {
      const v = packState(ao, mark, shift, falls);
      expect(Math.fround(v)).toBe(v);
      expect([v % 16, Math.floor(v / 16) % 16, (Math.floor(v / 256) % 16) - 8, v >= 4096]).toEqual([ao, mark, shift, falls]);
      seen.add(v);
    }
    expect(seen.size).toBe(3 * 8 * 4 * 2);
  });

  it('say of a hexagon or a triangle which of up to six neighbours it has, and how it stands', () => {
    for (const beside of [0, 5, 32, 48, 63]) for (const turned of [false, true]) for (const mark of [0, 7]) for (const falls of [false, true]) for (const turns of [false, true]) {
      const v = packShape(beside, turned, mark, falls, turns);
      expect(Math.fround(v)).toBe(v);
      // Where a square says from how far to the side it comes.
      expect((Math.floor(v / 256) % 16) - 8).toBe(turns ? 1 : 0);
      const bit = (i: number): number => Math.floor(v / 2 ** i) % 2;
      expect([0, 1, 2, 3, 13, 14].reduce((sum, at, side) => sum + bit(at) * 2 ** side, 0)).toBe(beside);
      expect([Math.floor(v / 16) % 16, bit(12) === 1, bit(15) === 1]).toEqual([mark, falls, turned]);
    }
  });
});

/** Everything the picture of the settled blocks is made from. */
interface Inside {
  settled: { mesh: { count: number }; data: Float32Array };
  active: { mesh: { count: number } };
  ghostMesh: { count: number };
  ghostBandMesh: { visible: boolean };
  pods: { mesh: { count: number } };
  cells: CellTimes;
}

describe('the board view in every mode', () => {
  it('draws each block once, at any size of the well, with its times in order', () => {
    const view = new BoardView({ palette: DEFAULT_PALETTE, preset: resolveBlockPreset('prism') });
    const inside = view as unknown as Inside;
    for (const mode of MODES) {
      const engine = new Engine({ rules: buildModeRules(mode.id, mode.defaultVariant), seed: 12 });
      engine.start();
      let now = 100;
      for (let i = 0; i < 34 && !engine.isOver; i++) {
        const choice = choosePlacement(engine);
        if (choice?.useHold) tap(engine, 'hold');
        for (const action of choice?.actions ?? []) tap(engine, action);
        for (let part = 0; part < 4; part++) {
          engine.advanceTo(engine.tick + 90);
          now += 0.09;
          view.sync(engine, engine.drainEvents(), now);
          const { cols, rows } = getWell();
          expect([cols, rows], mode.id).toEqual([engine.board.width, engine.board.visibleRows]);
          let blocks = 0;
          for (let y = 0; y < rows + 4; y++) for (let x = 0; x < cols; x++) if (engine.board.get(x, y) !== 0) blocks++;
          expect(inside.settled.mesh.count, mode.id).toBe(blocks);
          for (let b = 0; b < blocks; b++) {
            const [state, above, start, locked] = [4, 5, 6, 7].map((k) => inside.settled.data[b * 8 + k] as number) as [number, number, number, number];
            expect(state, mode.id).toBeGreaterThanOrEqual(0);
            expect(state, mode.id).toBeLessThan(engine.grid.kind === 'square' ? 2 ** 13 : 2 ** 16);
            expect(Math.abs(above), mode.id).toBeLessThan(MAX_ROWS);
            // Nothing landed or set off in the future, but for the moment a bomb or a clear takes.
            expect(start, mode.id).toBeLessThan(now + 1);
            expect(locked, mode.id).toBeLessThanOrEqual(Math.fround(now) + 0.001);
          }
          const falling = (engine.active ? engine.activeCells().length : 0) + (engine.companion ? engine.cellsOf(engine.companion).length : 0);
          expect(inside.active.mesh.count, mode.id).toBe(falling);
          expect(inside.ghostMesh.count, mode.id).toBeLessThanOrEqual(falling);
          // Around hexagons and triangles the outline is one line, around squares it is drawn cell by cell.
          expect(inside.ghostMesh.count > 0 && inside.ghostBandMesh.visible, mode.id).toBe(false);
          if (engine.grid.kind === 'square') expect(inside.ghostBandMesh.visible, mode.id).toBe(false);
          else if (engine.active && engine.ghostY() < engine.active.y) expect(inside.ghostBandMesh.visible, mode.id).toBe(true);
          expect(inside.pods.mesh.count).toBeLessThanOrEqual(engine.grid.kind === 'square' ? 28 : 42);
        }
      }
      expect(engine.stats.pieces, mode.id).toBeGreaterThan(5);
    }
    view.sync(null, [], 0);
    expect(view.group.visible).toBe(false);
    view.dispose();
  });

  it('knows the time of every block after a long wild game', () => {
    const view = new BoardView({ palette: DEFAULT_PALETTE, preset: resolveBlockPreset('prism') });
    const inside = view as unknown as Inside;
    const engine = new Engine({ rules: makeRules({ topOut: 'clearBoard', mods: { list: [{ id: 'garbage', everyMs: 1500 }, { id: 'bombs', everyPieces: 2 }, { id: 'jelly', runny: true }, { id: 'quake', everyMs: 2500, warnMs: 400 }, { id: 'gravityFlip', everyMs: 5000, warnMs: 500 }, { id: 'unstable', everyMs: 1800, warnMs: 300 }] } }), seed: 4 });
    engine.start();
    let now = 100;
    // Every block came after the game began, so a note from before it would be one that got lost.
    for (let i = 0; i < 260; i++) {
      const choice = choosePlacement(engine);
      for (const action of choice?.actions ?? []) tap(engine, action);
      for (let part = 0; part < 4; part++) {
        engine.advanceTo(engine.tick + 90);
        now += 0.09;
        view.sync(engine, engine.drainEvents(), now);
        for (let b = 0; b < inside.settled.mesh.count; b++) expect(inside.settled.data[b * 8 + 7]).toBeGreaterThan(99);
      }
    }
    view.dispose();
  });
});
