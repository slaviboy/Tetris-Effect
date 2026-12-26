import { describe, expect, it } from 'vitest';
import { LakeRings, RINGS, ringAt } from './stillLake';
import { hourColors } from './relief';

describe('rings on a lake', () => {
  it('run out from where it was touched, and get weaker on the way', () => {
    const crest = (age: number): number => {
      let best = 0;
      for (let d = 0; d < 80; d += 0.25) if (ringAt(d, age) > ringAt(best, age)) best = d;
      return best;
    };
    expect(crest(1)).toBeGreaterThan(5);
    expect(crest(3)).toBeGreaterThan(crest(1) + 12);
    expect(ringAt(crest(3), 3)).toBeLessThan(ringAt(crest(1), 1) * 0.6);
    expect(ringAt(crest(RINGS.life), RINGS.life)).toBeLessThan(0.07);
    expect(ringAt(4, -0.5)).toBe(0);
  });

  it('are larger and faster on a lake that is seen from high above, and as hard', () => {
    for (const [d, age] of [[4, 0.5], [20, 2], [33, 4]] as const) expect(ringAt(d * 6, age, 0.7, 6)).toBeCloseTo(ringAt(d, age, 0.7), 9);
    expect(new LakeRings(6).size).toBe(6);
    expect(new LakeRings().size).toBe(1);
  });

  it('takes the place of its oldest when there are too many', () => {
    const rings = new LakeRings();
    for (let i = 0; i <= RINGS.most; i++) {
      rings.step(0.5);
      rings.send(i, -i, 1);
    }
    const xs = rings.values.map((v) => v.x).sort((a, b) => a - b);
    expect(xs).toEqual(Array.from({ length: RINGS.most }, (_, i) => i + 1));
    expect(Math.max(...rings.values.map((v) => v.z))).toBeCloseTo(0.5 * (RINGS.most + 1), 6);
  });
});

describe('the colours of the hours', () => {
  const light = hourColors({ sky: ['#000000', '#808080', '#ffffff'] }, [0, 0.4, 1], { sky: [1, 1, 2] });
  const at = (day: number): number => {
    light.set(day);
    return light.color.sky.value.x;
  };

  it('are the table at its hours, and run evenly between them', () => {
    expect(at(0)).toBe(0);
    expect(at(0.4)).toBeCloseTo(0.2159, 3);
    expect(at(1)).toBeCloseTo(2, 6);
    let before = at(0);
    for (let d = 0; d <= 1.0001; d += 0.02) {
      const now = at(d);
      expect(now).toBeGreaterThanOrEqual(before - 1e-9);
      expect(now - before).toBeLessThan(0.12);
      before = now;
    }
  });

  it('hold before the first and after the last', () => {
    expect(at(-3)).toBe(at(0));
    expect(at(7)).toBe(at(1));
  });
});
