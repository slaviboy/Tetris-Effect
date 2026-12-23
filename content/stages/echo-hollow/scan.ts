/**
 * The survey of the cave: where its points are. Pure TypeScript.
 *
 * Tens of thousands of lines of sight are cast from the player's eye through the distance field
 * (field.ts), and each leaves one point where it meets rock. Points strewn evenly over a picture
 * say nothing about what they lie on, so the survey works the way a laser scanner's does:
 *
 * - the lines run in rows, and each point is moved along its line of sight's column until it lies
 *   on a level course of the rock (a bed of the limestone, a ring round a column). Seen from the
 *   eye these courses bend over whatever they cross, which is what makes a round thing look round.
 *   On roofs and floors, where a level course would run anywhere, the rows are those of a second
 *   scanner lower down, and bend for the same reason;
 * - wherever one row steps from something near to something far, the edge between them is found by
 *   halving and drawn: columns, stalactites and draperies get an outline;
 * - the rest of the points goes to ridges and lips, to the waterline, and to the far galleries,
 *   which would otherwise be a handful of dots.
 *
 * The lake needs nothing of its own: a line of sight that meets the water goes on through the
 * mirrored cave (`Cave.look`), so the reflections have the same even density as the rock.
 */
import { EYE, FAR, randoms, type Cave, type Hit } from './field';

export interface ScanOptions {
  /** Points wanted, everything together. */
  readonly count: number;
  readonly seed: number;
  /** The picture surveyed, as tangents from the eye: to each side, down and up. */
  readonly side: number;
  readonly down: number;
  readonly up: number;
  /** Between these tangents from the middle the survey thickens from `thin` to full. */
  readonly calm: readonly [number, number];
  readonly thin: number;
  /** Share of the points kept deep in the lake, where the water returns little light. */
  readonly deep: number;
  /** Shares of all points that go to outlines and to ridges, shores and the distance. */
  readonly outlines: number;
  readonly ridges: number;
}

/** The surveyed points, one entry (or three) each. */
export interface Scan {
  readonly count: number;
  /** Where each is seen: under the lake for a reflection. */
  readonly place: Float32Array;
  /** Which way the real rock faces there. */
  readonly facing: Float32Array;
  /** Distance along the line of sight (over the water, for a reflection). */
  readonly far: Float32Array;
  /** 0 on open rock .. 1 on an outline, a ridge or a lip. */
  readonly edge: Float32Array;
  /** How open the rock is around it: 0 in a crevice .. 1. */
  readonly open: Float32Array;
  /** 0 for the rock itself; for a reflection the share of its light the water returns. */
  readonly mirror: Float32Array;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Share of the light still water returns to an eye that looks down at it with this slope (Schlick), lifted a little: a black lake shows more of itself. */
export function waterReturns(rise: number): number {
  const sin = Math.abs(rise) / Math.sqrt(1 + rise * rise);
  return 0.2 + 0.72 * (0.02 + 0.98 * (1 - sin) ** 5);
}

/** The courses of the rock lie a little out of level, as beds do. */
const DIP = { x: 0.05, z: 0.11 } as const;
/** Where the second scanner stands under the eye, for roofs and floors. */
const LOWER = 10;
/** How much of an edge a sheet or a slim stem is, all over. */
const THIN = 0.42;
/** Lines of sight, to the side and up, that share the open part of their way. */
const BUNDLE = 6;

class Points {
  count = 0;
  readonly place: Float32Array;
  readonly facing: Float32Array;
  readonly far: Float32Array;
  readonly edge: Float32Array;
  readonly open: Float32Array;
  readonly mirror: Float32Array;
  /** Where each stands in the picture (tangents), for its neighbours. */
  readonly sx: Float32Array;
  readonly sy: Float32Array;

