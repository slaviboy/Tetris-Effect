import { describe, expect, it } from 'vitest';
import { Engine } from '../core/engine';
import type { GameEvent, GameEventType } from '../core/types';
import { GARBAGE_CELL, PIECE_TYPES, pieceCellId, type PieceType } from '../pieces/pieces';
import { shapeCells, shapeOf } from '../pieces/shapes';
import { guidelineGravity, makeRules, type RuleConfig } from '../rules/rules';
import { playWithBot, tap } from '../testing/play';
import { ABILITIES, ENERGY_START } from './abilities';
import { MARK, mergeMods, type ModSpec, type ModsConfig } from './config';
import { REVERSED_WINDOW, nextShown } from './modifiers/pieces';
import { PUZZLES } from './puzzles';
import { solvePuzzle } from './puzzleSolver';
import { BLAST } from './runtime';

type Of<T extends GameEventType> = Extract<GameEvent, { type: T }>;

function game(list: readonly ModSpec[], rules: Partial<RuleConfig> = {}, rest: Omit<ModsConfig, 'list'> = {}, seed = 5): Engine {
  const e = new Engine({ rules: makeRules({ gravity: { kind: 'fixed', gravity: 0 }, mods: { list, ...rest }, ...rules }), seed });
  e.start();
  e.drainEvents();
  return e;
}

/** Puts the falling piece where a test wants it. */
function hold(e: Engine, type: PieceType, rotation: 0 | 1 | 2 | 3, x: number, y = 15): void {
  Object.assign(e.active!, { type, rotation, x, y, mark: undefined, mutateIn: undefined, momentum: undefined, size: undefined });
}

function events<T extends GameEventType>(e: Engine, type: T): Of<T>[] {
  return e.drainEvents().filter((ev): ev is Of<T> => ev.type === type);
}

function rowsOf(e: Engine, n = 4): string[] {
  return Array.from({ length: n }, (_, i) => Array.from({ length: e.board.width }, (_, x) => (e.board.get(x, n - 1 - i) === 0 ? '.' : 'X')).join(''));
}

const mods = (e: Engine): NonNullable<Engine['mods']> => e.mods!;

describe('piece sizes', () => {
  it('a giant is the tetromino with every cell doubled, in every rotation', () => {
    for (const type of PIECE_TYPES) {
      for (const r of [0, 1, 2, 3] as const) {
        const small = new Set(shapeCells(type, r).map((c) => `${c.x},${c.y}`));
        const big = shapeCells(type, r, 'giant');
        expect(big).toHaveLength(16);
        for (const c of big) expect(small.has(`${c.x >> 1},${c.y >> 1}`), `${type}${r}`).toBe(true);
      }
    }
  });

  it('follows one cell of a piece through all rotations', () => {
    for (const size of ['normal', 'giant', 'tiny'] as const) {
      for (const type of PIECE_TYPES) {
        const { order, cells, boxSize } = shapeOf(type, size);
        for (let k = 0; k < cells[0]!.length; k++) {
          for (let r = 1; r < 4 && type !== 'O'; r++) {
            const before = cells[r - 1]![order[r - 1]![k]!]!;
            const after = cells[r]![order[r]![k]!]!;
            expect(after).toEqual({ x: before.y, y: boxSize - 1 - before.x });
          }
        }
      }
    }
  });
});

describe('jelly', () => {
  it('lets the cells of a landed piece sag into the gaps below them, three rows at most', () => {
    const e = game([{ id: 'jelly' }]);
    e.board.loadRows(['XX.XXXXXX.', 'XX.XXXXXX.', 'XX.XXXXXX.', 'XX.XXXXXX.', 'XX.XXXXXX.']);
    hold(e, 'I', 0, 0);
    tap(e, 'hardDrop');
    // The cell over the shaft sank three rows and stopped there; the others stand on the stack.
    expect(rowsOf(e, 6)).toEqual(['XX.X......', 'XX.XXXXXX.', 'XX.XXXXXX.', 'XXXXXXXXX.', 'XX.XXXXXX.', 'XX.XXXXXX.']);
  });

  it('a cell that sags into the last gap of a row clears it', () => {
    const e = game([{ id: 'jelly' }]);
    e.board.loadRows(['XX.XXXXXXX', 'XX.XXXXXXX', 'XX.XXXXXXX']);
    hold(e, 'I', 0, 0);
    tap(e, 'hardDrop');
    expect(e.lines).toBe(1);
  });

  it('runny jelly closes every gap after a clear, and what fills up clears in turn', () => {
    const e = game([{ id: 'jelly', runny: true }], { lineClearDelayMs: 100 });
    e.board.loadRows(['X.........', 'XXXXXX....', '.XXXXXXXXX']);
    hold(e, 'I', 0, 6);
    tap(e, 'hardDrop');
    const first = events(e, 'lineClear');
    expect(first.map((c) => c.lines)).toEqual([1]);
    e.advanceTo(e.tick + 1200);
    const second = events(e, 'lineClear');
    expect(second.map((c) => [c.lines, c.chain])).toEqual([[1, 1]]);
    expect(e.board.isEmpty()).toBe(true);
  });
});

