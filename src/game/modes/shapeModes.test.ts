import { describe, expect, it } from 'vitest';
import { CELL_HEIGHT, boxOf } from '../grid/lattice';
import { gravityForLevel, guidelineGravity, makeRules } from '../rules/rules';
import { buildModeRules, getMode, highScoreKey, variantLabel } from './modes';

describe('the modes with other blocks than squares', () => {
  const triangles = getMode('triangles');

  it('begin Triangles with the easier pieces, and keep the first ones as a choice', () => {
    expect(triangles.variants.map((v) => v.id)).toEqual(['strips', 'standard']);
    expect(triangles.defaultVariant).toBe('strips');
    const easy = buildModeRules('triangles', 'strips');
    expect(easy).toMatchObject({ grid: 'triangle', pieceSet: 'strips', boardWidth: 12, visibleRows: 13 });
    expect(variantLabel(triangles, 'strips+length.short')).toBe('Short pieces · 30 lines');
  });

  it('play the games from before there were easier pieces by the rules they had, in tables of their own', () => {
    const first = buildModeRules('triangles', 'standard', { rotation180: false });
    expect(first).toEqual(makeRules({ grid: 'triangle', lineClearDelayMs: 220, maxLevel: 15, boardWidth: 16, visibleRows: 14, spawnRow: 14, linesPerLevel: 8, startLevel: 1, goal: { kind: 'lines', lines: 75 } }));
    expect(first.pieceSet).toBeUndefined();
    expect(highScoreKey('triangles', 'standard')).not.toBe(highScoreKey('triangles', 'strips'));
  });

  it('let pieces fall as fast on the screen as squares do, although rows are higher', () => {
    const rules = buildModeRules('triangles', 'strips');
    // How high a row is on a screen that has room for twenty squares.
    const row = 20 / boxOf('triangle', rules.boardWidth, rules.visibleRows).height;
    expect(row).toBeGreaterThan(CELL_HEIGHT.triangle);
    for (let level = 1; level <= 15; level++) expect((gravityForLevel(rules, level) * row) / guidelineGravity(level), `level ${level}`).toBeCloseTo(1, 1);
    // Every other game is as fast as ever.
    for (const mode of ['marathon', 'hexagons'] as const) expect(gravityForLevel(buildModeRules(mode, getMode(mode).defaultVariant), 7), mode).toBe(guidelineGravity(7));
    expect(gravityForLevel(buildModeRules('triangles', 'standard'), 7)).toBe(guidelineGravity(7));
  });

  it('always have the key for half a turn', () => {
    for (const mode of ['hexagons', 'triangles'] as const) for (const { id } of getMode(mode).variants) expect(buildModeRules(mode, id).rotation180, `${mode} ${id}`).toBe(true);
  });
});
