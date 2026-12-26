/**
 * A scanned trunk laid flat, like the label of a bottle: a picture of its bark all round, which way
 * the bark faces at every point of it, and how far it stands out from the middle of the trunk. From
 * that a trunk can be drawn as fine or as coarse as a place needs it, and go on upwards where the
 * scan has been cut off (`build-wilderness.ts`). Metres; y up; a turn of 0 faces +z, a quarter +x.
 */
import type { Soup } from './cherry-shape.ts';
import type { DrawnCard, Tree } from './tree-cards.ts';

/** The middle line of a trunk between two heights: `x, z` at every row, `step` apart. */
export interface Bole {
  readonly from: number;
  readonly to: number;
  readonly step: number;
  readonly mid: Float32Array;
}

/** Where the middle of the trunk is at a height; beyond its ends the line goes on straight. */
export function midAt(b: Bole, high: number): readonly [x: number, z: number] {
  const rows = b.mid.length / 2;
  const at = (high - b.from) / b.step;
  const i = Math.min(rows - 2, Math.max(0, Math.floor(at)));
  const t = at - i;
  return [0, 1].map((c) => b.mid[i * 2 + c]! + (b.mid[i * 2 + 2 + c]! - b.mid[i * 2 + c]!) * t) as unknown as readonly [number, number];
}

/**
 * Finds the middle of a trunk at every height, starting from a point inside it. Only what lies within
 * `reach` of the middle just found counts, so that twigs and the ground round its foot do not pull.
 */
export function boleOf(soup: Pick<Soup, 'position' | 'index'>, from: number, to: number, start: { readonly x: number; readonly z: number; readonly high: number }, reach: number, step = 0.05): Bole {
  const rows = Math.round((to - from) / step) + 1;
  const { position: p, index } = soup;
  const slices: number[][] = Array.from({ length: rows }, () => []);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const y = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3;
    const row = Math.round((y - from) / step);
    if (row < 0 || row >= rows) continue;
    const [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    slices[row]!.push((p[a]! + p[b]! + p[c]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3, area);
  }
  const mid = new Float32Array(rows * 2);
  const first = Math.min(rows - 1, Math.max(0, Math.round((start.high - from) / step)));
  const walk = (dir: 1 | -1): void => {
    let [x, z] = [start.x, start.z];
    for (let row = first; row >= 0 && row < rows; row += dir) {
      // Twice: the second time round the middle the first has found.
      for (let round = 0; round < 3; round++) {
        let [sx, sz, sum] = [0, 0, 0];
        const s = slices[row]!;
        for (let k = 0; k < s.length; k += 3) {
          if (Math.hypot(s[k]! - x, s[k + 1]! - z) > reach) continue;
          sx += s[k]! * s[k + 2]!;
          sz += s[k + 1]! * s[k + 2]!;
          sum += s[k + 2]!;
        }
        if (sum > 0) [x, z] = [sx / sum, sz / sum];
      }
      mid.set([x, z], row * 2);
    }
  };
  walk(-1);
  walk(1);
  // A knob on one side pulls the middle over: smoothed over a quarter of a metre.
  const wide = Math.max(1, Math.round(0.25 / step));
  const out = new Float32Array(mid.length);
  for (let row = 0; row < rows; row++) {
    const w = Math.min(wide, row, rows - 1 - row);
    for (const c of [0, 1]) {
      let sum = 0;
      for (let k = row - w; k <= row + w; k++) sum += mid[k * 2 + c]!;
      out[row * 2 + c] = sum / (2 * w + 1);
    }
  }
  return { from, to, step, mid: out };
}

/**
 * The trunk unrolled: x is how far round it one has gone (radians times `around`), y the height over
 * the bole's start, z how far from its middle. Triangles further out than `reach` stay away.
 */
export function laidFlat(soup: Soup, bole: Bole, around: number, reach: number): Tree {
  const n = soup.position.length / 3;
  const [turn, far] = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [soup.position[i * 3]!, soup.position[i * 3 + 1]!, soup.position[i * 3 + 2]!];
    const [mx, mz] = midAt(bole, y);
    turn[i] = Math.atan2(x - mx, z - mz);
    far[i] = Math.hypot(x - mx, z - mz);
  }
  const [position, normal, uv, wood]: number[][] = [[], [], [], []];
  const put = (corners: readonly number[], turns: readonly number[], picture: number): void => {
    corners.forEach((i, k) => {
      const a = turns[k]!;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const [nx, ny, nz] = [soup.normal[i * 3]!, soup.normal[i * 3 + 1]!, soup.normal[i * 3 + 2]!];
      position!.push(a * around, soup.position[i * 3 + 1]! - bole.from, far[i]!);
      normal!.push(nx * c - nz * s, ny, nx * s + nz * c);
      uv!.push(soup.uv[i * 2]!, soup.uv[i * 2 + 1]!);
    });
    wood!.push(picture);
  };
  for (let t = 0; t < soup.index.length; t += 3) {
    const corners = [soup.index[t]!, soup.index[t + 1]!, soup.index[t + 2]!];
    if (corners.some((i) => far[i]! > reach)) continue;
    const own = corners.map((i) => turn[i]!);
    // Where the label's two ends meet, a triangle lies on both of them.
    if (Math.max(...own) - Math.min(...own) > Math.PI) {
      const over = own.map((a) => (a < 0 ? a + 2 * Math.PI : a));
      put(corners, over, soup.picture[t / 3]!);
      put(corners, over.map((a) => a - 2 * Math.PI), soup.picture[t / 3]!);
    } else put(corners, own, soup.picture[t / 3]!);
  }
  return { position: Float32Array.from(position!), normal: Float32Array.from(normal!), uv: Float32Array.from(uv!), index: Uint32Array.from({ length: position!.length / 3 }, (_, i) => i), wood: Uint8Array.from(wood!) };
}

