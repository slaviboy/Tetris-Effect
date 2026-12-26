/**
 * The working part of `build-watch.ts` (the Great Wall of "Ten Thousand Li"): the fine shape of the land,
 * the line of the Wall out of the outlines of the open map, and where things grow. Plain numbers, no files
 * and no network, so that it can be tested.
 */

export type Spot = readonly [x: number, y: number];

const TAU = Math.PI * 2;

/** A number from 0 to 1 that belongs to a cell of a grid: always the same one. */
export function chance(i: number, j: number, seed: number): number {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth noise from -1 to 1, one bump to a unit. */
export function noise(x: number, y: number, seed: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - i, y - j];
  const [u, v] = [a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10)];
  const slope = (p: number, q: number): number => {
    const turn = chance(i + p, j + q, seed) * TAU;
    return Math.cos(turn) * (a - p) + Math.sin(turn) * (b - q);
  };
  const low = slope(0, 0) + (slope(1, 0) - slope(0, 0)) * u;
  const high = slope(0, 1) + (slope(1, 1) - slope(0, 1)) * u;
  return (low + (high - low) * v) * 1.5;
}

/** Noise in several sizes, each half as large and half as strong as the one before. */
export function rough(x: number, y: number, sizes: number, seed: number): number {
  let [sum, strong] = [0, 0.5];
  for (let k = 0; k < sizes; k++) {
    sum += noise(x, y, seed + k * 17) * strong;
    x = x * 2.03 + 11.3;
    y = y * 2.03 - 7.7;
    strong *= 0.5;
  }
  return sum;
}

/**
 * One size of gullies on a slope: ribs and furrows that run down it, as water leaves them. Round every
 * corner of a grid stands a short wave across the slope, and the waves melt into each other, so that
 * furrows join on their way down. Returns the height (-1..1) and how it changes along x and y.
 */
export function furrows(x: number, y: number, downX: number, downY: number, seed: number): readonly [high: number, dx: number, dy: number] {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  // Across the slope: there the waves go up and down.
  const [sx, sy] = [-downY, downX];
  let [sum, dx, dy, all] = [0, 0, 0, 0];
  for (let q = -1; q <= 2; q++)
    for (let p = -1; p <= 2; p++) {
      const px = x - (i + p) - (chance(i + p, j + q, seed) - 0.5) * 0.8;
      const py = y - (j + q) - (chance(i + p, j + q, seed + 1) - 0.5) * 0.8;
      const near = Math.exp(-2 * (px * px + py * py));
      const wave = (px * sx + py * sy) * TAU;
      const rise = -Math.sin(wave) * TAU * near;
      sum += Math.cos(wave) * near;
      dx += rise * sx;
      dy += rise * sy;
      all += near;
    }
  return [sum / all, dx / all, dy / all];
}

export interface Fine {
  /** Metres from rib to rib of the largest gullies, and how many sizes there are, each half as large. */
  readonly size: number;
  readonly sizes: number;
  /** Metres of height to a metre of width, on a slope of 1 in 1. */
  readonly deep: number;
  readonly seed: number;
}

/**
 * The land between the points of a coarse map of heights: gullies that follow its slopes, each size
 * running into the larger one, and a little roughness. `slope` gives how the map rises along x and y;
 * `smallest` is the width in metres below which nothing can be seen.
 */
export function carved(x: number, y: number, slope: readonly [number, number], fine: Fine, smallest = 0): number {
  let [gx, gy] = slope;
  let [high, wide] = [0, fine.size];
  for (let k = 0; k < fine.sizes && wide > smallest; k++) {
    const steep = Math.hypot(gx, gy);
    // Nothing runs on level ground; on the steepest there is bare rock and no more than on a steep slope.
    const share = Math.min(1, Math.max(0, (steep - 0.08) / 0.5));
    const tall = wide * fine.deep * share;
    const [h, dx, dy] = furrows(x / wide, y / wide, gx / (steep + 1e-6), gy / (steep + 1e-6), fine.seed + k * 31);
    high += h * tall;
    gx += (dx * tall) / wide;
    gy += (dy * tall) / wide;
    wide /= 2;
  }
  return high;
}

