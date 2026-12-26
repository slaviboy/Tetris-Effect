import { Color, Vector4 } from 'three/webgpu';
import { z, zColor } from '@prismfall/sdk';

/**
 * The patterns the envelopes are sewn in. An envelope is twenty gores from mouth to crown, each cut
 * into rows of panels; a pattern says which of its colours a place has. Written as one formula with
 * a few numbers, so that stripes, spirals, zigzags and diamonds all come out of one shader:
 *
 *   number = gores · a + rows · b + zigzag(gores / zw) · c + zigzag(rows / hw) · d + offset
 *
 * and the colour is number modulo how many there are. `steps` cuts it panel by panel, as most real
 * ones are sewn; without it the edges run smoothly across the panels.
 */
export const GORES = 20;
export const ROWS = 24;
/** Numbers of four a pattern takes in the shaders' array. */
export const STRIDE = 7;

export const liverySchema = z.object({
  name: z.string().default(''),
  /** Two to four colours, as the fabric looks with light behind it. */
  colors: z.array(zColor).min(1).max(4),
  steps: z.boolean().default(true),
  a: z.number().default(1),
  b: z.number().default(0),
  zig: z.tuple([z.number(), z.number().positive()]).default([0, 2]),
  zag: z.tuple([z.number(), z.number().positive()]).default([0, 6]),
  offset: z.number().default(0),
  /** Trim: its colour, and where it is (0 the mouth .. 1 the crown): the skirt up to here, the crown from here, a belt between two heights. */
  trim: zColor.default('#401018'),
  skirt: z.number().min(0).max(1).default(0.07),
  crown: z.number().min(0).max(1).default(0.94),
  belt: z.tuple([z.number(), z.number()]).default([2, 2]),
});
export type Livery = z.infer<typeof liverySchema>;

export const LIVERIES: readonly Livery[] = (
  [
    // A spiral of warm panels, a step up from gore to gore.
    { name: 'spiral', colors: ['#d3122e', '#ff5a14', '#ffb21a', '#fff0cc'], a: 1, b: 0.334, trim: '#7c0d2c' },
    // Every gore its own colour.
    { name: 'gores', colors: ['#e0186e', '#ff7a1c', '#ffc53a', '#8a1a78'], a: 1, b: 0, trim: '#5a1268', belt: [0.5, 0.585] },
    // Broad zigzags, cut across the panels.
    { name: 'zigzag', colors: ['#ff6a18', '#fff0d2', '#c8102e'], steps: false, a: 0, b: 0.25, zig: [1.15, 2], trim: '#8e1026' },
    // The colours of a sunset in rings.
    { name: 'sunset', colors: ['#54208a', '#c01e78', '#ff5a2a', '#ffb83a'], a: 0, b: 0.25, offset: 0.2, trim: '#38186c' },
    // Diamonds.
    { name: 'diamonds', colors: ['#e8206a', '#ffd9a0'], steps: false, a: 0, b: 0, zig: [1, 4], zag: [1, 6], trim: '#9c1450' },
    // Chequered, as the first ones were.
    { name: 'chequers', colors: ['#ffb62a', '#d81e34'], a: 1, b: 1, trim: '#a8142c' },
    // Night blue with a sunrise belt.
    { name: 'belt', colors: ['#2c3ea8', '#3a52c8'], a: 1, b: 0, trim: '#ff8a2a', belt: [0.42, 0.62], crown: 0.86, skirt: 0.12 },
    // A smooth spiral, winding the other way.
    { name: 'swirl', colors: ['#ff3a5a', '#ffe0b0', '#ff8a2c'], steps: false, a: -0.3, b: 0.14, trim: '#b01638' },
  ] as const
).map((l) => liverySchema.parse(l));

const linear = (hex: string): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** The patterns as the shaders' array. */
export function packLiveries(liveries: readonly Livery[]): Vector4[] {
  return liveries.flatMap((l) => {
    const colors = Array.from({ length: 4 }, (_, i) => linear(l.colors[i % l.colors.length]!));
    const trim = linear(l.trim);
    return [
      new Vector4(l.steps ? 1 : 0, l.a, l.b, l.offset),
      new Vector4(l.zig[0], l.zig[1], l.zag[0], l.zag[1]),
      new Vector4(l.colors.length, l.belt[0], l.belt[1], l.crown),
      ...colors.map((c, i) => new Vector4(...c, [l.skirt, ...trim][i])),
    ];
  });
}

/** Zigzag between 0 and 1, once a unit. */
const zigzag = (v: number): number => 1 - Math.abs((((v % 1) + 1) % 1) * 2 - 1);

/** The number of the colour at a place: `across` in gores (0..20), `up` the way from mouth to crown (0..1). −1: the trim. */
export function colorAt(l: Livery, across: number, up: number): number {
  if (up < l.skirt || up > l.crown || (up > l.belt[0] && up < l.belt[1])) return -1;
  const g = l.steps ? Math.floor(across) : across;
  const h = l.steps ? Math.floor(up * ROWS) : up * ROWS;
  const v = Math.floor(g * l.a + h * l.b + zigzag(g / l.zig[1]) * l.zig[0] + zigzag(h / l.zag[1]) * l.zag[0] + l.offset + 1e-4);
  return ((v % l.colors.length) + l.colors.length) % l.colors.length;
}

/** What the light inside takes on from walls of this pattern: the mean colour over its rows, the long ones in the middle counting most. */
export function meanColor(l: Livery): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < 30; i++) {
    // Rows near the middle are the longest.
    const up = (i + 0.5) / 30;
    const weight = Math.sin(Math.PI * Math.min(1, up * 0.92 + 0.08));
    for (let g = 0; g < 40; g++) {
      const k = colorAt(l, g / 2 + 0.25, up);
      const c = linear(k < 0 ? l.trim : l.colors[k]!);
      for (let j = 0; j < 3; j++) sum[j]! += c[j]! * weight;
      n += weight;
    }
  }
  return sum.map((v) => v / n) as [number, number, number];
}
