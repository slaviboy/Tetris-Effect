import { describe, expect, it } from 'vitest';
import css from '../ui/styles/app.css?raw';
import { COLOR_SETS, colorVars, getColorSet } from './colorSets';

/** How well two colours can be told apart as text and ground (WCAG, 1 to 21). */
function contrast(a: string, b: string): number {
  const light = (hex: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
const distance = (a: string, b: string): number => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

describe('colour sets', () => {
  it('have ids and names of their own, and plain colours', () => {
    expect(new Set(COLOR_SETS.map((s) => s.id)).size).toBe(COLOR_SETS.length);
    expect(new Set(COLOR_SETS.map((s) => s.name)).size).toBe(COLOR_SETS.length);
    for (const s of COLOR_SETS) for (const c of [s.night, s.deep, s.light, s.haze, s.dim, s.select, ...s.strip, ...(s.danger ? [s.danger] : [])]) expect(c, s.id).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('can be read: every text on the ground, and the ground’s colour on what is chosen', () => {
    for (const s of COLOR_SETS) {
      const vars = colorVars(s);
      for (const ground of [s.night, s.deep]) {
        expect(contrast(s.light, ground), `${s.id}: text`).toBeGreaterThan(14);
        expect(contrast(vars['--mist']!, ground), `${s.id}: mist`).toBeGreaterThan(9);
        expect(contrast(vars['--mist-dim']!, ground), `${s.id}: mist, dim`).toBeGreaterThan(7);
        expect(contrast(s.haze, ground), `${s.id}: haze`).toBeGreaterThan(6.5);
        expect(contrast(s.dim, ground), `${s.id}: dim`).toBeGreaterThan(3.5);
        expect(contrast(s.select, ground), `${s.id}: what is chosen`).toBeGreaterThan(8);
        expect(contrast(vars['--rose']!, ground), `${s.id}: what warns`).toBeGreaterThan(5);
      }
    }
  });

  it('keep what warns apart from what is chosen', () => {
    for (const s of COLOR_SETS) expect(distance(colorVars(s)['--rose']!, s.select), s.id).toBeGreaterThan(70);
  });

  it('begin with the one the style sheet has', () => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
    for (const [name, value] of Object.entries(colorVars(getColorSet('night')))) expect(root, name).toContain(`${name}: ${value};`);
  });

  it('fall back on the first for an id nobody knows', () => {
    expect(getColorSet('nope').id).toBe('night');
    expect(getColorSet('').id).toBe('night');
  });
});