describe('which way is up', () => {
  it('upside down, left stays left on the screen: the piece goes to the right of the well', () => {
    const e = game([{ id: 'upsideDown' }]);
    expect(mods(e).turned).toBe(true);
    const x = e.active!.x;
    tap(e, 'moveLeft');
    expect(e.active!.x).toBe(x + 1);
  });

  it('with the keys of the well they turn along', () => {
    const e = game([{ id: 'upsideDown' }], {}, { controls: 'board' });
    const x = e.active!.x;
    tap(e, 'moveLeft');
    expect(e.active!.x).toBe(x - 1);
  });

  it('in a mirror a piece turns the way it is seen to turn', () => {
    const e = game([{ id: 'mirror', everyMs: 0 }]);
    hold(e, 'T', 0, 3);
    tap(e, 'rotateCW');
    expect(e.active!.rotation).toBe(3);
  });

  it('a key held while the well flips goes on in the same direction on the screen', () => {
    const e = game([{ id: 'mirror', everyMs: 3000, spreadMs: 0, warnMs: 500 }], {}, { controls: 'screen' });
    e.advanceTo(2700);
    hold(e, 'O', 0, 4);
    e.press('moveRight');
    e.advanceTo(2990);
    expect(e.active!.x).toBe(0);
    e.advanceTo(3600);
    expect(mods(e).mirrored).toBe(false);
    expect(e.active!.x).toBe(8);
    e.release('moveRight');
    e.advanceTo(3700);
    tap(e, 'moveLeft');
    e.advanceTo(3900);
    expect(e.active!.x).toBe(7);
  });

  it('tumbling turns the well over every ten lines, between two pieces', () => {
    const e = game([{ id: 'upsideDown', everyLines: 10 }], { gravity: { kind: 'guideline' } });
    const { events: all } = playWithBot(e, 80, 600);
    const turns = all.filter((ev) => ev.type === 'orientation').length;
    expect(turns).toBe(Math.floor(e.lines / 10));
    expect(turns).toBeGreaterThan(1);
  });

  it('gravity turns the stack round without losing a block, and warns before', () => {
    const e = game([{ id: 'gravityFlip', everyMs: 4000, warnMs: 1500 }]);
    e.board.loadRows(['X.........', 'XXX.......', 'XXXXXXXXX.']);
    e.advanceTo(2400);
    expect(events(e, 'modWarn')).toHaveLength(0);
    e.advanceTo(2600);
    expect(events(e, 'modWarn')).toEqual([{ type: 'modWarn', tick: 2500, id: 'gravityFlip', ms: 1500 }]);
    e.advanceTo(4000);
    expect(rowsOf(e, 3)).toEqual(['.XXXXXXXXX', '.......XXX', '.........X']);
    expect(events(e, 'orientation')).toMatchObject([{ kind: 'flip', turned: true, rows: 17 }]);
  });

  it('a falling piece turns back with gravity and never ends up inside the stack', () => {
    const e = game([{ id: 'gravityFlip', everyMs: 1000, warnMs: 100 }]);
    e.board.loadRows(Array.from({ length: 12 }, () => 'XXXX.XXXXX'));
    hold(e, 'T', 0, 3, 16);
    e.advanceTo(1000);
    for (const c of e.activeCells()) expect(e.board.get(c.x, c.y)).toBe(0);
    // The stack swept it along; its nub fits into the shaft, which is on the other side now.
    expect(Math.min(...e.activeCells().map((c) => c.y))).toBe(11);
    expect(e.active!.rotation).toBe(2);
  });

  it('counted in pieces, gravity turns after exactly that many', () => {
    const e = game([{ id: 'gravityFlip', everyPieces: 5 }], { gravity: { kind: 'guideline' } });
    const { events: all } = playWithBot(e, 17, 900);
    expect(all.filter((ev) => ev.type === 'orientation')).toHaveLength(3);
  });

  it('a turning well swaps left and right while it is upside down', () => {
    const e = game([{ id: 'rotating', turnMs: 40_000 }]);
    const m = mods(e);
    expect(m.swapped).toBe(false);
    e.advanceTo(20_000);
    expect(m.angle).toBeCloseTo(0.5, 3);
    expect(m.mapAction('moveLeft')).toBe('moveRight');
    e.advanceTo(35_000);
    expect(m.mapAction('moveLeft')).toBe('moveLeft');
  });
});

