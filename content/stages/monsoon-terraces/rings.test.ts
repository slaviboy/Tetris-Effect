import { describe, expect, it } from 'vitest';
import { cellOf, inCell, RING, RING_LAYERS, ringAt } from './rings';
import stage from './stage.json';

const land = stage.environment.layers.find((l) => l.type === 'monsoonLand')!.params as unknown as { water: { rings: { apart: number; reach: number; life: number } } };
const rules = land.water.rings;

describe('single drops on the water', () => {
  it('fall in at most their share of the cells in the hardest rain, fewer in less, and none without', () => {
    for (const layer of RING_LAYERS) {
      const share = (rain: number): number => {
        let falls = 0;
        for (let ix = 0; ix < 60; ix++) for (let iz = 0; iz < 60; iz++) if (ringAt(rules, layer, ix, iz, 41.7, rain).falls) falls++;
        return falls / 3600;
      };
      expect(share(1)).toBeCloseTo(RING.share, 1);
      expect(share(0.3)).toBeCloseTo(RING.share * 0.3, 1);
      expect(share(0)).toBe(0);
    }
  });

  it('come one a turn, each turn somewhere else, and the same at the same moment', () => {
    for (const layer of RING_LAYERS) {
      const seen = new Set<string>();
      let turn = -1;
      let wraps = 0;
      const turnLasts = rules.life * layer.pace;
      for (let t = 0; t < turnLasts * 10; t += 1 / 60) {
        const now = ringAt(rules, layer, 7, -3, 100 + t, 1);
        expect(ringAt(rules, layer, 7, -3, 100 + t, 1)).toEqual(now);
        if (now.turn < turn) wraps++;
        turn = now.turn;
        seen.add(`${now.u.toFixed(5)},${now.v.toFixed(5)}`);
      }
      expect(wraps).toBeGreaterThanOrEqual(9);
      expect(seen.size).toBeGreaterThanOrEqual(10);
    }
  });

  it('have faded before their rings reach the edge of the cell', () => {
    for (const layer of RING_LAYERS) {
      // The least room a drop can have: from the farthest it falls from the middle to the border.
      const room = rules.apart * layer.size * (0.5 - RING.wander / 2);
      let most = 0;
      // The ring as water.ts draws it: how high it stands at the border at each moment of its turn.
      for (let u = 0; u < 1; u += 0.01) most = Math.max(most, Math.pow(1 - u, 1.6) * Math.exp(-(((room - u * rules.reach * layer.size) / 0.13) ** 2)));
      expect(most).toBeLessThan(0.05);
    }
  });

  it('are found again in the cell they fell in, on every step', () => {
    for (const layer of RING_LAYERS)
      for (const level of [0, 13, 44]) {
        const c = cellOf(rules, layer, 41.3, -52.8, level);
        const a = inCell(rules, layer, c.ix, c.iz, level, 0, 0);
        const b = inCell(rules, layer, c.ix, c.iz, level, 1, 1);
        expect(a.x).toBeLessThanOrEqual(41.3);
        expect(b.x).toBeGreaterThan(41.3);
        expect(a.z).toBeLessThanOrEqual(-52.8);
        expect(b.z).toBeGreaterThan(-52.8);
        expect(cellOf(rules, layer, (a.x + b.x) / 2, (a.z + b.z) / 2, level)).toEqual(c);
      }
  });
});
