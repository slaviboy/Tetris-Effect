import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGFormat, RepeatWrapping, UnsignedByteType } from 'three/webgpu';
import { seeded } from '@prismfall/sdk';
import { BACK, BED, BOARD, CROWN, HALF, LIGHT, ROUND, STUMP, TRUNKS, UNSEEN, fallenAt, type Loop, type Spot, type Trunk } from './place';

/**
 * Where light comes through the leaves. Every ray of the moon or the sun is known by the spot on the
 * ground it would fall on; a map says for each spot how open the leaves over its ray are. So the glade
 * is lit wherever the light stands, and the shafts only lean over as it moves.
 */

/** The map: points along a side, how many metres that is, and the place in its middle. */
export const LEAVES = { size: 512, span: 64, x: 4, ahead: 22 } as const;

/** Openings that are always there: a place, how wide (metres, to the side and away), how open. */
interface Opening extends Spot {
  readonly wide: number;
  readonly deep: number;
  readonly open: number;
}
const on = (l: Loop, share: number): Spot => {
  const a = share * 2 * Math.PI;
  return { x: l.x + l.wide * Math.cos(a), ahead: l.ahead - l.deep * Math.sin(a) };
};
/** Light for something that stands `high` metres over the ground: its rays go on past it, and end the further towards the viewer the lower the light stands. */
export function over(p: Spot, wide: number, deep: number, open: number, high: number, from = 0): Opening[] {
  const out: Opening[] = [];
  const [sx, sa] = [Math.sin((LIGHT.at * Math.PI) / 180), Math.cos((LIGHT.at * Math.PI) / 180)];
  for (let h = from; h <= high + 1e-6; h += 0.45) {
    // Between the moon, thirty-five degrees high, and a sun of twenty-two.
    for (const lean of high > 0 ? [1.45, 2.3] : [0]) out.push({ x: p.x - sx * lean * h, ahead: p.ahead - sa * lean * h, wide, deep, open });
  }
  return out;
}
export const OPENINGS: readonly Opening[] = [
  // The glade: before all the near side of the round, where the stag stands when a run begins, up to his antlers.
  ...over(on(ROUND, 0.25), 1.15, 0.8, 1, 2.2),
  ...over(on(ROUND, 0.02), 0.7, 0.7, 0.85, 1.6),
  ...over(on(ROUND, 0.5), 0.6, 0.6, 0.72, 1.6),
  ...over(on(ROUND, 0.75), 1.1, 0.7, 0.85, 1.7),
  ...over(BED, 0.75, 0.6, 0.9, 0.9),
  // The toadstools, and the ferns at the right.
  { x: 1.65, ahead: 4.35, wide: 0.44, deep: 0.36, open: 0.95 },
  { x: 3.1, ahead: 5.6, wide: 0.62, deep: 0.5, open: 0.8 },
  // A narrow one for the owl, one on the fallen trunk beside the stump.
  ...over({ x: STUMP.x + 0.25, ahead: STUMP.ahead - 0.2 }, 0.42, 0.42, 0.95, 2.2, 1.3),
  ...over({ x: -1.8, ahead: fallenAt(-1.8) }, 0.36, 0.3, 0.95, 0.5, 0.45),
  // Where the bear goes.
  ...over(on(BACK, 0.25), 0.9, 0.6, 0.9, 1.4),
  ...over(on(BACK, 0.55), 0.7, 0.6, 0.75, 1.4),
  // Far behind, between the trunks.
  { x: 9, ahead: 24, wide: 1.6, deep: 1.4, open: 0.95 },
  { x: 4.8, ahead: 30, wide: 1.4, deep: 1.8, open: 0.9 },
  { x: 14.5, ahead: 30, wide: 2.2, deep: 2, open: 0.95 },
  { x: -10, ahead: 28, wide: 1.4, deep: 1.6, open: 0.8 },
  { x: -15.5, ahead: 26, wide: 1.2, deep: 1.4, open: 0.75 },
  { x: 19, ahead: 40, wide: 3, deep: 3, open: 1 },
  { x: 7, ahead: 44, wide: 2.2, deep: 3, open: 0.9 },
  { x: -7, ahead: 42, wide: 2, deep: 2.4, open: 0.8 },
];

const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How dark the leaves are kept over a place: behind the board nothing bright may fall. */
const kept = (x: number, ahead: number): number => {
  const side = Math.abs(x) / Math.max(2.4, ahead * 0.19);
  return ahead < BOARD - 0.6 ? 0.8 : 0.24 + 0.76 * step(0.72, 1.5, side);
};