/** How far the bark stands out: `wide` points round the trunk, `high` rows from its top down to its foot. */
export interface Relief {
  readonly wide: number;
  readonly high: number;
  readonly out: Float32Array;
}

/** The bark's distance round a point of the label (0..1 round, 0..1 up): less than half of what lies in a window of `a` by `b` points, so that a thin twig does not make a thorn. */
export function outAt(r: Relief, u: number, v: number, a: number, b: number): number {
  const [x, y] = [u * r.wide, (1 - v) * r.high];
  const values: number[] = [];
  const [na, nb] = [Math.max(1, Math.min(9, Math.round(a))), Math.max(1, Math.min(9, Math.round(b)))];
  for (let j = 0; j < nb; j++)
    for (let i = 0; i < na; i++) {
      const px = Math.floor(x + ((i + 0.5) / na - 0.5) * a);
      const py = Math.min(r.high - 1, Math.max(0, Math.floor(y + ((j + 0.5) / nb - 0.5) * b)));
      values.push(r.out[py * r.wide + ((px % r.wide) + r.wide) % r.wide]!);
    }
  values.sort((p, q) => p - q);
  return values[Math.floor(values.length * 0.45)]!;
}

/**
 * The finest grooves of bark and moss, which the scan's triangles are too coarse for: there it is dark
 * where it is deep. Leans the way the surface faces (`facing`, three a point) by what the picture's
 * brightness does round each point, `much` at most.
 */
export function grooved(card: Pick<DrawnCard, 'wide' | 'high' | 'colour' | 'facing'>, much: number): Float32Array {
  const { wide, high, colour, facing } = card;
  const light = new Float32Array(wide * high);
  for (let i = 0; i < light.length; i++) light[i] = colour[i * 3]! * 0.3 + colour[i * 3 + 1]! * 0.6 + colour[i * 3 + 2]! * 0.1;
  const at = (x: number, y: number): number => light[Math.min(high - 1, Math.max(0, y)) * wide + ((x % wide) + wide) % wide]!;
  // Two sizes of groove: the cracks of bark, and what is between them.
  const lean = (x: number, y: number, dx: number, dy: number): number => (at(x + dx, y + dy) - at(x - dx, y - dy)) * 0.6 + (at(x + 3 * dx, y + 3 * dy) - at(x - 3 * dx, y - 3 * dy)) * 0.4;
  const out = new Float32Array(facing.length);
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) {
      const i = (y * wide + x) * 3;
      // Brighter to the right: it rises to the right, and so faces left. A picture's rows run downwards.
      const [a, b] = [facing[i]! - much * lean(x, y, 1, 0) * 3, facing[i + 1]! + much * lean(x, y, 0, 1) * 3];
      const c = Math.max(0.05, facing[i + 2]!);
      const long = Math.hypot(a, b, c);
      out.set([a / long, b / long, c / long], i);
    }
  return out;
}