  constructor(readonly room: number) {
    this.place = new Float32Array(room * 3);
    this.facing = new Float32Array(room * 3);
    this.far = new Float32Array(room);
    this.edge = new Float32Array(room);
    this.open = new Float32Array(room);
    this.mirror = new Float32Array(room);
    this.sx = new Float32Array(room);
    this.sy = new Float32Array(room);
  }
}

/** Expected share of the picture the thinning leaves (the survey's spacing follows from it). */
function meanShare(o: ScanOptions): number {
  let sum = 0;
  const n = 40;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += shareAt(o, -o.side + (2 * o.side * (i + 0.5)) / n, -o.down + ((o.up + o.down) * (j + 0.5)) / n);
  return sum / (n * n);
}

function shareAt(o: ScanOptions, across: number, rise: number): number {
  const calm = o.thin + (1 - o.thin) * smooth(o.calm[0], o.calm[1], Math.abs(across));
  return calm * (1 - (1 - o.deep) * smooth(0.15, 0.36, -rise));
}

/**
 * Surveys the cave, a row at a time: a generator, so that a world can let the page breathe between
 * its slices. Returns the points.
 */
export function* survey(cave: Cave, o: ScanOptions): Generator<void, Scan> {
  const rand = randoms(o.seed * 6361 + 29);
  const area = 2 * o.side * (o.up + o.down) * meanShare(o);
  const rowShare = Math.max(0.2, 1 - o.outlines - o.ridges);
  // Rows a quarter further apart than the points along them: they read as rows.
  const dx = Math.sqrt(area / (1.25 * Math.max(1, o.count) * rowShare));
  const pitch = 1.25 * dx;
  const pts = new Points(Math.ceil(o.count * 1.12) + 64);
  const hit: Hit = { x: 0, y: 0, z: 0 };
  const trial: Hit = { x: 0, y: 0, z: 0 };
  const kept: Hit = { x: 0, y: 0, z: 0 };
  const face: Hit = { x: 0, y: 0, z: 0 };

  const feel = (at: Hit, far: number): void => {
    cave.normal(at.x, cave.real(at.y), at.z, 0.22 + far * 0.0016, face);
  };
  /**
   * How sharp the rock is at a point: a step `h` into it from a ridge or a lip is not as deep in
   * the rock as a step from a flat. Where a longer step comes out on the other side the thing is
   * slim all over, a stem or a sheet, and has no ridge of its own.
   */
  const sharpness = (at: Hit, y: number, h: number): number => {
    const inside = cave.air(at.x - face.x * h, y - face.y * h, at.z - face.z * h);
    const ridge = Math.max(0, Math.min(1, ((inside + h) / h) * 2.7 - 0.32));
    if (ridge <= THIN) return ridge;
    const deep = 2.6 * h;
    return cave.air(at.x - face.x * deep, y - face.y * deep, at.z - face.z * deep) > -0.15 ? THIN : ridge;
  };
  /** Writes a point down with the way its rock faces (in `face`), how sharp and how open it is. */
  const record = (at: Hit, far: number, across: number, rise: number, edge: number): void => {
    if (pts.count >= pts.room) return;
    const i = pts.count++;
    const y = cave.real(at.y);
    pts.place[i * 3] = at.x;
    pts.place[i * 3 + 1] = at.y;
    pts.place[i * 3 + 2] = at.z;
    pts.facing[i * 3] = face.x;
    pts.facing[i * 3 + 1] = face.y;
    pts.facing[i * 3 + 2] = face.z;
    pts.far[i] = far;
    pts.edge[i] = edge >= 1 ? edge : Math.max(edge, sharpness(at, y, 0.42 + far * 0.0036));
    const w = 2.6;
    pts.open[i] = Math.max(0, Math.min(1, cave.air(at.x + face.x * w, y + face.y * w, at.z + face.z * w) / w));
    pts.mirror[i] = at.y < cave.lake ? waterReturns(rise) : 0;
    pts.sx[i] = across;
    pts.sy[i] = rise;
  };

  /** Which course of the rock a hit lies on (whole numbers are courses). */
  const course = (at: Hit, far: number, rise: number, level: boolean, ref: number): number =>
    level ? (rise + (at.y < cave.lake ? -LOWER : LOWER) / far) / pitch : (cave.real(at.y) + DIP.x * at.x + DIP.z * at.z) / (pitch * ref);

  // ---- The rows ----
  const rows = Math.max(1, Math.round((o.up + o.down) / pitch));
  const columns = Math.max(1, Math.round((2 * o.side) / dx));
  const rowStart = new Int32Array(rows + 1);
  // Lines of sight that run side by side share the open part of their way.
  const bundles = Math.ceil(columns / BUNDLE);
  const shared = new Float32Array(bundles);
  const width = Math.hypot((BUNDLE / 2 + 0.4) * dx, (BUNDLE / 2 + 0.2) * pitch);
  /** How steeply a line of sight runs into the rock at `hit` (negative). */
  const slant = (across: number, rise: number): number => (face.x * across + (hit.y < cave.lake ? -face.y : face.y) * rise - face.z) / Math.sqrt(across * across + rise * rise + 1);
  /** Where the plane of the rock at `hit` is met by the line (across, rise): written to `trial`; its distance, or -1. */
  const plane = (across: number, rise: number): number => {
    const up = hit.y < cave.lake ? -face.y : face.y;
    const depth = (face.x * (hit.x - EYE.x) + up * (hit.y - EYE.y) + face.z * (hit.z - EYE.z)) / (face.x * across + up * rise - face.z);
    if (!(depth > 0)) return -1;
    trial.x = EYE.x + across * depth;
    trial.y = EYE.y + rise * depth;
    trial.z = EYE.z - depth;
    return depth * Math.sqrt(across * across + rise * rise + 1);
  };
  for (let k = 0; k < rows; k++) {
    rowStart[k] = pts.count;
    if (k % BUNDLE === 0) for (let b = 0; b < bundles; b++) shared[b] = cave.clear(-o.side + (b + 0.5) * BUNDLE * dx, -o.down + (k + BUNDLE / 2) * pitch, width);
    const rowRise = -o.down + (k + 0.5) * pitch;
    for (let j = 0; j < columns; j++) {
      const across = -o.side + (j + 0.5 + (rand() - 0.5) * 0.7) * dx;
      if (rand() > shareAt(o, across, rowRise)) continue;
      let rise = rowRise + (rand() - 0.5) * 0.2 * pitch;
      let far = cave.look(across, rise, hit, Math.max(6, shared[Math.floor(j / BUNDLE)]! * 0.985 - 0.2), FAR, 4);
      if (far < 0) continue;
      feel(hit, far);
      let settled = false;
      const settle = (to: number): boolean => {
        const there = to === rise ? far : plane(across, to);
        if (!(there > 0) || Math.abs(there - far) > 0.06 * far + 1) return false;
        const t = cave.onto(across, to, there, slant(across, to), trial);
        if (t < 0 || Math.abs(t - far) > 0.06 * far + 1) return false;
        rise = to;
        far = t;
        hit.x = trial.x;
        hit.y = trial.y;
        hit.z = trial.z;
        return true;
      };
      if (far < 215) {
        // Onto the nearest course: on the plane of the rock here, how fast they pass; then there,
        // and the last little way onto the rock itself.
        const level = Math.abs(face.y) > 0.62;
        const ref = 2 ** (Math.round(Math.log2(far * (0.94 + 0.12 * rand())) * 2) / 2);
        const c0 = course(hit, far, rise, level, ref);
        const step = 0.3 * pitch;
        const far1 = plane(across, rise + step);
        const pace = far1 > 0 ? (course(trial, far1, rise + step, level, ref) - c0) / step : 0;
        const move = (Math.round(c0) + (rand() - 0.5) * 0.24 - c0) / pace;
        if (Number.isFinite(move) && Math.abs(move) < 0.75 * pitch) settled = settle(rise + move);
      }
      if (!settled) settle(rise);
      record(hit, far, across, rise, 0);
    }
    yield;
  }
  rowStart[rows] = pts.count;
  const base = pts.count;

  // ---- Outlines: where a row, or a column of the picture, steps from near to far. ----
  const steps = (i: number, j: number): boolean => Math.abs(pts.far[i]! - pts.far[j]!) > 0.055 * Math.min(pts.far[i]!, pts.far[j]!) + 1.4;
  const beside: number[] = [];
  const above: number[] = [];
  for (let k = 0; k < rows; k++) {
    let up = rowStart[k + 1]!;
    const upEnd = k + 2 <= rows ? rowStart[k + 2]! : up;
    for (let i = rowStart[k]!; i < rowStart[k + 1]!; i++) {
      if (i + 1 < rowStart[k + 1]! && pts.sx[i + 1]! - pts.sx[i]! < 2.4 * dx && steps(i, i + 1)) beside.push(i, i + 1);
      while (up + 1 < upEnd && Math.abs(pts.sx[up + 1]! - pts.sx[i]!) <= Math.abs(pts.sx[up]! - pts.sx[i]!)) up++;
      if (up < upEnd && Math.abs(pts.sx[up]! - pts.sx[i]!) < 0.8 * dx) {
        if (steps(i, up)) above.push(i, up);
        // The waterline: rock above, its reflection below, with no step between.
        else if (pts.mirror[i]! > 0 && pts.mirror[up]! === 0) above.push(-1 - i, up);
      }
    }
  }
  yield;
  /** Halves between a near point and a far one along one direction of the picture and records the last of the near rock. */
  const outline = (near: number, x0: number, y0: number, x1: number, y1: number, far: number): void => {
    const t0 = pts.far[near]!;
    // The edge is hardly further away than the last of the rock a row saw of it.
    const between = Math.min((t0 + far) / 2, t0 * 1.018 + 1.3);
    const from = Math.max(6, t0 * 0.985 - 1.2);
    let lo = 0;
    let hi = 1;
    let found = -1;
    for (let n = 0; n < 4; n++) {
      const mid = (lo + hi) / 2;
      const t = cave.look(x0 + (x1 - x0) * mid, y0 + (y1 - y0) * mid, trial, from, between);
      if (t > 0) {
        lo = mid;
        found = t;
        kept.x = trial.x;
        kept.y = trial.y;
        kept.z = trial.z;
      } else hi = mid;
    }
    if (found > 0) {
      feel(kept, found);
      record(kept, found, x0 + (x1 - x0) * lo, y0 + (y1 - y0) * lo, 1);
    } else pts.edge[near] = 1;
  };
  // Upright edges get a point between the rows as well, so that they close into lines.
  const wanted = beside.length + above.length / 2;
  const chance = Math.min(1, (o.count * o.outlines) / Math.max(1, wanted));
  for (let n = 0; n < beside.length; n += 2) {
    const a = beside[n]!;
    const b = beside[n + 1]!;
    const near = pts.far[a]! < pts.far[b]! ? a : b;
    const other = near === a ? b : a;
    const y = pts.sy[near]!;
    if (rand() < chance) outline(near, pts.sx[near]!, y, pts.sx[other]!, y, pts.far[other]!);
    if (rand() < chance) outline(near, pts.sx[near]!, y + 0.5 * pitch, pts.sx[other]!, y + 0.5 * pitch, pts.far[other]!);
    if (n % 512 === 0) yield;
  }
  for (let n = 0; n < above.length; n += 2) {
    if (rand() >= chance) continue;
    const shore = above[n]! < 0;
    const a = shore ? -1 - above[n]! : above[n]!;
    const b = above[n + 1]!;
    if (shore) {
      // Halve towards the water's edge itself.
      let lo = pts.sy[a]!;
      let hi = pts.sy[b]!;
      const x = (pts.sx[a]! + pts.sx[b]!) / 2;
      const from = Math.max(6, Math.min(pts.far[a]!, pts.far[b]!) * 0.95 - 3);
      let t = -1;
      for (let i = 0; i < 5; i++) {
        const mid = (lo + hi) / 2;
        t = cave.look(x, mid, trial, from);
        if (t > 0 && trial.y > cave.lake) hi = mid;
        else lo = mid;
      }
      if (t > 0 && Math.abs(trial.y - cave.lake) < 0.6) {
        feel(trial, t);
        record(trial, t, x, hi, 0.85);
      }
    } else {
      const near = pts.far[a]! < pts.far[b]! ? a : b;
      const other = near === a ? b : a;
      const x = pts.sx[near]!;
      outline(near, x, pts.sy[near]!, x, pts.sy[other]!, pts.far[other]!);
    }
    if (n % 512 === 0) yield;
  }

  // ---- The rest: ridges and lips, and the distance. ----
  const left = Math.max(0, o.count - pts.count);
  // Slim things have their outlines and stay in rows: strewn points would make a hood of a tip.
  const weight = (i: number): number => (smooth(THIN, 1, pts.edge[i]!) + 0.55 * smooth(140, 230, pts.far[i]!)) * shareAt(o, pts.sx[i]!, pts.sy[i]!);
  let total = 0;
  for (let i = 0; i < base; i++) total += weight(i);
  const each = left / Math.max(1e-6, total);
  let owed = 0;
  for (let i = 0; i < base; i++) {
    owed += Math.min(4, weight(i) * each);
    while (owed >= 1) {
      owed -= 1;
      const x = pts.sx[i]! + (rand() - 0.5) * 1.1 * dx;
      const y = pts.sy[i]! + (rand() - 0.5) * 1.1 * pitch;
      const t = cave.look(x, y, hit, Math.max(6, pts.far[i]! * 0.98 - 1.4), FAR, 4);
      if (t > 0) {
        feel(hit, t);
        const exact = cave.onto(x, y, t, slant(x, y), trial);
        record(exact > 0 ? trial : hit, exact > 0 ? exact : t, x, y, 0);
      }
    }
    if (i % 1024 === 0) yield;
  }

  const n = pts.count;
  return { count: n, place: pts.place.slice(0, n * 3), facing: pts.facing.slice(0, n * 3), far: pts.far.slice(0, n), edge: pts.edge.slice(0, n), open: pts.open.slice(0, n), mirror: pts.mirror.slice(0, n) };
}

/** The whole survey at once (tests). */
export function surveyNow(cave: Cave, o: ScanOptions): Scan {
  const run = survey(cave, o);
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
  }
}

/** The angle a point stands off the line of sight's axis, as a tangent to the side. */
export const acrossOf = (x: number, z: number): number => (x - EYE.x) / Math.max(1e-3, EYE.z - z);