describe('bombs', () => {
  const bomb = (mark: number): Engine => {
    const e = game([{ id: 'bombs', everyPieces: 1000 }]);
    e.board.loadRows([...Array.from({ length: 5 }, () => 'XXXXXXXX.X'), 'XXXXXX....', ...Array.from({ length: 5 }, () => 'XXXXXXXX.X')]);
    e.board.setMark(3, 5, mark);
    hold(e, 'I', 0, 6, 5);
    // It is set down right into the row with the bomb.
    e.board.cells.fill(0, 6 * 10);
    tap(e, 'hardDrop');
    return e;
  };

  it.each([['cross', MARK.bombCross, 4], ['round', MARK.bombRound, 15], ['square', MARK.bombSquare, 3]] as const)('a %s bomb goes off with its row', (kind, mark, below) => {
    const e = bomb(mark);
    const all = e.drainEvents();
    const boom = all.find((ev): ev is Of<'explosion'> => ev.type === 'explosion')!;
    expect(boom).toMatchObject({ kind, x: 3, y: 5, order: 0 });
    // The rows above are empty and its own row was cleared: what is below it went.
    const reach = BLAST[kind].filter(([, dy]) => dy < 0).length;
    expect(boom.cells).toHaveLength(reach);
    expect(reach).toBeLessThanOrEqual(below);
    expect(all.some((ev) => ev.type === 'bonus' && ev.id === 'explosion')).toBe(true);
  });

  it('sets off other bombs within its reach', () => {
    const e = game([{ id: 'bombs', everyPieces: 1000 }]);
    e.board.loadRows(['XXXXXX....', 'XXXXXXXX.X', 'XXXXXXXX.X', 'XXXXXXXX.X']);
    e.board.setMark(1, 3, MARK.bombSquare);
    e.board.setMark(2, 2, MARK.bombSquare);
    e.board.setMark(3, 1, MARK.bombSquare);
    hold(e, 'I', 0, 6, 5);
    tap(e, 'hardDrop');
    expect(events(e, 'explosion').map((b) => b.order)).toEqual([0, 1, 2]);
  });

  it('two bombs that touch go off without a clear, and what stood above falls into the hole', () => {
    const e = game([{ id: 'bombs', everyPieces: 1000 }]);
    e.board.loadRows(['XXXXXXXX..', 'XXXXXXXX..', 'XXXXXXXX..']);
    e.board.setMark(4, 2, MARK.bombSquare);
    hold(e, 'O', 0, 4, 10);
    e.active!.mark = { cell: 0, id: MARK.bombSquare };
    tap(e, 'hardDrop');
    expect(events(e, 'explosion')).toHaveLength(2);
    // Rows 1 to 4 of columns 3 to 5 are gone; the floor row is left.
    expect(rowsOf(e, 5)).toEqual(['..........', '..........', 'XXX...XX..', 'XXX...XX..', 'XXXXXXXX..']);
  });

  it('gives each kind of bomb its turn, on every fourth piece', () => {
    const e = game([{ id: 'bombs', everyPieces: 4 }], { gravity: { kind: 'guideline' } });
    let marked = 0;
    for (let i = 0; i < 40 && !e.isOver; i++) {
      if (e.active?.mark) marked++;
      playWithBot(e, 1, 900);
    }
    expect(marked).toBeGreaterThanOrEqual(9);
    expect(marked).toBeLessThanOrEqual(11);
  });
});

describe('infection', () => {
  it('begins with infected blocks and is lost when there are too many', () => {
    const e = game([{ id: 'infection', limit: 12, everyMs: 5000, fastestMs: 5000 }], { gravity: { kind: 'fixed', gravity: 0 } });
    expect(mods(e).countMark(MARK.infected)).toBeGreaterThan(0);
    e.advanceTo(200_000);
    expect(e.gameOverReason).toBe('infected');
  });

  it('is won by cleaning the stack often enough', () => {
    const e = game([{ id: 'infection', waves: 3 }], { gravity: { kind: 'guideline' } });
    const { events: all } = playWithBot(e, 400, 700);
    expect(e.phase).toBe('complete');
    expect(all.filter((ev) => ev.type === 'bonus' && ev.id === 'purified')).toHaveLength(3);
  });

  it('does not spread under a shield', () => {
    const e = game([{ id: 'infection' }], {}, { abilities: ['shield'] });
    tap(e, 'ability1');
    const before = mods(e).countMark(MARK.infected);
    e.advanceTo(ABILITIES.shield.ms - 1);
    expect(mods(e).countMark(MARK.infected)).toBe(before);
  });
});

describe('targets', () => {
  it('count only when their own row is cleared, and stay where they are', () => {
    const e = game([{ id: 'targets', rounds: 2 }]);
    const [first] = mods(e).glow;
    mods(e).setGlow([]);
    expect(first!.y).toBeLessThanOrEqual(1);
    const clear = (row: number): void => {
      e.board.clear();
      for (let y = 0; y <= row; y++) for (let x = 0; x < 9; x++) if (y === row || x < 8) e.board.set(x, y, GARBAGE_CELL);
      e.board.set(9, Math.max(0, row - 1), row > 0 ? GARBAGE_CELL : 0);
      hold(e, 'I', 1, 7, row);
      tap(e, 'hardDrop');
    };
    const wrong = first!.y === 0 ? 1 : 0;
    clear(wrong);
    expect(events(e, 'bonus')).toHaveLength(0);
    clear(first!.y);
    expect(events(e, 'bonus').map((b) => b.id)).toEqual(['target', 'round']);
    expect(mods(e).glow.length).toBeGreaterThan(0);
  });

  it('ends with the last round', () => {
    const e = game([{ id: 'targets', rounds: 1 }], { gravity: { kind: 'guideline' } });
    playWithBot(e, 300, 700);
    expect(e.phase).toBe('complete');
  });
});

