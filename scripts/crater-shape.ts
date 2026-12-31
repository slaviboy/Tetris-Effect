/**
 * What `build-crater.ts` works out of the survey's maps of Crater Lake: the sunlight that lies in its aerial
 * photographs, taken out again, and where in a map of the heights of trees each tree stands.
 */
import type { HeightWindow } from './geotiff.ts';

/** How bright ground is in the photographs, by the way it slopes: level ground, and how much more or less where it faces east and north. */
export interface Albedo {
  readonly level: number;
  readonly by: readonly [east: number, north: number];
}

const LINEAR = Float32Array.from({ length: 256 }, (_, k) => (k / 255 <= 0.04045 ? k / 255 / 12.92 : ((k / 255 + 0.055) / 1.055) ** 2.4));
const shown = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));

/** Which way the ground faces at a point of a window (its columns to the east, its rows to the south), over a few metres: no single stone counts. */
export function facing(h: HeightWindow, i: number, j: number, over = 3): readonly [east: number, north: number, up: number] {
  const at = (x: number, y: number): number => h.h[Math.min(h.high - 1, Math.max(0, y)) * h.wide + Math.min(h.wide - 1, Math.max(0, x))]!;
  const [a, b] = [Math.min(h.wide - 1, i + over) - Math.max(0, i - over), Math.min(h.high - 1, j + over) - Math.max(0, j - over)];
  const [dx, dy] = [(at(i + over, j) - at(i - over, j)) / (a * h.res), (at(i, j - over) - at(i, j + over)) / (b * h.res)];
  const long = Math.hypot(dx, dy, 1);
  return [-dx / long, -dy / long, 1 / long];
}

/** So many unknowns out of as many sums: Gauss, with the largest number first. */
function solved(m: number[][]): number[] {
  const n = m.length;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[best]![c]!)) best = r;
    [m[c], m[best]] = [m[best]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c || !m[c]![c]) continue;
      const by = m[r]![c]! / m[c]![c]!;
      for (let k = c; k <= n; k++) m[r]![k] = m[r]![k]! - by * m[c]![k]!;
    }
  }
  return m.map((row, k) => row[n]! / (row[k]! || 1));
}

interface Square {
  readonly h: HeightWindow;
  /** Metres that trees stand over the ground, a number to each metre; and the photograph, two points to a metre. */
  readonly trees: Float32Array;
  readonly photo: Uint8Array;
}

/**
 * The light of the photographs, from all bare slopes in them that lie higher than `above`: least squares. Only which way
 * a slope faces counts, not how steep it is: steep ground there is pale pumice and level ground is dark, by itself.
 */
export function litBy(all: readonly Square[], above: number): Albedo {
  const sums = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
  for (const { h, trees, photo } of all)
    for (let j = 4; j < h.high - 4; j += 7)
      for (let i = 4; i < h.wide - 4; i += 7) {
        const k = j * h.wide + i;
        if (h.h[k]! < above || trees[k]! > 0.5 || trees[k - 3]! > 0.5 || trees[k + 3]! > 0.5 || trees[k - 3 * h.wide]! > 0.5 || trees[k + 3 * h.wide]! > 0.5) continue;
        const p = (j * 2 * (h.wide * 2) + i * 2) * 3;
        const light = 0.2126 * LINEAR[photo[p]!]! + 0.7152 * LINEAR[photo[p + 1]!]! + 0.0722 * LINEAR[photo[p + 2]!]!;
        const [e, n, up] = facing(h, i, j);
        if (up > 0.97 || up < 0.7) continue;
        const row = [1, e, n];
        for (let a = 0; a < 3; a++) {
          for (let b = 0; b < 3; b++) sums[a]![b] = sums[a]![b]! + row[a]! * row[b]!;
          sums[a]![3] = sums[a]![3]! + row[a]! * light;
        }
      }
  const [level, e, n] = solved(sums) as [number, number, number];
  return { level, by: [e, n] };
}