/** How open the leaves are over every spot of the ground, two numbers a spot, 0..255: small holes everywhere, a few large ones, the glade; and the large ones alone, whose light one sees in the mist. */
export function leafBytes(size: number = LEAVES.size, span: number = LEAVES.span, seed = 41): Uint8Array {
  const rnd = seeded(seed);
  const [all, large] = [new Float32Array(size * size), new Float32Array(size * size)];
  const each = span / size;
  const paint = (x: number, ahead: number, wide: number, deep: number, power: number, seen: boolean): void => {
    const [cu, cv] = [(x - LEAVES.x) / each + size / 2, (ahead - LEAVES.ahead) / each + size / 2];
    const [ru, rv] = [(wide * 1.5) / each, (deep * 1.5) / each];
    for (let v = Math.floor(cv - rv); v <= cv + rv; v++)
      for (let u = Math.floor(cu - ru); u <= cu + ru; u++) {
        const d = Math.hypot((u + 0.5 - cu) / (wide / each), (v + 0.5 - cv) / (deep / each));
        if (d >= 1.5) continue;
        // The map closes in on itself, as the shader reads it.
        const i = (((v % size) + size) % size) * size + (((u % size) + size) % size);
        const v1 = power * (1 - step(0.35, 1.5, d));
        all[i] = Math.max(all[i]!, v1);
        if (seen) large[i] = Math.max(large[i]!, v1);
      }
  };
  // The sun is round, and so is every fleck of it that comes through a small hole.
  const flecks = Math.round((span * span) / 1.9);
  for (let k = 0; k < flecks; k++) {
    const [x, ahead] = [LEAVES.x + (rnd() - 0.5) * span, LEAVES.ahead + (rnd() - 0.5) * span];
    const r = 0.1 + 0.42 * rnd() ** 3;
    paint(x, ahead, r, r * (0.8 + 0.5 * rnd()), (0.45 + 0.5 * rnd()) * kept(x, ahead), false);
  }
  // Every few metres a larger one: a shaft in the mist.
  for (let k = 0; k < 130; k++) {
    const [x, ahead] = [LEAVES.x + (rnd() - 0.5) * span, LEAVES.ahead + (rnd() - 0.5) * span];
    if (ahead < 9 && ahead > 0 && Math.abs(x) < 7) continue;
    paint(x, ahead, 0.28 + 0.5 * rnd(), 0.28 + 0.5 * rnd(), (0.55 + 0.45 * rnd()) * kept(x, ahead), true);
  }
  for (const o of OPENINGS) {
    // Nothing in a wood is an ellipse: every large opening is several that lie into each other.
    for (let k = 0; k < 7; k++) {
      const [a, r] = [rnd() * 2 * Math.PI, 0.55 * Math.sqrt(rnd())];
      const size1 = 0.5 + 0.4 * rnd();
      paint(o.x + Math.cos(a) * r * o.wide, o.ahead + Math.sin(a) * r * o.deep, o.wide * size1, o.deep * size1, o.open * (0.72 + 0.28 * rnd()), true);
    }
  }
  const out = new Uint8Array(size * size * 2);
  for (let i = 0; i < all.length; i++) {
    out[i * 2] = Math.round(255 * Math.min(1, all[i]!));
    out[i * 2 + 1] = Math.round(255 * Math.min(1, large[i]!));
  }
  return out;
}

export function leafMap(): DataTexture {
  const map = new DataTexture(leafBytes() as Uint8Array<ArrayBuffer>, LEAVES.size, LEAVES.size, RGFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** The trunks that throw a shadow: where, how thick (metres from their middle). */
export const SHADING: readonly (Spot & { readonly half: number })[] = [...TRUNKS, ...UNSEEN].filter((t) => t.ahead < 30).map((t: Trunk) => ({ x: t.x, ahead: t.ahead, half: HALF[t.bark] * t.size }));

const RAD = Math.PI / 180;
/** How much of the direct light a trunk's shadow leaves at a place `high` metres over the ground (0..1), when the light stands `at` degrees to the right and `up` over the horizon. The shader does the same (`air.ts`). */
export function unshaded(x: number, ahead: number, high: number, at: number, up: number): number {
  const [sx, sa] = [Math.sin(at * RAD), Math.cos(at * RAD)];
  let left = 1;
  for (const t of SHADING) {
    const [dx, da] = [t.x - x, t.ahead - ahead];
    const far = dx * sx + da * sa;
    if (far < 0) continue;
    const off = Math.abs(dx * sa - da * sx);
    const dark = step(t.half + 0.1, t.half - 0.1, off) * step(CROWN + 0.6, CROWN - 0.6, high + far * Math.tan(up * RAD));
    left = Math.min(left, 1 - dark);
  }
  return left;
}