/** A line with a point every so many metres; its ends stay where they are. */
export function evenly(line: readonly Spot[], step: number): Spot[] {
  const out: Spot[] = [line[0]!];
  let left = step;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1]!, line[k]!];
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = left;
    for (; at < far; at += step) out.push([a[0] + ((b[0] - a[0]) * at) / far, a[1] + ((b[1] - a[1]) * at) / far]);
    left = at - far;
  }
  const end = line[line.length - 1]!;
  const last = out[out.length - 1]!;
  if (Math.hypot(end[0] - last[0], end[1] - last[1]) > step * 0.3) out.push(end);
  else out[out.length - 1] = end;
  return out;
}

export const lengthOf = (line: readonly Spot[]): number => line.reduce((sum, p, k) => (k ? sum + Math.hypot(p[0] - line[k - 1]![0], p[1] - line[k - 1]![1]) : 0), 0);

/** Points along a line at even shares of its length, `parts` steps from its beginning to its end. */
function shared(line: readonly Spot[], parts: number): Spot[] {
  const own = lengthOf(line);
  const out: Spot[] = [];
  let [k, gone] = [1, 0];
  for (let n = 0; n <= parts; n++) {
    const want = (own * n) / parts;
    for (;;) {
      const step = Math.hypot(line[k]![0] - line[k - 1]![0], line[k]![1] - line[k - 1]![1]);
      if (k >= line.length - 1 || gone + step >= want) break;
      gone += step;
      k++;
    }
    const [a, b] = [line[k - 1]!, line[k]!];
    const share = Math.min(1, Math.max(0, (want - gone) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1)));
    out.push([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]);
  }
  return out;
}

/**
 * The middle line of a long thin shape that is drawn by its outline (a closed ring: the last point is the
 * first again or not). Its ends are the two corners from which both sides can be walked together and stay
 * nearest to each other.
 */
export function middleOf(ring: readonly Spot[], step = 4): Spot[] {
  const p = ring.slice();
  const [first, last] = [p[0]!, p[p.length - 1]!];
  if (p.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) p.pop();
  else return evenly(p, step);
  if (p.length < 4) return evenly(p, step);
  let [apart, best]: [number, [Spot[], Spot[]] | null] = [Infinity, null];
  const parts = Math.max(6, Math.round(lengthOf(p) / 2 / 8));
  for (let a = 0; a < p.length; a++)
    for (let b = a + 1; b < p.length; b++) {
      const sides: [Spot[], Spot[]] = [p.slice(a, b + 1), [...p.slice(b), ...p.slice(0, a + 1)].reverse()];
      const [one, other] = [lengthOf(sides[0]), lengthOf(sides[1])];
      if (Math.min(one, other) < 0.7 * Math.max(one, other)) continue;
      const [left, right] = [shared(sides[0], parts), shared(sides[1], parts)];
      const gap = left.reduce((sum, q, k) => sum + Math.hypot(q[0] - right[k]![0], q[1] - right[k]![1]), 0) / (parts + 1);
      if (gap < apart) [apart, best] = [gap, sides];
    }
  if (!best) return evenly(p, step);
  const fine = Math.max(2, Math.round(lengthOf(best[0]) / step));
  const [left, right] = [shared(best[0], fine), shared(best[1], fine)];
  return left.map((q, k) => [(q[0] + right[k]![0]) / 2, (q[1] + right[k]![1]) / 2]);
}

/**
 * Pieces of a wall put together into one line from a place on: always the piece that begins or ends
 * nearest to where the line has come to, turned the right way round, as long as the gap is no wider than
 * `gap` metres (the open map leaves out what has fallen; when it stood, it was whole).
 */