/** A photograph as it would be under an even sky. */
export function evened(photo: Uint8Array, h: HeightWindow, trees: Float32Array, sun: Albedo): Buffer {
  const out = Buffer.alloc(photo.length);
  const wide = h.wide * 2;
  for (let j = 0; j < h.high; j++)
    for (let i = 0; i < h.wide; i++) {
      const [e, n] = facing(h, i, j);
      const light = sun.level + sun.by[0] * e + sun.by[1] * n;
      const much = Math.min(1.9, Math.max(0.62, sun.level / Math.max(light, 0.35 * sun.level)));
      // Under a tree the photograph shows its crown, which will stand there itself: the ground beneath is a little lighter.
      const by = trees[j * h.wide + i]! > 2 ? 1 + 0.35 * (much - 1) : much;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const p = ((j * 2 + b) * wide + i * 2 + a) * 3;
        for (let c = 0; c < 3; c++) out[p + c] = shown(LINEAR[photo[p + c]!]! * by);
      }
    }
  return out;
}

/** The tops of trees in a map of their heights (metres, `side` numbers a row, one to each metre): a point higher than all round it, the wider round it the taller the tree is. */
export function* tops(tall: Float32Array, side: number, least = 2.4): Generator<readonly [i: number, j: number, tall: number]> {
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const t = tall[j * side + i]!;
      if (t < least) continue;
      const round = 1.1 + 0.055 * t;
      const reach = Math.ceil(round);
      let top = true;
      for (let b = -reach; b <= reach && top; b++)
        for (let a = -reach; a <= reach; a++) {
          if ((!a && !b) || a * a + b * b > round * round) continue;
          const [x, y] = [i + a, j + b];
          if (x < 0 || y < 0 || x >= side || y >= side) continue;
          const other = tall[y * side + x]!;
          // Of two that are as tall as each other the first is the top.
          if (other > t || (other === t && (b < 0 || (b === 0 && a < 0)))) {
            top = false;
            break;
          }
        }
      if (top) yield [i, j, t];
    }
}

/**
 * The paper of the cranes. The scanned one is a chequer of blue and grey with small flowers on it: `blue` says which
 * colour its blue squares take (hue in degrees, saturation and lightness as shares), `grey` the others; `flowers` how
 * much of the flowers' own colour is left.
 */
export interface Paper {
  readonly blue: readonly [hue: number, saturation: number, lightness: number];
  readonly grey: readonly [hue: number, saturation: number, lightness: number];
  readonly flowers: number;
}
export const PAPERS: readonly Paper[] = [
  // White on white, with pale flowers; vermilion; the blue it was scanned in; gold.
  { blue: [40, 0.16, 0.9], grey: [44, 0.2, 0.97], flowers: 0.45 },
  { blue: [6, 0.82, 0.5], grey: [32, 0.5, 0.9], flowers: 0.7 },
  { blue: [212, 0.72, 0.46], grey: [210, 0.3, 0.88], flowers: 1 },
  { blue: [40, 0.82, 0.56], grey: [42, 0.6, 0.9], flowers: 0.55 },
];

const RGB = (h: number, s: number, l: number): readonly [number, number, number] => {
  const a = s * Math.min(l, 1 - l);
  const at = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [at(0), at(8), at(4)];
};

/** The scanned paper (three bytes a point) in other colours; its folds, its shades and its flowers stay. */
export function paperIn(photo: Uint8Array, paper: Paper): Buffer {
  const out = Buffer.alloc(photo.length);
  const [blue, grey] = [RGB(...paper.blue), RGB(...paper.grey)];
  for (let i = 0; i < photo.length; i += 3) {
    const [r, g, b] = [photo[i]! / 255, photo[i + 1]! / 255, photo[i + 2]! / 255];
    // Blue: how much more of it than of red. Flowers: how much more red or green than blue.
    const bluish = Math.min(1, Math.max(0, (b - r - 0.12) / 0.3));
    const flower = Math.min(1, Math.max(0, (Math.max(r, g) - b - 0.06) / 0.2)) * paper.flowers;
    // How light it lies there: the grey squares of the scan are about 0.62, the blue ones about 0.42.
    const light = (0.3 * r + 0.59 * g + 0.11 * b) / (0.62 - 0.2 * bluish);
    [r, g, b].forEach((own, c) => {
      const plain = (grey[c]! * (1 - bluish) + blue[c]! * bluish) * Math.min(1.12, 0.28 + 0.72 * light);
      out[i + c] = Math.round(255 * Math.min(1, Math.max(0, plain * (1 - flower) + Math.min(1, own * 1.12) * flower)));
    });
  }
  return out;
}
