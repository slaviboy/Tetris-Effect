import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three/webgpu';
import { DEFAULT_PALETTE } from '../../config/palette';
import { Engine } from '../../game/core/engine';
import { buildModeRules, getMode } from '../../game/modes/modes';
import { resolveBlockPreset } from '../materials/blockPresets';
import { BoardView, FALLING_LIGHT, PREVIEW_LIGHT, clearHold, clearSettle } from './BoardView';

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
