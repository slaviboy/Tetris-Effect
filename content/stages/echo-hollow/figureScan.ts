/**
 * The survey of a model: where its points are. Pure TypeScript.
 *
 * Points strewn over a model say as little about its form as points strewn over rock (`scan.ts`),
 * so it is looked at in the same way. Its triangles are drawn into a fine grid of lines of sight
 * from the player's eye, which keeps the nearest of them, and then
 *
 * - rows of points are laid where level courses run over it, and bend over it as they do on rock;
 * - its edges get points of their own, closer together: where it ends before something further
 *   away, and where two of its faces meet. A crystal is its edges.
 *
 * What it hides itself, what lies under the water and what stands behind rock gets no points.
 */
import type { Matrix4 } from 'three/webgpu';
import { EYE, randoms } from './field';
import { waterReturns } from './scan';

/** The triangles of a model in its file's own space, each corner with the way the surface faces there. */
export interface Body {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly index: Uint32Array;
}

export interface FigureOptions {
  /** How far apart the points of a row stand, as a tangent from the eye; the rows stand a little further apart, the points of an edge a little closer. */
  readonly apart: number;
  /** The longest side of the thing in the world: what counts as a step from near to far follows from it. */
  readonly size: number;
  readonly lake: number;
  /** Its image in the lake instead of itself. */
  readonly mirrored: boolean;
  /** Turn between two faces (the length of the difference of their normals) from which their edge is drawn. */
  readonly crease: number;
  readonly seed: number;
  /** Whether rock stands before a point `far` away on this line of sight. */
  readonly hidden?: (across: number, rise: number, far: number) => boolean;
}

/** The points of all places of a model, one entry (or three) each. */
export interface FigurePoints {
  /** Where each is seen: under the lake for an image. */
  readonly place: number[];
  /** Which way the real thing faces there. */
  readonly facing: number[];
  readonly far: number[];
  /** 0 on an open face .. 1 on an outline. */
  readonly edge: number[];
  /** 0 for the thing itself; for its image the share of its light the water returns. */
  readonly mirror: number[];
  /** Which place it belongs to. */
  readonly which: number[];
}
export const noPoints = (): FigurePoints => ({ place: [], facing: [], far: [], edge: [], mirror: [], which: [] });

/** How much of a model one sees past the rock before it: a small picture of it, for its body, which would shine through rock that is only points. */
export interface Uncovered {
  /** The part of the picture it shows, as tangents: from the left and below, and how wide and how high. */
  readonly box: readonly [number, number, number, number];
  /** `UNCOVERED` rows of as many, from below: 0 where rock stands before the model, 255 where it is seen. */
  readonly seen: Uint8Array;
}
export const UNCOVERED = 48;

/** Cells of the grid along the distance of two points. */
const FINE = 4.5;
/** Rows stand this much further apart than the points along them: they read as rows. */
const ROWS = 1.3;
/** The points of an edge stand this much closer. */
const LINED = 0.78;
/** The courses lie a little out of level, as the rock's do. */
const DIP = { x: 0.05, z: 0.11 } as const;
/** A face more level than this has no courses: its rows are those of the picture. */
const FLAT = 0.8;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Surveys a model that stands at a place (`to`: from its file to the world) and adds its points to
 * `out`. Returns how much of it is seen.
 */