/** Where on the label a height of the whole trunk is taken from: the scan itself, and over it the scan again and again, mirrored, down to `low` and up. `flip` -1: upside down. */
export function labelAt(high: number, scan: number, low: number): { readonly v: number; readonly flip: 1 | -1 } {
  if (high <= scan) return { v: Math.max(0, high / scan), flip: 1 };
  const span = scan * (1 - low);
  const over = (high - scan) / span;
  const turn = Math.floor(over);
  const t = over - turn;
  return turn % 2 === 0 ? { v: 1 - t * (1 - low), flip: -1 } : { v: low + t * (1 - low), flip: 1 };
}

export interface TrunkOptions {
  /** Corners round it, and rows of them over the height of the scan. */
  readonly around: number;
  readonly along: number;
  /** Its whole height, and how deep it goes on into the ground (metres). */
  readonly high: number;
  readonly deep: number;
  /** Share of its width it loses with every metre over the scan's end. */
  readonly taper: number;
  /** From which share of the scan's height on it may be used again further up: over the moss of its foot. */
  readonly low: number;
}

/** A trunk of its own fineness out of a label. `flip`: whether the picture stands upside down there (-1). */
export function trunkMesh(r: Relief, bole: Bole, o: TrunkOptions): { readonly position: Float32Array; readonly normal: Float32Array; readonly uv: Float32Array; readonly flip: Float32Array; readonly index: Uint32Array } {
  const scan = bole.to - bole.from;
  // Rows of corners; one of them on every height where the picture turns round.
  const heights: number[] = [-o.deep];
  const span = scan * (1 - o.low);
  const each = scan / o.along;
  for (let h = 0; h < scan - each / 2; h += each) heights.push(h);
  for (let h = scan; h < o.high - 1e-6; h += span) {
    const end = Math.min(o.high, h + span);
    // Further up nobody looks closely.
    const n = Math.max(1, Math.round((end - h) / (each * 3)));
    for (let k = 0; k < n; k++) heights.push(h + ((end - h) * k) / n);
  }
  heights.push(o.high);
  const [cellA, cellB] = [r.wide / o.around, r.high / o.along];
  const mean = (v: number): number => {
    let sum = 0;
    for (let i = 0; i < 24; i++) sum += outAt(r, i / 24, v, cellA, cellB);
    return sum / 24;
  };
  const top = mean(0.985);
  const n = o.around + 1;
  const count = n * heights.length;
  const [position, normal, uv, flip] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2), new Float32Array(count)];
  heights.forEach((h, row) => {
    const { v, flip: way } = labelAt(Math.min(h, o.high - 1e-6), scan, o.low);
    const at = Math.min(0.985, Math.max(0.012, v));
    const wide = h > scan ? (top * Math.max(0.2, 1 - o.taper * (h - scan))) / mean(at) : h < 0 ? 1 - h * 0.5 : 1;
    const [mx, mz] = midAt(bole, bole.from + (h > scan ? scan + (h - scan) * 0.5 : h));
    for (let i = 0; i < n; i++) {
      const u = i / o.around;
      const a = (u - 0.5) * 2 * Math.PI;
      const far = outAt(r, u % 1, at, cellA, cellB) * wide;
      const k = row * n + i;
      position.set([mx + Math.sin(a) * far, h, mz + Math.cos(a) * far], k * 3);
      normal.set([Math.sin(a), 0, Math.cos(a)], k * 3);
      uv.set([u, 1 - v], k * 2);
      flip[k] = way;
    }
  });
  const index: number[] = [];
  for (let row = 0; row + 1 < heights.length; row++)
    for (let i = 0; i < o.around; i++) {
      const [a, b, c, d] = [row * n + i, row * n + i + 1, (row + 1) * n + i, (row + 1) * n + i + 1];
      index.push(a, b, d, a, d, c);
    }
  return { position, normal, uv, flip, index: Uint32Array.from(index) };
}
