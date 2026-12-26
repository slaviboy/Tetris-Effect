/**
 * The working part of `build-corcovado.ts`: plain numbers, no files, so that it can be tested. Reading a model
 * made for a 3D printer, giving it round and sharp edges, and building walls, floors and parapets over a ground plan.
 */
import { cutSmall } from './craft-shape.ts';

export type Point = readonly [number, number];
export type Place = readonly [number, number, number];

/** A surface: three numbers a corner, the way it faces there, three corners a face. */
export interface Shape {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly index: Uint32Array;
}

/** The faces of a model written for a 3D printer (an STL file in letters): nine numbers each. */
export function readStl(text: string): Float32Array {
  const out: number[] = [];
  const corner = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m = corner.exec(text); m; m = corner.exec(text)) out.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (out.length === 0 || out.length % 9 !== 0 || out.some(Number.isNaN)) throw new Error('no STL file in letters');
  return Float32Array.from(out);
}

/** Joins loose faces: corners nearer than `weld` are one, and an edge is round where its faces meet flatter than `crease` (radians), else sharp. */
export function creased(faces: ArrayLike<number>, weld: number, crease: number): Shape {
  const many = faces.length / 9;
  const known = new Map<string, number>();
  const place: number[] = [];
  const at = new Uint32Array(many * 3);
  for (let i = 0; i < many * 3; i++) {
    const [x, y, z] = [faces[i * 3]!, faces[i * 3 + 1]!, faces[i * 3 + 2]!];
    const key = `${Math.round(x / weld)} ${Math.round(y / weld)} ${Math.round(z / weld)}`;
    let k = known.get(key);
    if (k === undefined) {
      k = place.length / 3;
      known.set(key, k);
      place.push(x, y, z);
    }
    at[i] = k;
  }
  // Which way every face looks, as long as it is large.
  const flat = new Float64Array(many * 3);
  const round: number[][] = Array.from({ length: place.length / 3 }, () => []);
  const good: number[] = [];
  for (let t = 0; t < many; t++) {
    const [a, b, c] = [at[t * 3]!, at[t * 3 + 1]!, at[t * 3 + 2]!];
    if (a === b || b === c || a === c) continue;
    const [ux, uy, uz] = [place[b * 3]! - place[a * 3]!, place[b * 3 + 1]! - place[a * 3 + 1]!, place[b * 3 + 2]! - place[a * 3 + 2]!];
    const [vx, vy, vz] = [place[c * 3]! - place[a * 3]!, place[c * 3 + 1]! - place[a * 3 + 1]!, place[c * 3 + 2]! - place[a * 3 + 2]!];
    flat.set([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], t * 3);
    good.push(t);
    for (const k of [a, b, c]) round[k]!.push(t);
  }
  const least = Math.cos(crease);
  const [position, normal, index]: [number[], number[], number[]] = [[], [], []];
  const kinds: { n: Place; id: number }[][] = Array.from({ length: place.length / 3 }, () => []);
  for (const t of good) {
    const [fx, fy, fz] = [flat[t * 3]!, flat[t * 3 + 1]!, flat[t * 3 + 2]!];
    const long = Math.hypot(fx, fy, fz) || 1e-12;
    for (let e = 0; e < 3; e++) {
      const k = at[t * 3 + e]!;
      let [x, y, z] = [0, 0, 0];
      for (const o of round[k]!) {
        const [gx, gy, gz] = [flat[o * 3]!, flat[o * 3 + 1]!, flat[o * 3 + 2]!];
        if (gx * fx + gy * fy + gz * fz < least * long * Math.hypot(gx, gy, gz)) continue;
        [x, y, z] = [x + gx, y + gy, z + gz];
      }
      const size = Math.hypot(x, y, z) || 1;
      const n: Place = [x / size, y / size, z / size];
      let same = kinds[k]!.find((o) => o.n[0] * n[0] + o.n[1] * n[1] + o.n[2] * n[2] > 0.9995);
      if (!same) {
        same = { n, id: position.length / 3 };
        kinds[k]!.push(same);
        position.push(place[k * 3]!, place[k * 3 + 1]!, place[k * 3 + 2]!);
        normal.push(...n);
      }
      index.push(same.id);
    }
  }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index) };
}

