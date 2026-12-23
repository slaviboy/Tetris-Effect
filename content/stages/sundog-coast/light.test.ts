import { describe, expect, it } from 'vitest';
import type { Color } from 'three/webgpu';
import { AMOUNTS, COLOURS, DayPalette, PALETTE } from './light';

const palette = new DayPalette(PALETTE);
const luminance = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/** The colours and amounts at one daylight, copied. */
function at(daylight: number): { colours: Record<(typeof COLOURS)[number], Color>; amounts: Record<(typeof AMOUNTS)[number], number> } {
  palette.set(daylight);
  return {
    colours: Object.fromEntries(COLOURS.map((c) => [c, palette.colours[c].clone()])) as Record<(typeof COLOURS)[number], Color>,
    amounts: { ...palette.amounts },
  };
}

describe('moonlight and sunlight', () => {
  const night = at(0);
  const day = at(1);

  it('are blue and rose: the light, the lit snow and the horizon turn warm, the shade stays blue', () => {
    for (const c of ['light', 'lit', 'horizon', 'smoke'] as const) {
      expect(night.colours[c].b).toBeGreaterThan(night.colours[c].r);
      expect(day.colours[c].r).toBeGreaterThan(day.colours[c].b);
    }
    for (const k of [night, day]) {
      expect(k.colours.shade.b).toBeGreaterThan(k.colours.shade.r * 1.8);
      expect(k.colours.zenith.b).toBeGreaterThan(k.colours.zenith.r * 2);
    }
  });

  it('are a night with stars and a dim aurora, and a brighter day with neither', () => {
    expect(night.amounts.stars).toBe(1);
    expect(night.amounts.aurora).toBe(1);
    expect(day.amounts.stars).toBe(0);
    expect(day.amounts.aurora).toBe(0);
    expect(luminance(day.colours.lit)).toBeGreaterThan(luminance(night.colours.lit) * 1.5);
    expect(luminance(day.colours.horizon)).toBeGreaterThan(luminance(night.colours.horizon) * 3);
    // By moonlight the eye sees little colour in the arcs.
    expect(night.amounts.colour).toBeLessThan(0.5);
    expect(day.amounts.colour).toBe(1);
  });

  it('light the snow well above its own shade and leave open water nearly black', () => {
    for (let d = 0; d <= 1; d += 0.1) {
      const { colours } = at(d);
      expect(luminance(colours.lit)).toBeGreaterThan(luminance(colours.shade) * 3);
      expect(luminance(colours.water)).toBeLessThan(luminance(colours.shade) * 0.25);
    }
  });

  it('pass from one to the other without a step', () => {
    let before = at(0);
    for (let d = 0.004; d <= 1; d += 0.004) {
      const now = at(d);
      for (const c of COLOURS) for (const k of ['r', 'g', 'b'] as const) expect(Math.abs(now.colours[c][k] - before.colours[c][k])).toBeLessThan(0.012);
      for (const a of AMOUNTS) expect(Math.abs(now.amounts[a] - before.amounts[a])).toBeLessThan(0.012);
      before = now;
    }
  });

  it('hold still outside the run and take their keys in any order', () => {
    expect(at(-1).colours.lit.getHexString()).toBe(at(0).colours.lit.getHexString());
    expect(at(2).colours.lit.getHexString()).toBe(at(1).colours.lit.getHexString());
    const mixed = new DayPalette([...PALETTE].reverse()).set(0.4);
    expect(mixed.colours.lit.getHexString()).toBe(at(0.4).colours.lit.getHexString());
  });
});
