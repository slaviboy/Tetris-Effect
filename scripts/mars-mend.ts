/**
 * The mending part of `build-mars.ts`: plain numbers, no files, so that it can be tested. A scan has places no
 * photograph ever saw. Its makers' program closed them with a smear of colour, and a crest carries the sky it
 * was photographed against. Such places are painted again from what stands beside them.
 */

/** Chance that is always the same: -1..1 for a pair of whole numbers. */
export function chance(i: number, j: number, seed = 0): number {
  let h = Math.imul(i, 374_761_393) + Math.imul(j, 668_265_263) + Math.imul(seed + 1, 1_274_126_177);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 2_147_483_647.5 - 1;
}

/** Soft chance over a plane, -1..1, in lumps about one wide. */
export function lumps(x: number, y: number, seed = 0): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v] = [ease(x - i), ease(y - j)];
  const top = chance(i, j, seed) * (1 - u) + chance(i + 1, j, seed) * u;
  const low = chance(i, j + 1, seed) * (1 - u) + chance(i + 1, j + 1, seed) * u;
  return top * (1 - v) + low * v;
}

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far apart the ripples lie, metres, and how high they are. */
export const RIPPLES = { apart: 0.26, high: 0.017 } as const;

/**
 * The ripples the wind lays on bare sand, 0..1: rows across the wind that wander, part and run together, gentle on the
 * side it comes from and steep on the other, with smooth places between them. Metres.
 */
export function ripples(x: number, z: number): number {
  const bend = 1.1 * lumps(x * 0.45, z * 0.45, 1) + 0.35 * lumps(x * 1.7, z * 1.7, 2);
  const along = (x * 0.55 + z * 0.835) / RIPPLES.apart + bend * 1.6;
  const phase = along - Math.floor(along);
  const shape = phase < 0.66 ? ramp(0, 0.66, phase) : 1 - ramp(0.66, 1, phase);
  return shape * ramp(-0.45, 0.25, lumps(x * 0.24 + 7.3, z * 0.33, 3));
}

/**
 * Whether a point (picture values, 0..255) is one of the bright yellow and orange specks that the makers' program
 * leaves in the gaps of a scan: the rock of Mars is brown only where it is dark, and pale where the light is on it.
 */
export function garish(r: number, g: number, b: number): boolean {
  const top = Math.max(r, g, b);
  return top > 128 && top - Math.min(r, g, b) > 0.42 * top;
}

/** What is known of every point of a picture: its colour (light, not picture values, three for a point), the way it faces, how far away it is (Infinity: nothing there). */
export interface Painted {
  readonly wide: number;
  readonly high: number;
  readonly light: Float32Array;
  readonly normal: Float32Array;
  readonly far: Float32Array;
}

/** There and back again: which of `n` points is met after `d` steps, when the way turns at both ends. */
export const thereAndBack = (d: number, n: number): number => {
  const m = d % (2 * n);
  return m < n ? m : 2 * n - 1 - m;
};

/**
 * Paints the blind points of a picture with what stands beside them, as in a mirror that stands at the edge of the
 * blind place: so layers of rock go on, and sand stays sand. Of the four sides the nearest one counts by far the
 * most. A source ends where the ground behind it is another one, nearer or further away.
 */