/** The same surface with no side of a face longer than `most`: light that is kept corner by corner needs corners. */
export function finer(s: Shape, most: number): Shape {
  const n = s.position.length / 3;
  const corner = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    corner.set(s.position.subarray(i * 3, i * 3 + 3), i * 6);
    corner.set(s.normal.subarray(i * 3, i * 3 + 3), i * 6 + 3);
  }
  const cut = cutSmall({ size: 6, corner, index: s.index }, most);
  const many = cut.corner.length / 6;
  const [position, normal] = [new Float32Array(many * 3), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    position.set(cut.corner.subarray(i * 6, i * 6 + 3), i * 3);
    const [x, y, z] = [cut.corner[i * 6 + 3]!, cut.corner[i * 6 + 4]!, cut.corner[i * 6 + 5]!];
    const long = Math.hypot(x, y, z) || 1;
    normal.set([x / long, y / long, z / long], i * 3);
  }
  return { position, normal, index: cut.index };
}

/** Twice the area inside an outline: more than 0 when it runs against the clock (x to the right, y up). */
export const turned = (o: readonly Point[]): number => o.reduce((sum, [x, y], i) => sum + x * o[(i + 1) % o.length]![1] - o[(i + 1) % o.length]![0] * y, 0);

/** The outline `by` further in, corners kept. */
export function inside(o: readonly Point[], by: number): Point[] {
  const way = turned(o) > 0 ? 1 : -1;
  return o.map((p, i) => {
    const [a, b] = [o[(i + o.length - 1) % o.length]!, o[(i + 1) % o.length]!];
    const [u, v] = [unit(p[0] - a[0], p[1] - a[1]), unit(b[0] - p[0], b[1] - p[1])];
    // Inwards from both sides that meet here.
    const [n, m] = [[-u[1] * way, u[0] * way], [-v[1] * way, v[0] * way]] as const;
    const [x, y] = unit(n[0] + m[0], n[1] + m[1]);
    const k = by / Math.max(0.45, x * n[0] + y * n[1]);
    return [p[0] + x * k, p[1] + y * k];
  });
}
const unit = (x: number, y: number): Point => {
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
};

/** Whether a point lies inside an outline. */
export function holds(o: readonly Point[], x: number, y: number): boolean {
  let is = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [a, b] = [o[i]!, o[j]!];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) is = !is;
  }
  return is;
}

/** How far a point is from an outline (0 inside it). */
export function awayFrom(o: readonly Point[], x: number, y: number): number {
  if (holds(o, x, y)) return 0;
  let best = Infinity;
  for (let i = 0; i < o.length; i++) {
    const [a, b] = [o[i]!, o[(i + 1) % o.length]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
  }
  return best;
}

/** How far one has walked along an outline, from its first corner, when one stands nearest to a point. */
export function along(o: readonly Point[], x: number, y: number): number {
  let [best, at, run] = [Infinity, 0, 0];
  for (let i = 0; i < o.length; i++) {
    const [a, b] = [o[i]!, o[(i + 1) % o.length]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(dx, dy);
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (long * long || 1)));
    const away = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
    if (away < best - 1e-9) [best, at] = [away, run + long * t];
    run += long;
  }
  return at;
}

/** Cuts an outline into triangles, ear by ear (as places in it). */
export function ears(o: readonly Point[]): number[] {
  const way = turned(o) > 0 ? 1 : -1;
  const left = o.map((_, i) => i);
  const out: number[] = [];
  const cross = (a: Point, b: Point, c: Point): number => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * way;
  for (let guard = o.length * o.length; left.length > 3 && guard > 0; guard--) {
    const i = left.findIndex((_, k) => {
      const [a, b, c] = [o[left[(k + left.length - 1) % left.length]!]!, o[left[k]!]!, o[left[(k + 1) % left.length]!]!];
      if (cross(a, b, c) <= 1e-12) return false;
      return left.every((q) => {
        const p = o[q]!;
        return p === a || p === b || p === c || cross(a, b, p) < 0 || cross(b, c, p) < 0 || cross(c, a, p) < 0;
      });
    });
    const k = i < 0 ? 0 : i;
    const three = [left[(k + left.length - 1) % left.length]!, left[k]!, left[(k + 1) % left.length]!];
    out.push(...(way > 0 ? three : three.reverse()));
    left.splice(k, 1);
  }
  if (left.length === 3) out.push(...(way > 0 ? left : [...left].reverse()));
  return out;
}