export function surveyFigure(body: Body, to: Matrix4, which: number, o: FigureOptions, out: FigurePoints): Uncovered {
  const corners = body.positions.length / 3;
  const cell = o.apart / FINE;
  // Every corner as the eye sees it: tangents to the side and up, and the share of its size it keeps (1 / depth).
  const su = new Float32Array(corners);
  const sv = new Float32Array(corners);
  const sw = new Float32Array(corners);
  const sn = new Float32Array(corners * 3);
  const m = to.elements;
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < corners; i++) {
    const [px, py, pz] = [body.positions[i * 3]!, body.positions[i * 3 + 1]!, body.positions[i * 3 + 2]!];
    const x = m[0]! * px + m[4]! * py + m[8]! * pz + m[12]!;
    const y = m[1]! * px + m[5]! * py + m[9]! * pz + m[13]!;
    const z = m[2]! * px + m[6]! * py + m[10]! * pz + m[14]!;
    const w = 1 / Math.max(0.5, EYE.z - z);
    su[i] = (x - EYE.x) * w;
    sv[i] = ((o.mirrored ? 2 * o.lake - y : y) - EYE.y) * w;
    sw[i] = w;
    const [nx, ny, nz] = [body.normals[i * 3]!, body.normals[i * 3 + 1]!, body.normals[i * 3 + 2]!];
    const [ax, ay, az] = [m[0]! * nx + m[4]! * ny + m[8]! * nz, m[1]! * nx + m[5]! * ny + m[9]! * nz, m[2]! * nx + m[6]! * ny + m[10]! * nz];
    const l = Math.hypot(ax, ay, az) || 1;
    sn[i * 3] = ax / l;
    sn[i * 3 + 1] = ay / l;
    sn[i * 3 + 2] = az / l;
    u0 = Math.min(u0, su[i]!);
    u1 = Math.max(u1, su[i]!);
    v0 = Math.min(v0, sv[i]!);
    v1 = Math.max(v1, sv[i]!);
  }
  if (!(u1 > u0) || !(v1 > v0)) return { box: [0, 0, 1, 1], seen: new Uint8Array(UNCOVERED ** 2).fill(255) };
  u0 -= 3 * cell;
  v0 -= 3 * cell;
  const w = Math.min(2400, Math.ceil((u1 - u0) / cell) + 4);
  const h = Math.min(2400, Math.ceil((v1 - v0) / cell) + 4);
  /** 1 / depth of the nearest thing in each cell; 0 where there is nothing. */
  const near = new Float32Array(w * h);
  const face = new Float32Array(w * h * 3);

  for (let t = 0; t + 2 < body.index.length; t += 3) {
    const a = body.index[t]!;
    const b = body.index[t + 1]!;
    const c = body.index[t + 2]!;
    const ax = (su[a]! - u0) / cell;
    const ay = (sv[a]! - v0) / cell;
    const bx = (su[b]! - u0) / cell;
    const by = (sv[b]! - v0) / cell;
    const cx = (su[c]! - u0) / cell;
    const cy = (sv[c]! - v0) / cell;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = i + 0.5;
        const y = j + 0.5;
        const kb = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
        const kc = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        const ka = 1 - kb - kc;
        if (ka < -1e-6 || kb < -1e-6 || kc < -1e-6) continue;
        const inverse = ka * sw[a]! + kb * sw[b]! + kc * sw[c]!;
        const at = j * w + i;
        if (inverse <= near[at]!) continue;
        // What is under the water shows nothing, neither itself nor an image.
        const seen = EYE.y + (v0 + y * cell) / inverse;
        if ((o.mirrored ? 2 * o.lake - seen : seen) < o.lake) continue;
        near[at] = inverse;
        for (let k = 0; k < 3; k++) face[at * 3 + k] = ka * sn[a * 3 + k]! + kb * sn[b * 3 + k]! + kc * sn[c * 3 + k]!;
      }
    }
  }

  for (let at = 0; at < w * h; at++) {
    if (near[at] === 0) continue;
    const l = Math.sqrt(face[at * 3]! ** 2 + face[at * 3 + 1]! ** 2 + face[at * 3 + 2]! ** 2) || 1;
    face[at * 3] = face[at * 3]! / l;
    face[at * 3 + 1] = face[at * 3 + 1]! / l;
    face[at * 3 + 2] = face[at * 3 + 2]! / l;
  }

  const rand = randoms(o.seed * 7919 + which * 101 + (o.mirrored ? 13 : 7));
  const jump = 0.03 * o.size + 0.02;
  const evenly = (a: number, b: number): boolean => a * b > 0 && Math.abs(a) < 2 * Math.abs(b) && Math.abs(b) < 2 * Math.abs(a);
  /**
   * Whether two cells `step` apart show one surface. Along a flat face 1 / depth changes evenly,
   * however steeply one looks along it: a step as large as the one before it or after it is no end.
   */
  const same = (at: number, step: number): boolean => {
    const [here, there] = [near[at]!, near[at + step]!];
    if (!(there > 0)) return false;
    if (Math.abs(1 / there - 1 / here) < jump) return true;
    const [before, after] = [near[at - step]!, near[at + 2 * step]!];
    return (before > 0 && evenly(before - here, here - there)) || (after > 0 && evenly(here - there, there - after));
  };
  /** Whether the thing ends between a cell and the one `step` further, or what is there is another part of it further away. */
  const ends = (at: number, step: number): boolean => !(near[at + step]! >= near[at]!) && !same(at, step);
  const turn = (a: number, b: number): number => {
    const x = face[a * 3]! - face[b * 3]!;
    const y = face[a * 3 + 1]! - face[b * 3 + 1]!;
    const z = face[a * 3 + 2]! - face[b * 3 + 2]!;
    return Math.sqrt(x * x + y * y + z * z);
  };

  /** How sharply the faces two cells to either side meet; a little more for the cell that lies right between them, so that the line is where the edge is. */
  const sharpness = (at: number, step: number): number => {
    if (!same(at, -2 * step) || !same(at, 2 * step)) return 0;
    const wide = turn(at - 2 * step, at + 2 * step);
    return wide < o.crease ? 0 : wide + 0.01 * turn(at - step, at + step);
  };

  // ---- Edges: the grid's cells that lie on one, how sharp each is. ----
  const across = new Float32Array(w * h);
  const upward = new Float32Array(w * h);
  for (let j = 2; j < h - 2; j++)
    for (let i = 2; i < w - 2; i++) {
      const at = j * w + i;
      if (near[at] === 0) continue;
      across[at] = sharpness(at, 1);
      upward[at] = sharpness(at, w);
    }
  const lined: { at: number; edge: number }[] = [];
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const at = j * w + i;
      if (near[at] === 0) continue;
      if (ends(at, -1) || ends(at, 1) || ends(at, -w) || ends(at, w)) {
        lined.push({ at, edge: 1 });
        continue;
      }
      // The sharpest cell across an edge stands for it, so that one edge is one line.
      const x = across[at]!;
      const y = upward[at]!;
      const sharp = Math.max(x, y);
      if (sharp === 0) continue;
      const top = x >= y ? x >= across[at - 1]! && x >= across[at + 1]! : y >= upward[at - w]! && y >= upward[at + w]!;
      if (top) lined.push({ at, edge: 0.45 + 0.5 * smooth(o.crease, o.crease + 0.6, sharp) });
    }
  for (let i = lined.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [lined[i], lined[j]] = [lined[j]!, lined[i]!];
  }
  lined.sort((a, b) => Math.round(b.edge * 6) - Math.round(a.edge * 6));

  // ---- Points, none too close to another. ----
  const gap = LINED * o.apart;
  const bucket = gap / Math.SQRT2;
  const bw = Math.ceil((w * cell) / bucket) + 1;
  const taken = new Map<number, [number, number]>();
  const free = (u: number, v: number, room: number): boolean => {
    const bi = Math.floor((u - u0) / bucket);
    const bj = Math.floor((v - v0) / bucket);
    for (let j = bj - 2; j <= bj + 2; j++)
      for (let i = bi - 2; i <= bi + 2; i++) {
        const there = taken.get(j * bw + i);
        if (there && (there[0] - u) ** 2 + (there[1] - v) ** 2 < room * room) return false;
      }
    return true;
  };
  const asked = new Float32Array(UNCOVERED ** 2);
  const clear = new Float32Array(UNCOVERED ** 2);
  const record = (at: number, u: number, v: number, inverse: number, edge: number): void => {
    const depth = 1 / inverse;
    const [x, y, z] = [EYE.x + u * depth, EYE.y + v * depth, EYE.z - depth];
    const far = Math.hypot(x - EYE.x, y - EYE.y, depth);
    const patch = Math.floor(((v - v0) / (h * cell)) * UNCOVERED) * UNCOVERED + Math.floor(((u - u0) / (w * cell)) * UNCOVERED);
    asked[patch] = asked[patch]! + 1;
    if (o.hidden?.(u, v, far)) return;
    clear[patch] = clear[patch]! + 1;
    out.place.push(x, y, z);
    out.facing.push(face[at * 3]!, face[at * 3 + 1]!, face[at * 3 + 2]!);
    out.far.push(far);
    out.edge.push(edge);
    out.mirror.push(o.mirrored ? waterReturns(v) : 0);
    out.which.push(which);
  };
  for (const { at, edge } of lined) {
    const [i, j] = [at % w, Math.floor(at / w)];
    const [u, v] = [u0 + (i + 0.5) * cell, v0 + (j + 0.5) * cell];
    if (!free(u, v, gap)) continue;
    taken.set(Math.floor((v - v0) / bucket) * bw + Math.floor((u - u0) / bucket), [u, v]);
    record(at, u, v, near[at]!, edge);
  }
  // Rows: up each column of the picture, a point wherever the next course is reached.
  const pitch = ROWS * o.apart;
  const home = EYE.z - m[14]!;
  const course = (at: number, u: number, v: number, level: boolean): number => {
    if (level) return v / pitch;
    const depth = 1 / near[at]!;
    const seen = EYE.y + v * depth;
    return ((o.mirrored ? 2 * o.lake - seen : seen) + DIP.x * (EYE.x + u * depth) + DIP.z * (EYE.z - depth)) / (pitch * home);
  };
  const flat = (at: number): boolean => Math.abs(face[at * 3 + 1]!) > FLAT;
  for (let k = 0; k * o.apart < w * cell; k++) {
    const u = u0 + (k + 0.5 + (rand() - 0.5) * 0.4) * o.apart;
    const i = Math.floor((u - u0) / cell);
    if (i < 0 || i >= w) continue;
    let last = -Infinity;
    for (let j = 0; j + 1 < h; j++) {
      const [at, over] = [j * w + i, (j + 1) * w + i];
      if (near[at] === 0 || !same(at, w)) continue;
      const v = v0 + (j + 0.5) * cell;
      const level = flat(at);
      const [a, b] = [course(at, u, v, level), course(over, u, v + cell, level)];
      if (Math.floor(a) === Math.floor(b)) continue;
      const t = Math.max(0, Math.min(1, (Math.max(Math.floor(a), Math.floor(b)) - a) / (b - a)));
      const here = v + t * cell;
      if (here - last < 0.55 * pitch || !free(u, here, 0.75 * gap)) continue;
      last = here;
      record(at, u, here, near[at]! + (near[over]! - near[at]!) * t, 0);
    }
  }
  return { box: [u0, v0, w * cell, h * cell], seen: spread(asked, clear) };
}

/** What was found at points, for the whole little picture: what no point fell on takes after its neighbours. */
function spread(asked: Float32Array, clear: Float32Array): Uint8Array {
  const n = UNCOVERED;
  let share = asked.map((a, i) => (a > 0 ? clear[i]! / a : -1));
  for (let turn = 0; turn < 4; turn++) {
    const next = share.slice();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        if (share[j * n + i]! >= 0) continue;
        let [sum, some] = [0, 0];
        for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          const [a, b] = [i + di, j + dj];
          if (a < 0 || b < 0 || a >= n || b >= n || share[b * n + a]! < 0) continue;
          sum += share[b * n + a]!;
          some++;
        }
        if (some > 0) next[j * n + i] = sum / some;
      }
    share = next;
  }
  return Uint8Array.from(share, (s) => (s < 0 ? 255 : Math.round(255 * s)));
}