describe('combo well', () => {
  it('keeps its walls as high as they were after every clear', () => {
    const e = game([{ id: 'comboWell', height: 10 }]);
    const wall = (): number => Array.from({ length: 10 }, (_, y) => e.board.get(0, y)).filter((c) => c !== 0).length;
    expect(wall()).toBe(10);
    const gap = [3, 4, 5, 6].find((x) => e.board.get(x, 0) === 0)!;
    // An I standing in the gap clears one row and leaves three cells behind.
    hold(e, 'I', 1, gap - 2);
    tap(e, 'hardDrop');
    expect(events(e, 'bonus')).toMatchObject([{ id: 'combo', value: 1 }]);
    expect(wall()).toBe(10);
    expect(e.board.get(gap, 0)).toBe(1);
  });

  it('forgives one piece without a clear, then takes a chance away, and ends with the third', () => {
    const e = game([{ id: 'comboWell' }]);
    const miss = (): void => {
      hold(e, 'O', 0, 0, 16);
      tap(e, 'hardDrop');
    };
    miss();
    expect(events(e, 'life')).toHaveLength(0);
    miss();
    expect(events(e, 'life')).toMatchObject([{ left: 2 }]);
    for (let i = 0; i < 4; i++) miss();
    expect(e.gameOverReason).toBe('misses');
  });
});

describe('time', () => {
  it('a game with a clock ends when it has run out, and lines can give time back', () => {
    const e = game([{ id: 'clock', startMs: 5000, perLineMs: 1000 }]);
    e.board.loadRows(['XXXXXX....']);
    hold(e, 'I', 0, 6);
    tap(e, 'hardDrop');
    expect(events(e, 'clock')).toMatchObject([{ addedMs: 1000 }]);
    e.advanceTo(5999);
    expect(e.isOver).toBe(false);
    e.advanceTo(6001);
    expect(e.phase).toBe('complete');
  });

  it('a clock block gives time and points when its row goes', () => {
    const e = game([{ id: 'clock', startMs: 20_000 }, { id: 'clockBlocks', gainMs: 6000 }]);
    e.board.loadRows(['XXXXXX....']);
    e.board.setMark(2, 0, MARK.clock);
    hold(e, 'I', 0, 6);
    tap(e, 'hardDrop');
    expect(events(e, 'clock')).toMatchObject([{ addedMs: 6000 }]);
    expect(mods(e).clock!.left).toBe(26_000);
  });

  it('a speed burst comes with a warning, falls faster and counts double', () => {
    const e = game([{ id: 'speedBurst', everyMs: 5000, warnMs: 1000, ms: 2000, factor: 10 }], { gravity: { kind: 'guideline' } });
    const calm = e.currentGravity;
    e.advanceTo(4500);
    expect(events(e, 'modWarn')).toHaveLength(1);
    e.advanceTo(5500);
    expect(e.currentGravity).toBe(calm * 10);
    expect(mods(e).live.score).toBe(200);
    e.advanceTo(7500);
    expect(e.currentGravity).toBe(calm);
  });

  it('the level rises with time', () => {
    const e = game([{ id: 'speedUp', everyMs: 1000 }], { linesPerLevel: 1_000_000 });
    e.advanceTo(3500);
    expect(e.level).toBe(4);
  });
});

describe('the ground', () => {
  it('rows push up after a piece that cleared nothing; a clear holds them back', () => {
    const e = game([{ id: 'garbage', everyMs: 1000, fastestMs: 1000 }]);
    e.advanceTo(2500);
    expect(mods(e).pendingRows).toBe(2);
    e.board.loadRows(['XXXXXX....']);
    hold(e, 'I', 0, 6);
    tap(e, 'hardDrop');
    expect(events(e, 'garbage')).toHaveLength(0);
    expect(mods(e).pendingRows).toBe(1);
    hold(e, 'O', 0, 0);
    tap(e, 'hardDrop');
    expect(events(e, 'garbage')).toMatchObject([{ rows: 1, blocked: false }]);
    expect(rowsOf(e, 1)[0]!.replaceAll('X', '')).toBe('.');
    expect(e.board.get(0, 1)).toBe(pieceCellId('O'));
  });

  it('a shield takes the rows', () => {
    const e = game([{ id: 'garbage', everyMs: 1000 }], {}, { abilities: ['shield'] });
    tap(e, 'ability1');
    e.advanceTo(1500);
    hold(e, 'O', 0, 0);
    tap(e, 'hardDrop');
    expect(events(e, 'garbage')).toMatchObject([{ rows: 1, blocked: true }]);
    expect(e.board.stackHeight()).toBe(2);
  });

  it('a quake moves rows sideways and round the edge, and keeps every block', () => {
    const e = game([{ id: 'quake', everyMs: 3000, warnMs: 1000, rows: 2 }]);
    e.board.loadRows(['XX........', 'XXXXXXXXX.', '.XXXXXXXXX']);
    e.board.setMark(0, 1, MARK.bombCross);
    const before = e.board.filledCount();
    e.advanceTo(3000);
    const [shift] = events(e, 'rowShift');
    expect(shift!.shifts).toHaveLength(2);
    expect(e.board.filledCount()).toBe(before);
    expect(mods(e).countMark(MARK.bombCross)).toBe(1);
  });

  it('cracked blocks fall out and what stands on them follows', () => {
    const e = game([{ id: 'unstable', everyMs: 3000, warnMs: 1000, blocks: 1 }]);
    e.board.loadRows(['X.........', 'X.........']);
    e.advanceTo(2000);
    expect(mods(e).countMark(MARK.cracked)).toBe(1);
    e.advanceTo(3000);
    expect(rowsOf(e, 2)).toEqual(['..........', 'X.........']);
  });

  it('a chain reaction takes nearly full rows along, one step after the other', () => {
    const e = game([{ id: 'chainReaction' }], { lineClearDelayMs: 100 });
    e.board.loadRows(['XX........', 'XXXXXXXX..', 'XXXXXX....', 'XXXXXXXXX.', 'XX.X......']);
    // Set right into the open row, under the one above it.
    hold(e, 'I', 0, 6, 0);
    tap(e, 'hardDrop');
    e.advanceTo(e.tick + 1500);
    const clears = events(e, 'lineClear');
    expect(clears.map((c) => c.chain ?? 0)).toEqual([0, 1]);
    expect(clears[1]!.lines).toBe(2);
    expect(rowsOf(e, 3)).toEqual(['..........', 'XX........', 'XX.X......']);
  });

  it('sticky blocks fall together after a clear, as far as their shape lets them', () => {
    const e = game([{ id: 'sticky' }], { lineClearDelayMs: 100 });
    e.board.loadRows(['.XX.......', '..X.......', 'XXXXXX....', '......X...', 'X.........']);
    hold(e, 'I', 0, 6, 0);
    tap(e, 'hardDrop');
    e.advanceTo(e.tick + 800);
    // The hook came down as one and kept its shape: the gap under its left side stays.
    expect(rowsOf(e, 3)).toEqual(['..........', '.XX.......', 'X.X...X...']);
  });

  it('a piece clings to blocks beside it for a moment, then falls on', () => {
    const e = game([{ id: 'sticky', clingMs: 400 }], { gravity: { kind: 'fixed', gravity: guidelineGravity(10) } });
    e.board.loadRows(Array.from({ length: 12 }, () => 'X.........'));
    hold(e, 'O', 0, 1, 14);
    e.advanceTo(200);
    const y = e.active!.y;
    e.advanceTo(400);
    expect(e.active!.y).toBe(y);
    expect(y).toBeGreaterThan(9);
    e.advanceTo(1500);
    expect(e.active?.y ?? 0).toBeLessThan(y);
  });
});