export function joinedFrom(start: Spot, pieces: readonly (readonly Spot[])[], gap: number, goesOn: (from: Spot, to: Spot) => boolean = () => true): Spot[] {
  const line: Spot[] = [start];
  const left = pieces.filter((p) => p.length > 1).slice();
  for (;;) {
    const at = line[line.length - 1]!;
    let [best, which, turned] = [gap, -1, false];
    left.forEach((p, k) => {
      for (const back of [false, true]) {
        const [near, end] = back ? [p[p.length - 1]!, p[0]!] : [p[0]!, p[p.length - 1]!];
        const far = Math.hypot(near[0] - at[0], near[1] - at[1]);
        if (far < best && goesOn(at, end)) [best, which, turned] = [far, k, back];
      }
    });
    if (which < 0) return line;
    const piece = left.splice(which, 1)[0]!;
    line.push(...(turned ? piece.slice().reverse() : piece));
  }
}

/** Softens the corners of a line without moving its ends: each point goes some of the way to the middle of its neighbours. */
export function eased(line: readonly Spot[], times: number): Spot[] {
  let now = line.slice();
  for (let n = 0; n < times; n++)
    now = now.map((p, k) => (k === 0 || k === now.length - 1 ? p : [p[0] * 0.5 + (now[k - 1]![0] + now[k + 1]![0]) * 0.25, p[1] * 0.5 + (now[k - 1]![1] + now[k + 1]![1]) * 0.25]));
  return now;
}

/**
 * Places for things that grow, never two in one cell of a jittered grid: `thick` says from 0 to 1 how much
 * of the ground at a place is taken.
 */
export function* sown(west: number, south: number, wide: number, high: number, cell: number, seed: number, thick: (x: number, y: number) => number): Generator<readonly [x: number, y: number, chance: number]> {
  const [across, up] = [Math.ceil(wide / cell), Math.ceil(high / cell)];
  for (let j = 0; j < up; j++)
    for (let i = 0; i < across; i++) {
      const x = west + (i + 0.1 + 0.8 * chance(i, j, seed)) * cell;
      const y = south + (j + 0.1 + 0.8 * chance(i, j, seed + 1)) * cell;
      if (chance(i, j, seed + 2) < thick(x, y)) yield [x, y, chance(i, j, seed + 3)];
    }
}

/** Each point as the middle of its neighbourhood, `soft` points wide, weighed by `w`; and how much weight there was. */
function spreadOut(v: Float32Array, w: Float32Array, wide: number, high: number, soft: number): readonly [value: Float32Array, weight: Float32Array] {
  const reach = Math.ceil(soft * 2.6);
  const bell = Float32Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-0.5 * ((k - reach) / soft) ** 2));
  let [a, b] = [v.map((x, k) => (w[k]! > 0 ? x * w[k]! : 0)), w];
  for (const [step, line, many, lines] of [
    [1, wide, wide, high],
    [wide, 1, high, wide],
  ] as const) {
    const [p, q] = [new Float32Array(v.length), new Float32Array(v.length)];
    for (let j = 0; j < lines; j++)
      for (let i = 0; i < many; i++) {
        let [sum, all] = [0, 0];
        for (let k = Math.max(-reach, -i); k <= Math.min(reach, many - 1 - i); k++) {
          const at = j * line + (i + k) * step;
          sum += a[at]! * bell[k + reach]!;
          all += b[at]! * bell[k + reach]!;
        }
        p[j * line + i * step] = sum;
        q[j * line + i * step] = all;
      }
    [a, b] = [p, q];
  }
  return [a.map((x, k) => (b[k]! > 1e-9 ? x / b[k]! : NaN)), b];
}

/**
 * The ground under what grows on it. `h` holds heights as they are seen from above, row by row, NaN where
 * nothing is known or where something else stands. A smooth surface is laid through them again and again, and
 * what sticks out of it counts for little the next time: so it sinks through the bushes to the ground between
 * them. `soft`: how many points wide it is smooth. What is unknown is filled from further and further away.
 */
