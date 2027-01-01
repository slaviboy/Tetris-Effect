import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three/webgpu';
import { DEFAULT_PALETTE } from '../../config/palette';
import { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { CELL_HEIGHT } from '../../game/grid/lattice';
import { buildModeRules, getMode } from '../../game/modes/modes';
import { resolveBlockPreset } from '../materials/blockPresets';
import { BoardView, FALLING_LIGHT, PREVIEW_LIGHT, clearHold, clearSettle } from './BoardView';
import { getWell } from './well';

describe('board view', () => {
  it('draws the well as a line of light around blocks that hold light, and as rails around the others', () => {
    const board = new BoardView({ palette: DEFAULT_PALETTE, preset: resolveBlockPreset('prism') });
    expect(board.wellStyle).toBe('rails');
    board.setPreset(resolveBlockPreset('litGlass'));
    expect(board.wellStyle).toBe('light');
    // Moving Sands keeps its own blocks and its rails.
    board.setPreset(resolveBlockPreset('desertSandstone'));
    expect(board.wellStyle).toBe('rails');
    board.dispose();
  });

  it('gives the well the edge its cells have, and takes it back with the next game of squares', () => {
    const board = new BoardView({ palette: DEFAULT_PALETTE, preset: resolveBlockPreset('litGlass') });
    const parts = board as unknown as { frameMeshes: Mesh[]; lineMeshes: Mesh[]; shapeRail: Mesh; shapeLine: Mesh; plateMesh: Mesh; settled: { handle: { grid: string } } };
    const shown = (): string[] =>
      [['rails', parts.frameMeshes[0]], ['lines', parts.lineMeshes[0]], ['shape rail', parts.shapeRail], ['shape line', parts.shapeLine]].filter(([, m]) => (m as Mesh).visible).map(([name]) => name as string);
    const play = (mode: 'marathon' | 'hexagons' | 'triangles'): void => {
      const engine = new Engine({ rules: buildModeRules(mode, getMode(mode).defaultVariant), seed: 3 });
      engine.start();
      board.sync(engine, [], 1);
    };
    play('marathon');
    expect([shown(), board.wellStyle, parts.settled.handle.grid]).toEqual([['lines'], 'light', 'square']);
    const square = parts.plateMesh.material;
    play('hexagons');
    expect([shown(), board.wellStyle, parts.settled.handle.grid]).toEqual([['shape line'], 'light', 'hexagon']);
    const honeycomb = parts.shapeLine.geometry;
    expect(parts.plateMesh.material).not.toBe(square);
    play('triangles');
    expect([shown(), parts.settled.handle.grid]).toEqual([['shape line'], 'triangle']);
    expect(parts.shapeLine.geometry).not.toBe(honeycomb);
    // Blocks that do not hold light stand between rails in every shape.
    board.setPreset(resolveBlockPreset('desertSandstone'));
    expect([shown(), parts.settled.handle.grid]).toEqual([['shape rail'], 'triangle']);
    play('marathon');
    expect([shown(), parts.settled.handle.grid]).toEqual([['rails'], 'square']);
    expect(parts.plateMesh.material).toBe(square);
    expect(parts.plateMesh.scale.toArray()).toEqual([10, 20, 1]);
    board.dispose();
  });

  it('folds the floor of Triangles over when a row goes, after the cleared blocks have stood', () => {
    const board = new BoardView({ palette: DEFAULT_PALETTE, preset: resolveBlockPreset('litGlass') });
    const parts = board as unknown as { shapeLine: Mesh; plateMesh: Mesh; plate: { u: { fold: { value: number } } } };
    const engine = new Engine({ rules: buildModeRules('triangles', getMode('triangles').defaultVariant), seed: 3 });
    engine.start();
    /** How high the floor is at the left wall and beside it, and what the lines on the glass go by. */
    const floor = (): readonly number[] => {
      const at = parts.plateMesh.geometry.getAttribute('position');
      return [at.getY(0), at.getY(2), parts.plate.u.fold.value].map((v) => Math.round(v * 100) / 100);
    };
    board.sync(engine, engine.drainEvents(), 1);
    const high = floor();
    expect([high[0]! - high[1]!, high[2]]).toEqual([expect.closeTo(CELL_HEIGHT.triangle / 2, 1), 0]);
    const line = parts.shapeLine.geometry;
    engine.board.clearRows([3]);
    board.sync(engine, [{ type: 'lineClear', tick: 1, rows: [3], lines: 1, clearedCells: [] } as unknown as GameEvent], 2);
    expect(getWell().fold).toBe(1);
    const settle = clearSettle(engine.rules.lineClearDelayMs);
    board.sync(engine, [], 2 + settle - 0.01);
    expect(floor()).toEqual(high);
    board.sync(engine, [], 2 + settle + 0.03);
    const [wall, beside, lines] = floor() as [number, number, number];
    expect(lines).toBeGreaterThan(0.3);
    expect(lines).toBeLessThan(1);
    expect(wall - beside).toBeLessThan(high[0]! - high[1]!);
    board.sync(engine, [], 2 + settle + 0.2);
    expect(floor()).toEqual([high[1], high[0], 1]);
    // It is the same mesh all the time.
    expect(parts.shapeLine.geometry).toBe(line);
    // What is undone is as it was at once.
    engine.board.clearRows([3]);
    board.sync(engine, [], 3);
    expect(floor()).toEqual(high);
    // And a new game begins with its own.
    engine.board.clearRows([3]);
    board.sync(engine, [], 4);
    const next = new Engine({ rules: buildModeRules('triangles', getMode('triangles').defaultVariant), seed: 4 });
    next.start();
    board.sync(next, [], 5);
    expect([getWell().fold, floor()]).toEqual([0, high]);
    board.sync(new Engine({ rules: buildModeRules('marathon', getMode('marathon').defaultVariant), seed: 4 }), [], 6);
    board.dispose();
  });

  it('keeps the falling piece and the previews short of full: the landing is the bright moment', () => {
    expect(FALLING_LIGHT).toBeGreaterThan(0.2);
    expect(FALLING_LIGHT).toBeLessThan(0.6);
    expect(PREVIEW_LIGHT).toBeLessThan(FALLING_LIGHT);
    expect(PREVIEW_LIGHT).toBeGreaterThan(0);
  });

  it('lets cleared rows stand inside the mode clear delay', () => {
    expect(clearHold(250)).toBeLessThanOrEqual(0.2);
    expect(clearSettle(250)).toBeGreaterThan(clearHold(250));
    expect(clearSettle(250)).toBeLessThan(0.25);
    expect(clearHold(0)).toBeGreaterThan(0);
  });
});