export function mended(p: Painted, blind: Uint8Array): void {
  const { wide: W, high: H, light, normal, far } = p;
  const seen = (o: number): boolean => far[o]! < Infinity && !blind[o];
  const sides = [-1, 1, -W, W] as const;
  /** For every seen point: how many points like it follow on each side; for every blind one: how far it is to the next one that is seen. */
  const [run, way] = [sides.map(() => new Uint16Array(W * H)), sides.map(() => new Uint16Array(W * H))];
  const inRow = (o: number, step: number): boolean => (step === -1 ? o % W > 0 : step === 1 ? o % W < W - 1 : step < 0 ? o >= W : o < W * (H - 1));
  sides.forEach((step, k) => {
    for (let q = 0; q < W * H; q++) {
      const o = step < 0 ? q : W * H - 1 - q;
      const next = o + step;
      const inside = inRow(o, step);
      if (seen(o)) run[k]![o] = 1 + (inside && seen(next) && Math.abs(Math.log(far[next]! / far[o]!)) < 0.06 ? Math.min(400, run[k]![next]!) : 0);
      else if (blind[o] && inside && far[next]! < Infinity) way[k]![o] = seen(next) ? 1 : way[k]![next] ? Math.min(60_000, way[k]![next]! + 1) : 0;
    }
  });
  const [l, n] = [light.slice(), normal.slice()];
  for (let o = 0; o < W * H; o++) {
    if (!blind[o] || far[o] === Infinity) continue;
    let all = 0;
    const [c, f] = [[0, 0, 0], [0, 0, 0]];
    sides.forEach((step, k) => {
      const d = way[k]![o]!;
      if (!d) return;
      const edge = o + step * d;
      const long = run[k]![edge]!;
      const from = edge + step * thereAndBack(d - 1, long);
      const w = (Math.min(1, long / 14) / d) ** 4;
      for (let q = 0; q < 3; q++) {
        c[q] = c[q]! + light[from * 3 + q]! * w;
        f[q] = f[q]! + normal[from * 3 + q]! * w;
      }
      all += w;
    });
    if (!all) continue;
    for (let q = 0; q < 3; q++) {
      l[o * 3 + q] = c[q]! / all;
      n[o * 3 + q] = f[q]! / all;
    }
  }
  light.set(l);
  normal.set(n);
}

/** Blind points and all that lie within `more` of them. */
export function wider(blind: Uint8Array, wide: number, high: number, more: number): Uint8Array {
  const [across, out] = [new Uint8Array(blind.length), new Uint8Array(blind.length)];
  for (let j = 0; j < high; j++) {
    let last = -Infinity;
    for (let i = 0; i < wide; i++) {
      if (blind[j * wide + i]) last = i;
      if (i - last <= more) across[j * wide + i] = 1;
    }
    last = Infinity;
    for (let i = wide - 1; i >= 0; i--) {
      if (blind[j * wide + i]) last = i;
      if (last - i <= more) across[j * wide + i] = 1;
    }
  }
  for (let i = 0; i < wide; i++) {
    let last = -Infinity;
    for (let j = 0; j < high; j++) {
      if (across[j * wide + i]) last = j;
      if (j - last <= more) out[j * wide + i] = 1;
    }
    last = Infinity;
    for (let j = high - 1; j >= 0; j--) {
      if (across[j * wide + i]) last = j;
      if (last - j <= more) out[j * wide + i] = 1;
    }
  }
  return out;
}

/**
 * A crest that carries the sky it was photographed against: in every column the points from the top on that are
 * sky (or blind). A part of them goes, in steps like broken rock, so that the crest has an edge again; what
 * stays is blind and will be painted. Says how many rows are left of each column's band.
 */
export function brokenCrest(far: Float32Array, wide: number, high: number, sky: Uint8Array, blind: Uint8Array): void {
  for (let i = 0; i < wide; i++) {
    let top = 0;
    while (top < high && far[top * wide + i] === Infinity) top++;
    let end = top;
    // A speck of rock in the sky does not end it.
    for (let j = top; j < high && j - end < 3; j++) if (far[j * wide + i]! < Infinity && sky[j * wide + i]) end = j + 1;
    const deep = end - top;
    if (deep < 2) continue;
    const step = 0.5 + 0.5 * (0.55 * lumps(i / 45, 0, 4) + 0.33 * chance(Math.floor((i + 9 * lumps(i / 37, 0, 5)) / 26), 0, 5) + 0.12 * lumps(i / 6, 0, 6));
    const cut = top + Math.round(deep * (0.1 + 0.8 * step));
    for (let j = top; j < end; j++) {
      if (j < cut) far[j * wide + i] = Infinity;
      else blind[j * wide + i] = 1;
    }
  }
}