export function bareGround(h: Float32Array, wide: number, high: number, soft: number): Float32Array {
  const known = h.map((v) => (Number.isFinite(v) ? 1 : 0));
  const flat = h.map((v) => (Number.isFinite(v) ? v : 0));
  let [floor] = spreadOut(flat, known, wide, high, soft);
  for (let n = 0; n < 24; n++) {
    const weight = known.map((k, at) => (k ? (flat[at]! > floor[at]! + 0.12 ? 0.02 : 1) : 0));
    [floor] = spreadOut(flat, weight, wide, high, soft);
  }
  let [sure] = [spreadOut(flat, known, wide, high, soft)[1]];
  const full = Math.max(...sure);
  // Further away for what is not known near by.
  for (let far = soft * 3; far < Math.max(wide, high); far *= 3) {
    const own = Float32Array.from(sure, (s) => Math.min(1, Math.max(0, (s / full - 0.04) / 0.2)));
    const [wider, weight] = spreadOut(
      floor.map((v) => (Number.isFinite(v) ? v : 0)),
      own,
      wide,
      high,
      far,
    );
    floor = floor.map((v, k) => (Number.isFinite(v) ? (Number.isFinite(wider[k]!) ? v * own[k]! + wider[k]! * (1 - own[k]!) : v) : wider[k]!));
    sure = sure.map((s, k) => Math.max(s, weight[k]! > 1e-6 ? full * 0.2 : 0));
  }
  return floor;
}

/** A picture of numbers (`channels` a point) whose unknown points take the mean of their known neighbours, `steps` points far. */
export function bled(from: Float32Array, channels: number, wide: number, high: number, known: (k: number) => boolean, steps: number): Float32Array {
  const out = Float32Array.from(from);
  const has = new Uint8Array(wide * high);
  let edge: number[] = [];
  for (let k = 0; k < has.length; k++) has[k] = known(k) ? 1 : 0;
  const round = (k: number): number[] => {
    const [x, y] = [k % wide, Math.floor(k / wide)];
    return [x > 0 ? k - 1 : -1, x < wide - 1 ? k + 1 : -1, y > 0 ? k - wide : -1, y < high - 1 ? k + wide : -1].filter((n) => n >= 0);
  };
  for (let k = 0; k < has.length; k++) if (!has[k] && round(k).some((n) => has[n])) edge.push(k);
  for (let s = 0; s < steps && edge.length; s++) {
    for (const k of edge) {
      const near = round(k).filter((n) => has[n] === 1);
      for (let c = 0; c < channels; c++) out[k * channels + c] = near.reduce((a, n) => a + out[n * channels + c]!, 0) / near.length;
    }
    // Only now do they count as known: every point of a step sees the same picture.
    for (const k of edge) has[k] = 1;
    const next = new Set<number>();
    for (const k of edge) for (const n of round(k)) if (!has[n]) next.add(n);
    edge = [...next];
  }
  return out;
}

/** A crack or a stain in a picture: the line it follows (points), and how far it reaches to both sides. */
export interface Seam {
  readonly along: readonly (readonly [x: number, y: number])[];
  readonly wide: number;
}

