import { describe, expect, it } from 'vitest';
import { setMod } from './setMod';

describe('the strength of a modifier', () => {
  it('is taken at once, and the others keep their places', () => {
    const jelly = { id: 'jelly', strength: 1 } as const;
    const both = setMod([jelly], 'bombs', 2);
    expect(both).toEqual([jelly, { id: 'bombs', strength: 2 }]);
    expect(setMod(both, 'jelly', 0)).toEqual([{ id: 'jelly', strength: 0 }, { id: 'bombs', strength: 2 }]);
    expect(setMod(both, 'jelly', null)).toEqual([{ id: 'bombs', strength: 2 }]);
    expect(setMod([jelly], 'bombs', null)).toEqual([jelly]);
  });
});