export interface Terrace {
  /** Its outer edge in the plan (east, north), how high its floor lies, and its parapet. */
  readonly outline: readonly Point[];
  readonly floor: number;
  readonly parapet: { readonly high: number; readonly thick: number };
  /** The slab that lies on the parapet: how far it stands out on both sides, and how thick it is. */
  readonly coping: { readonly over: number; readonly high: number };
  /** Sides of the outline (by the corner they begin at) that have no parapet: there one walks on. */
  readonly open?: readonly number[];
  /** How deep its walls go down at a place. */
  readonly foot: (east: number, north: number) => number;
}

/**
 * A terrace over its plan, corners as (east, north, high): the floor, round it a wall that ends as a parapet, and the
 * slabs on top. Loose faces, nine numbers each: in full precision, for a map counts in millions of metres.
 */
export function terrace(t: Terrace): { readonly floor: Float64Array; readonly walls: Float64Array; readonly coping: Float64Array } {
  const o = turned(t.outline) > 0 ? [...t.outline] : [...t.outline].reverse();
  const many = o.length;
  const open = new Set((t.open ?? []).map((i) => (turned(t.outline) > 0 ? i : many - 2 - i + (many - 2 - i < 0 ? many : 0))));
  const within = inside(o, t.parapet.thick);
  const [out, inn] = [inside(o, -t.coping.over), inside(o, t.parapet.thick + t.coping.over)];
  const [floor, walls, coping]: [number[], number[], number[]] = [[], [], []];
  for (const i of ears(o)) floor.push(o[i]![0], o[i]![1], t.floor);
  const quad = (a: Place, b: Place, c: Place, d: Place, to = walls): void => void to.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < many; i++) {
    const j = (i + 1) % many;
    const [a, b, c, d] = [o[i]!, o[j]!, within[j]!, within[i]!];
    const top = open.has(i) ? t.floor : t.floor + t.parapet.high;
    const under = open.has(i) ? top : top - t.coping.high;
    const [first, last] = [open.has((i + many - 1) % many), open.has(j)];
    // The outer side, from below the ground up, and the side towards those who walk there.
    quad([...a, t.foot(...a)], [...b, t.foot(...b)], [...b, under], [...a, under]);
    if (open.has(i)) continue;
    quad([...c, t.floor], [...d, t.floor], [...d, under], [...c, under]);
    // Where the parapet ends, its end.
    if (first) quad([...d, t.floor], [...a, t.floor], [...a, under], [...d, under]);
    if (last) quad([...b, t.floor], [...c, t.floor], [...c, under], [...b, under]);
    // The slab on it: its lower sides that stand out, its edges, its top.
    const [A, B, C, D] = [out[i]!, out[j]!, inn[j]!, inn[i]!];
    quad([...A, under], [...a, under], [...b, under], [...B, under], coping);
    quad([...d, under], [...D, under], [...C, under], [...c, under], coping);
    quad([...A, under], [...B, under], [...B, top], [...A, top], coping);
    quad([...C, under], [...D, under], [...D, top], [...C, top], coping);
    quad([...A, top], [...B, top], [...C, top], [...D, top], coping);
    if (first) quad([...D, under], [...A, under], [...A, top], [...D, top], coping);
    if (last) quad([...B, under], [...C, under], [...C, top], [...B, top], coping);
  }
  return { floor: Float64Array.from(floor), walls: Float64Array.from(walls), coping: Float64Array.from(coping) };
}