/** Fills up what lies so near to a line from what is beside it, in the picture itself. */
export function mended(picture: Float32Array, channels: number, wide: number, high: number, { along, wide: reach }: Seam): void {
  const room = Math.ceil(reach) + 2;
  const [xs, ys] = [along.map(([x]) => x), along.map(([, y]) => y)];
  const [left, top] = [Math.max(0, Math.floor(Math.min(...xs)) - room), Math.max(0, Math.floor(Math.min(...ys)) - room)];
  const [w, h] = [Math.min(wide, Math.ceil(Math.max(...xs)) + room + 1) - left, Math.min(high, Math.ceil(Math.max(...ys)) + room + 1) - top];
  const off = (k: number): number => {
    const [x, y] = [left + (k % w), top + Math.floor(k / w)];
    let least = Infinity;
    for (let i = 0; i + 1 < along.length; i++) {
      const [a, b] = [along[i]!, along[i + 1]!];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
      least = Math.min(least, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
    }
    return least;
  };
  const at = (k: number): number => ((top + Math.floor(k / w)) * wide + left + (k % w)) * channels;
  const piece = new Float32Array(w * h * channels);
  for (let k = 0; k < w * h; k++) for (let c = 0; c < channels; c++) piece[k * channels + c] = picture[at(k) + c]!;
  const full = bled(piece, channels, w, h, (k) => off(k) > reach, room * 2);
  for (let k = 0; k < w * h; k++) for (let c = 0; c < channels; c++) picture[at(k) + c] = full[k * channels + c]!;
}

/**
 * A colour of stone without the violet cast of the photographs: what is more violet than grey gets the green it lacks,
 * and stays as bright as it was. Strong colours stay what they are: a red leaf lacks green as well.
 */
export function plainStone(r: number, g: number, b: number): readonly [r: number, g: number, b: number] {
  const most = Math.max(r, g, b);
  const lacks = (r + b) / 2 - g;
  if (lacks <= 0) return [r, g, b];
  const strong = Math.min(1, Math.max(0, ((most - Math.min(r, g, b)) / most - 0.45) / 0.25));
  const green = g + lacks * 0.9 * (1 - strong * strong * (3 - 2 * strong));
  const light = (v: number): number => 0.2126 * r + 0.7152 * v + 0.0722 * b;
  const same = light(g) / light(green);
  return [r * same, green * same, b * same];
}

/**
 * The points of the pieces of a picture that hang alone in the empty sky and are no larger than `most` points: crowns
 * whose trunks are too thin to be drawn. What is thinner than `least` counts as empty; round a piece it goes with it.
 */
export function adrift(cover: Float32Array, wide: number, high: number, most: number, least = 0.4): number[] {
  const seen = new Uint8Array(cover.length);
  const out: number[] = [];
  /** The points at most `by` away from one of them. */
  const round = (at: number, by: number, each: (near: number) => void): void => {
    const [x, y] = [at % wide, Math.floor(at / wide)];
    for (let q = Math.max(0, y - by); q <= Math.min(high - 1, y + by); q++) for (let p = Math.max(0, x - by); p <= Math.min(wide - 1, x + by); p++) each(q * wide + p);
  };
  for (let start = 0; start < cover.length; start++) {
    if (seen[start] || cover[start]! < least) continue;
    const piece = [start];
    seen[start] = 1;
    for (let k = 0; k < piece.length; k++)
      round(piece[k]!, 1, (near) => {
        if (seen[near] || cover[near]! < least) return;
        seen[near] = 1;
        piece.push(near);
      });
    if (piece.length > most) continue;
    const all = new Set(piece);
    for (const at of piece) round(at, 2, (near) => cover[near]! < least && all.add(near));
    out.push(...all);
  }
  return out;
}

/**
 * Nearness (one over the distance) of the things one sees, for the eye that moves past them: a crown full of holes is
 * one thing. Gaps up to `gap` points across count as what is round them, and everything reaches `more` points further
 * than it does, over what is behind it.
 */
export function solid(near: Float32Array, wide: number, high: number, gap: number, more: number): Float32Array {
  const spread = (from: Float32Array, by: number, pick: (a: number, b: number) => number): Float32Array => {
    const [across, both] = [new Float32Array(from.length), new Float32Array(from.length)];
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        let best = from[y * wide + x]!;
        for (let q = Math.max(0, x - by); q <= Math.min(wide - 1, x + by); q++) best = pick(best, from[y * wide + q]!);
        across[y * wide + x] = best;
      }
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        let best = across[y * wide + x]!;
        for (let q = Math.max(0, y - by); q <= Math.min(high - 1, y + by); q++) best = pick(best, across[q * wide + x]!);
        both[y * wide + x] = best;
      }
    return both;
  };
  const half = Math.ceil(gap / 2);
  return spread(spread(near, half + more, Math.max), half, Math.min);
}
