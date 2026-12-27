import { describe, expect, it } from 'vitest';
import { MODE_IDS } from '../../game/modes/modes';
import { EMBLEMS, isTone } from './emblems';

describe('the signs of the modes', () => {
  it('every mode has one, of its own', () => {
    for (const id of MODE_IDS) expect(EMBLEMS[id], id).toBeDefined();
    expect(new Set(MODE_IDS.map((id) => JSON.stringify(EMBLEMS[id]))).size).toBe(MODE_IDS.length);
  });

  it('is laid out in even rows of blocks that have a colour', () => {
    for (const id of MODE_IDS) {
      const { rows } = EMBLEMS[id];
      expect(new Set(rows.map((r) => r.length)).size, id).toBe(1);
      expect(rows.length, id).toBeLessThanOrEqual(6);
      for (const letter of rows.join('')) expect(letter === '.' || isTone(letter), `${id} "${letter}"`).toBe(true);
    }
  });
});