describe('how pieces behave', () => {
  it('on slippery ground a dropped piece slides on the way it last went, and the outline shows where to', () => {
    const e = game([{ id: 'slippery', cells: 3 }]);
    hold(e, 'O', 0, 4);
    tap(e, 'moveRight');
    expect(e.resting()).toEqual({ x: 8, y: 0 });
    tap(e, 'hardDrop');
    expect(e.board.isEmpty()).toBe(true);
    e.advanceTo(e.tick + 400);
    expect(rowsOf(e, 2)).toEqual(['........XX', '........XX']);
    expect(events(e, 'slide')).toHaveLength(3);
  });

  it('without a sideways step nothing slides', () => {
    const e = game([{ id: 'slippery' }]);
    hold(e, 'O', 0, 4);
    tap(e, 'hardDrop');
    expect(rowsOf(e, 1)).toEqual(['....XX....']);
  });

  it('giant pieces stay whole and fit the well', () => {
    const e = game([{ id: 'size', size: 'giant' }], { boardWidth: 14 });
    expect(e.activeCells()).toHaveLength(16);
    for (let i = 0; i < 20; i++) tap(e, 'moveLeft');
    expect(Math.min(...e.activeCells().map((c) => c.x))).toBe(0);
    tap(e, 'hardDrop');
    expect(e.board.filledCount()).toBe(16);
  });

  it('tiny pieces have one to three cells', () => {
    const e = game([{ id: 'size', size: 'tiny' }]);
    const seen = new Set<number>();
    for (let i = 0; i < 14; i++) {
      seen.add(e.activeCells().length);
      tap(e, 'hardDrop');
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it('a piece may turn into another one on the way, and shows it before', () => {
    const e = game([{ id: 'randomizer', chance: 100 }]);
    const type = e.active!.type;
    expect(e.active!.mutateIn).toBeGreaterThanOrEqual(600);
    e.active!.mutation = 'morph';
    e.advanceTo(2500);
    const [change] = events(e, 'mutate');
    expect(change!.piece).not.toBe(type);
    expect(e.active!.type).toBe(change!.piece);
  });

  it('a reversed queue deals the piece that was shown last', () => {
    const e = game([{ id: 'reverseQueue', everyPieces: 3 }]);
    const shown = [...e.preview(5)];
    tap(e, 'hardDrop');
    expect(e.active!.type).toBe(shown[0]);
    expect(e.preview(4)).toEqual(shown.slice(1));
    tap(e, 'hardDrop');
    const before = [...e.preview(5)];
    tap(e, 'hardDrop');
    expect(events(e, 'queueTurn')).toHaveLength(1);
    expect(e.active!.type).toBe(before[4]);
  });

  it('a hidden queue, no Hold and no outline are told to the drawing, and Hold is refused', () => {
    const e = game([{ id: 'hideNext' }, { id: 'noHold' }, { id: 'noGhost' }]);
    expect(mods(e).live).toMatchObject({ hideNext: true, noHold: true, noGhost: true });
    tap(e, 'hold');
    expect(e.hold).toBeNull();
    expect(events(e, 'holdDenied')).toHaveLength(1);
  });
});

describe('two pieces at once', () => {
  const two = (): Engine => {
    const e = game([{ id: 'doubleTrouble', delayMs: 100 }]);
    e.advanceTo(300);
    return e;
  };

  it('the second comes on the other side, and Hold switches between them', () => {
    const e = two();
    expect(e.companion).not.toBeNull();
    const mine = e.active!;
    const other = e.companion!;
    expect(mine.x).toBeLessThan(5);
    expect(other.x).toBeGreaterThanOrEqual(5);
    tap(e, 'hold');
    expect(e.active).toBe(other);
    expect(e.companion).toBe(mine);
    expect(e.hold).toBeNull();
  });

  it('after a drop the player has the other piece, and a new one comes', () => {
    const e = two();
    const other = e.companion!;
    tap(e, 'hardDrop');
    expect(e.active).toBe(other);
    expect(e.stats.pieces).toBe(1);
    e.advanceTo(e.tick + 600);
    expect(e.companion).not.toBeNull();
  });

  it('a piece above the other takes it along when it is dropped', () => {
    const e = two();
    Object.assign(e.companion!, { type: 'O', rotation: 0, x: 4, y: 6 });
    hold(e, 'O', 0, 4, 12);
    tap(e, 'hardDrop');
    expect(e.stats.pieces).toBe(2);
    expect(e.board.stackHeight()).toBe(4);
    expect(e.isOver).toBe(false);
  });

  it('a drop that goes through blocks passes the other piece as well, and leaves it in the air', () => {
    const e = two();
    e.setHandling({ ...e.handling, dropThrough: true });
    e.board.loadRows(['XXXXXXXXX.', 'XXXX..XXX.', 'XXXX..XXX.']);
    const other = e.companion!;
    Object.assign(other, { type: 'O', rotation: 0, x: 4, y: 6 });
    hold(e, 'O', 0, 4, 12);
    const shadow = e.restingCells();
    expect(Math.min(...shadow.map((c) => c.y))).toBe(0);
    // The one that falls by itself has no drops of its own: it will land on top.
    expect(Math.min(...e.restingCells(other).map((c) => c.y))).toBe(3);
    tap(e, 'hardDrop');
    expect(e.stats.pieces).toBe(1);
    expect(events(e, 'lock')).toMatchObject([{ cells: shadow }]);
    expect(e.active).toBe(other);
    // Dropped on a piece with a space under it: that one lands on top, and this one on it.
    const f = two();
    f.setHandling({ ...f.handling, dropThrough: true });
    f.board.loadRows(['XXXXXXXXX.', 'XXXX..XXX.', 'XXXX..XXX.']);
    Object.assign(f.companion!, { type: 'O', rotation: 0, x: 4, y: 6 });
    hold(f, 'I', 1, 2, 12);
    tap(f, 'hardDrop');
    expect(f.stats.pieces).toBe(2);
    expect(f.stats.through).toBe(0);
    expect(f.board.stackHeight()).toBe(9);
  });

  it('the bot can hold out for a hundred pieces', () => {
    const e = game([{ id: 'doubleTrouble' }], { gravity: { kind: 'guideline' } });
    expect(playWithBot(e, 100, 700).pieces).toBe(100);
  });
});

describe('perfect clear', () => {
  it('has a solution for every puzzle', () => {
    expect(PUZZLES.length).toBeGreaterThan(100);
    for (const p of PUZZLES) expect(solvePuzzle(p).length, `${p.rows.join('/')} ${p.pieces.join('')}`).toBe(1);
  });

  it('counts a solved puzzle and brings the next one', () => {
    const e = game([{ id: 'clock', startMs: 60_000, maxMs: 90_000 }, { id: 'perfectClear', gainMs: 10_000 }]);
    for (let round = 1; round <= 3; round++) {
      const pieces = [e.active!.type, ...e.preview(20)];
      const height = e.board.stackHeight();
      const rows = Array.from({ length: height }, (_, i) => Array.from({ length: 10 }, (_, x) => (e.board.get(x, height - 1 - i) === 0 ? '.' : 'X')).join(''));
      const [way] = solvePuzzle({ rows, pieces });
      expect(way, rows.join('/')).toBeDefined();
      for (const drop of way!) {
        Object.assign(e.active!, { rotation: drop.rotation, x: drop.x });
        tap(e, 'hardDrop');
        if (!e.active) e.advanceTo(e.tick + 400);
      }
      const all = e.drainEvents();
      expect(all.filter((ev) => ev.type === 'bonus')).toMatchObject([{ id: 'puzzle', value: round }]);
      expect(all.filter((ev) => ev.type === 'clock')).toHaveLength(1);
    }
  });

  it('starts a puzzle again when its pieces are used up', () => {
    const e = game([{ id: 'perfectClear' }]);
    const before = rowsOf(e);
    const n = 1 + e.preview(20).length;
    for (let i = 0; i < n; i++) {
      hold(e, e.active!.type, 0, 0, 12);
      tap(e, 'hardDrop');
    }
    e.advanceTo(e.tick + 600);
    expect(rowsOf(e)).toEqual(before);
    expect(e.preview(20)).toHaveLength(n - 1);
  });
});

describe('objectives', () => {
  it('are counted, rewarded and followed by the next', () => {
    const e = game([{ id: 'objectives', set: 'ladder', lives: 3 }]);
    for (let i = 0; i < 4; i++) {
      e.board.clear();
      e.board.loadRows(['XXXXXX....']);
      hold(e, 'I', 0, 6);
      tap(e, 'hardDrop');
    }
    const all = e.drainEvents();
    expect(all.filter((ev) => ev.type === 'objective').map((ev) => (ev as Of<'objective'>).state)).toEqual(['done', 'new']);
    expect(mods(e).status().objective).toMatchObject({ index: 1, of: 15, progress: 0 });
  });

  it('cost a chance when their pieces run out', () => {
    const e = game([{ id: 'objectives', set: 'ladder', lives: 1 }], { topOut: 'clearBoard' });
    for (let i = 0; i < 20; i++) {
      e.board.clear();
      tap(e, 'hardDrop');
    }
    expect(e.gameOverReason).toBe('misses');
  });

  it('give time back in modes with a clock', () => {
    const e = game([{ id: 'clock', startMs: 60_000 }, { id: 'objectives', set: 'attack' }], { gravity: { kind: 'guideline' } });
    const { events: all } = playWithBot(e, 200, 600);
    expect(all.filter((ev) => ev.type === 'clock').length).toBeGreaterThan(2);
  });
});

describe('mystery', () => {
  it('brings one surprise after another, each for a limited time, none twice before all had their turn', () => {
    const e = game([{ id: 'mystery', everyPieces: 3, ms: 3000 }], { gravity: { kind: 'guideline' }, topOut: 'clearBoard' });
    const { events: all } = playWithBot(e, 90, 700);
    const starts = all.filter((ev): ev is Of<'modStart'> => ev.type === 'modStart');
    const ends = all.filter((ev) => ev.type === 'modEnd');
    expect(starts.length).toBeGreaterThan(10);
    expect(starts.length - ends.length).toBeLessThanOrEqual(1);
    expect(new Set(starts.slice(0, 15).map((s) => s.id)).size).toBeGreaterThan(12);
  });

  it.each([[4, 8], [5, 20], [6, 24], [7, 12], [8, 13], [8, 14], [10, 20]] as const)('deals nothing that has no room in a well of %i by %i', (width, rows) => {
    const seen = new Set<string>();
    for (const type of ['I', 'T', 'O'] as const) {
      const e = game([{ id: 'mystery', everyPieces: 1, ms: 300 }], { boardWidth: width, visibleRows: rows, spawnRow: rows, randomizer: { kind: 'drill', pieces: [type] } });
      for (let i = 0; i < 80; i++) {
        // In an empty well only a piece that does not fit in at all can end the game.
        e.board.clear();
        tap(e, 'hardDrop');
        e.advanceTo(e.tick + 500);
        expect(e.isOver, `${type}, piece ${i}`).toBe(false);
        for (const c of e.activeCells()) expect(c.x >= 0 && c.x < width).toBe(true);
        for (const ev of events(e, 'modStart')) seen.add(ev.spec.id === 'size' ? `${ev.spec.size}` : ev.id);
      }
    }
    expect(seen.has('giant')).toBe(width >= 8 && rows >= 14);
    expect(seen.has('doubleTrouble')).toBe(width >= 8);
    expect(seen.has('tiny')).toBe(true);
  });

  it('leaves nothing behind: the well stands upright again after an upside-down surprise', () => {
    const e = game([]);
    const m = mods(e);
    m.run({ id: 'upsideDown' }, 1000, true);
    m.run({ id: 'gravityFlip', everyMs: 0 }, 1500, true);
    expect(m.turned).toBe(false);
    e.advanceTo(1200);
    expect(m.turned).toBe(true);
    e.advanceTo(1600);
    expect(m.turned).toBe(false);
  });
});

describe('modifiers that take turns', () => {
  it('only so many act at a time, and all of them get their turn', () => {
    const list: ModSpec[] = [{ id: 'invisible' }, { id: 'darkness' }, { id: 'slippery' }, { id: 'jelly' }];
    const e = game(list, {}, { atOnce: 2 });
    const seen = new Set<string>();
    for (let t = 1000; t < 100_000; t += 1000) {
      e.advanceTo(t);
      const acting = mods(e).status().acting.map((a) => a.spec.id);
      expect(acting).toHaveLength(2);
      for (const id of acting) seen.add(id);
    }
    expect(seen.size).toBe(4);
  });
});

describe('power-ups', () => {
  it('need energy, which clears bring, and time between two uses', () => {
    const e = game([], {}, { abilities: ['lineCleaner'] });
    e.board.loadRows(['XXXXX.....', 'XXXX......']);
    tap(e, 'ability1');
    expect(rowsOf(e, 2)).toEqual(['..........', 'XXXX......']);
    expect(mods(e).status().energy!.value).toBe(ENERGY_START - ABILITIES.lineCleaner.cost);
    tap(e, 'ability1');
    expect(events(e, 'ability').map((a) => a.state)).toEqual(['used', 'denied']);
    for (let i = 0; i < 8; i++) {
      e.board.clear();
      e.board.loadRows(['XXXXXX....', 'XXXXXX....', 'XXXXXX....']);
      hold(e, 'I', 0, 6);
      tap(e, 'hardDrop');
    }
    expect(mods(e).status().energy!.value).toBeGreaterThan(ABILITIES.lineCleaner.cost);
    expect(mods(e).status().energy!.slots[0]!.ready).toBe(false);
    e.advanceTo(e.tick + ABILITIES.lineCleaner.cooldownMs);
    expect(mods(e).status().energy!.slots[0]!.ready).toBe(true);
    expect(events(e, 'ability').filter((a) => a.state === 'ready')).toHaveLength(1);
  });

  it('the bomb takes the place of the piece, clears five by five, and the piece comes back', () => {
    const e = game([], {}, { abilities: ['bomb'] });
    e.board.loadRows(Array.from({ length: 6 }, () => 'XXXXXXXXX.'));
    const type = e.active!.type;
    mods(e).abilities!.charge({ lines: 4, spin: 'none', perfect: false });
    tap(e, 'ability1');
    expect(e.activeCells()).toHaveLength(1);
    tap(e, 'hardDrop');
    const [boom] = events(e, 'explosion');
    expect(boom!.kind).toBe('big');
    expect(e.board.filledCount()).toBeLessThanOrEqual(54 - 10);
    expect(e.active!.type).toBe(type);
  });

  it('freeze stops falling, locking and clocks; slow motion slows them', () => {
    const e = game([{ id: 'clock', startMs: 60_000 }], { gravity: { kind: 'guideline' }, startLevel: 8 }, { abilities: ['freeze', 'slow'] });
    mods(e).abilities!.charge({ lines: 4, spin: 'none', perfect: true });
    const gravity = e.currentGravity;
    tap(e, 'ability1');
    const y = e.active!.y;
    e.advanceTo(ABILITIES.freeze.ms - 10);
    expect(e.active!.y).toBe(y);
    expect(mods(e).clock!.left).toBe(60_000);
    e.advanceTo(ABILITIES.freeze.ms + 10);
    tap(e, 'ability2');
    expect(e.currentGravity).toBe(Math.floor(gravity * 0.3));
  });

  it('reversed gravity lets the piece climb back', () => {
    const e = game([], {}, { abilities: ['gravity'] });
    e.active!.y = 4;
    tap(e, 'ability1');
    e.advanceTo(1000);
    expect(e.active!.y).toBeGreaterThan(12);
  });

  it('clear screen also takes what sticks out over the top edge', () => {
    const e = game([], {}, { abilities: ['clearScreen'] });
    e.board.loadRows(Array.from({ length: 22 }, () => 'XX........'));
    Object.assign(mods(e).abilities!, { energy: 100 });
    expect(e.board.stackHeight()).toBe(22);
    tap(e, 'ability1');
    expect(e.board.stackHeight()).toBe(0);
    expect(events(e, 'cellsRemoved')[0]!.cells).toHaveLength(44);
  });

  it('shuffle brings another piece first, and clear screen empties the well', () => {
    const e = game([], {}, { abilities: ['shuffle', 'clearScreen'] });
    const first = e.preview(1)[0];
    tap(e, 'ability1');
    expect(e.preview(1)[0]).not.toBe(first);
    for (let i = 0; i < 6; i++) mods(e).abilities!.charge({ lines: 4, spin: 'none', perfect: false });
    e.board.loadRows(['XXXX......']);
    tap(e, 'ability2');
    expect(e.board.isEmpty()).toBe(true);
  });

  it('double points count double, soft drops included', () => {
    const e = game([], {}, { abilities: ['double'] });
    mods(e).abilities!.charge({ lines: 4, spin: 'none', perfect: false });
    tap(e, 'ability1');
    e.board.loadRows(['XXXXXX....']);
    hold(e, 'I', 0, 6, 10);
    const before = e.score;
    tap(e, 'hardDrop');
    // Twelve rows down, a single and the well emptied by it.
    expect(e.score - before).toBe(2 * (2 * 12 + 100 + 800));
  });

  it('are not there without a loadout', () => {
    const e = game([]);
    tap(e, 'ability1');
    expect(mods(e).status().energy).toBeNull();
  });
});

describe('putting modifiers together', () => {
  it('keeps the order, and newer numbers win', () => {
    const merged = mergeMods({ list: [{ id: 'clock', startMs: 1 }, { id: 'jelly' }] }, undefined, { list: [{ id: 'clock', maxMs: 5 }], controls: 'board' });
    expect(merged).toEqual({ list: [{ id: 'clock', startMs: 1, maxMs: 5 }, { id: 'jelly' }], controls: 'board' });
    expect(mergeMods(undefined, undefined)).toBeUndefined();
  });
});

describe('what a player is shown', () => {
  it('as many next pieces as they want, but a whole puzzle and a queue that turns round', () => {
    const plain = new Engine({ rules: makeRules({}), seed: 1 });
    plain.start();
    expect(nextShown(plain, 1)).toBe(1);
    expect(nextShown(plain, 4)).toBe(4);
    expect(nextShown(game([{ id: 'reverseQueue' }]), 1)).toBe(REVERSED_WINDOW);
    expect(nextShown(game([{ id: 'hideNext' }]), 3)).toBe(0);
    expect(nextShown(game([{ id: 'perfectClear' }]), 1)).toBeGreaterThan(3);
  });

  it('walls that belong to a mode are no danger', () => {
    const e = game([{ id: 'comboWell' }]);
    expect(e.board.stackHeight()).toBeGreaterThan(12);
    expect(e.dangerHeight).toBeLessThan(6);
    const plain = game([]);
    plain.board.loadRows(['X.........', 'X.........', 'X.........']);
    expect(plain.dangerHeight).toBe(3);
  });
});
