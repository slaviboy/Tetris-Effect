import { describe, expect, it } from 'vitest';
import { CELL_HEIGHT, boxOf } from '../grid/lattice';
import { gridOf } from '../grid/grid';
import { gravityForLevel, guidelineGravity } from '../rules/rules';
import { buildModeRules, getMode, highScoreKey, variantLabel } from './modes';

describe('the modes with other blocks than squares', () => {
  const triangles = getMode('triangles');

  it('begin Triangles with the easier pieces, and keep the long ones as a choice', () => {
    expect(triangles.variants.map((v) => v.id)).toEqual(['short', 'long']);
    expect(triangles.defaultVariant).toBe('short');
    // The well is the same: a line of four pairs, <><><><>.
    for (const id of ['short', 'long']) expect(buildModeRules('triangles', id)).toMatchObject({ grid: 'triangle', pieceSet: id, boardWidth: 8, visibleRows: 28, spawnRow: 28, goal: { kind: 'lines', lines: 100 } });
    expect(variantLabel(triangles, 'long+length.short')).toBe('Long pieces · 40 lines');
  });

  it('keep the games of the first day, when a row of triangles was twice as high, in tables of their own', () => {
    for (const id of ['standard', 'strips']) {
      expect(triangles.variants.map((v) => v.id)).not.toContain(id);
      expect(['short', 'long'].map((v) => highScoreKey('triangles', v))).not.toContain(highScoreKey('triangles', id));
    }
  });

  it('let pieces fall about as fast on the screen as squares do, although they fall by more at a time', () => {
    const rules = buildModeRules('triangles', 'short');
    // How far a piece falls at a time, on a screen that has room for twenty squares.
    const step = 20 / boxOf('triangle', rules.boardWidth, rules.visibleRows).height;
    expect(step).toBeCloseTo(CELL_HEIGHT.triangle, 1);
    for (let level = 1; level <= 15; level++) {
      const pace = (gravityForLevel(rules, level) * step) / guidelineGravity(level);
      expect(pace, `level ${level}`).toBeGreaterThan(0.9);
      expect(pace, `level ${level}`).toBeLessThan(1);
    }
    // Every other game is as fast as ever.
    for (const mode of ['marathon', 'hexagons'] as const) expect(gravityForLevel(buildModeRules(mode, getMode(mode).defaultVariant), 7), mode).toBe(guidelineGravity(7));
  });

  it('take about as many pieces for a line as squares do', () => {
    const pieces = (mode: 'marathon' | 'hexagons' | 'triangles'): number => {
      const { boardWidth, grid, pieceSet } = buildModeRules(mode, getMode(mode).defaultVariant);
      return boardWidth / gridOf(grid, pieceSet).blocks;
    };
    for (const mode of ['hexagons', 'triangles'] as const) expect(Math.abs(pieces(mode) - pieces('marathon')), mode).toBeLessThan(0.6);
  });

  it('always have the key for half a turn', () => {
    for (const mode of ['hexagons', 'triangles'] as const) for (const { id } of getMode(mode).variants) expect(buildModeRules(mode, id).rotation180, `${mode} ${id}`).toBe(true);
  });
});
