import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTE } from '../../config/palette';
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
