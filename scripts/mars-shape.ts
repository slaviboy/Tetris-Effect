/**
 * The working part of `build-mars.ts`: plain numbers, no files and no network, so that it can be tested.
 * Laying narrow, sharp maps of heights over a wide, soft one, and the picture of the near ground as it is
 * seen from one fixed eye.
 */

/** The radius of Mars in metres, as the survey's maps of it have it, and the metres of one degree. */
export const MARS = 3_396_190;
export const DEGREE = (MARS * Math.PI) / 180;

/** The mean of what is known within `k` squares to each side; NaN where less than `least` of them are known. */
export function meanOver(v: Float32Array, n: number, k: number, least = 0): Float32Array {
  const [sum, count] = [new Float64Array(v.length), new Float64Array(v.length)];
  for (let j = 0; j < n; j++) {
    let [s, c] = [0, 0];
    for (let i = -k; i < n; i++) {
      const [come, go] = [i + k, i - k - 1];
      if (come < n && !Number.isNaN(v[j * n + come]!)) [s, c] = [s + v[j * n + come]!, c + 1];
      if (go >= 0 && !Number.isNaN(v[j * n + go]!)) [s, c] = [s - v[j * n + go]!, c - 1];
      if (i >= 0) [sum[j * n + i], count[j * n + i]] = [s, c];
    }
  }
  const out = new Float32Array(v.length);
  const enough = Math.max(1, least * (2 * k + 1) ** 2);
  for (let i = 0; i < n; i++) {
    let [s, c] = [0, 0];
    for (let j = -k; j < n; j++) {
      const [come, go] = [j + k, j - k - 1];
      if (come < n) [s, c] = [s + sum[come * n + i]!, c + count[come * n + i]!];
      if (go >= 0) [s, c] = [s - sum[go * n + i]!, c - count[go * n + i]!];
      if (j >= 0) out[j * n + i] = c >= enough - 0.5 ? s / c : NaN;
    }
  }
  return out;
}

/** The value in the middle of all that are known. */
export function middleOf(v: Float32Array): number {
  const known = v.filter((x) => !Number.isNaN(x)).sort();
  return known.length ? known[known.length >> 1]! : NaN;
}

/**
 * Bridges what is unknown (NaN) in `n` x `n` numbers: from the edges of a gap its values lead evenly over to
 * one another. (Means of ever larger squares, back down again, and then a while of settling.)
 */
export function bridged(v: Float32Array, n: number): Float32Array {
  const levels = [{ n, v: v.map((x) => (Number.isNaN(x) ? 0 : x)), w: v.map((x) => (Number.isNaN(x) ? 0 : 1)) }];
  for (let on = levels[0]!; on.n > 1; on = levels[levels.length - 1]!) {
    const m = Math.ceil(on.n / 2);
    const up = { n: m, v: new Float32Array(m * m), w: new Float32Array(m * m) };
    for (let j = 0; j < on.n; j++)
      for (let i = 0; i < on.n; i++) {
        const [o, k] = [(j >> 1) * m + (i >> 1), j * on.n + i];
        up.v[o]! += on.v[k]! * on.w[k]!;
        up.w[o]! += on.w[k]!;
      }
    for (let k = 0; k < up.v.length; k++) {
      if (up.w[k]! > 0) up.v[k]! /= up.w[k]!;
      up.w[k] = Math.min(1, up.w[k]!);
    }
    levels.push(up);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const [on, up] = [levels[l]!, levels[l + 1]!];
    const read = (i: number, j: number): number => up.v[Math.min(up.n - 1, Math.max(0, j)) * up.n + Math.min(up.n - 1, Math.max(0, i))]!;
    for (let j = 0; j < on.n; j++)
      for (let i = 0; i < on.n; i++) {
        const k = j * on.n + i;
        const w = on.w[k]!;
        if (w >= 1) continue;
        const [x, y] = [(i + 0.5) / 2 - 0.5, (j + 0.5) / 2 - 0.5];
        const [a, b] = [Math.floor(x), Math.floor(y)];
        const [s, t] = [x - a, y - b];
        const over = (read(a, b) * (1 - s) + read(a + 1, b) * s) * (1 - t) + (read(a, b + 1) * (1 - s) + read(a + 1, b + 1) * s) * t;
        on.v[k] = on.v[k]! * w + over * (1 - w);
      }
  }
  const out = levels[0]!.v;
  const open = Uint32Array.from(v.keys()).filter((k) => Number.isNaN(v[k]!));
  for (let round = 0; round < 60; round++)
    for (const k of open) {
      const i = k % n;
      const [l, r, u, d] = [i > 0 ? k - 1 : k, i < n - 1 ? k + 1 : k, k >= n ? k - n : k, k < n * (n - 1) ? k + n : k];
      out[k] = (out[l]! + out[r]! + out[u]! + out[d]!) / 4;
    }
  return out;
}

export interface Laid {
  readonly h: Float32Array;
  /** How much of the square is known in detail (0..1), and how many squares were thrown away as needles. */
  readonly known: number;
  readonly needles: number;
}

/**
 * Lays sharp maps that each cover a strip over a soft one that covers everything; all of them `n` squares of
 * `res` metres along a side, NaN where a map knows nothing. What a strip differs by from the soft map over
 * kilometres is an error of the strip, what it differs by over less is detail. An automatic map has needles
 * where it mistook one stone for another: they are cut out. Gaps in a strip are bridged, towards its edges
 * it counts less.
 */
export function laidOver(soft: Float32Array, strips: Iterable<Float32Array>, n: number, res: number): Laid {
  const [sum, weight, sure] = [new Float32Array(soft.length), new Float32Array(soft.length), new Float32Array(soft.length)];
  let needles = 0;
  for (const strip of strips) {
    const d = new Float32Array(soft.length);
    for (let i = 0; i < d.length; i++) d[i] = strip[i]! - soft[i]!;
    const mid = middleOf(d);
    if (Number.isNaN(mid)) continue;
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]! - mid) > 900) d[i] = NaN;
    const low = meanOver(d, n, Math.max(4, Math.round(3000 / res)), 0.05);
    for (let i = 0; i < d.length; i++) d[i] = d[i]! - (Number.isNaN(low[i]!) ? mid : low[i]!);
    // What is left is detail. Steep and far from the soft map at once: a needle, and what stands round it.
    const steep = new Float32Array(d.length);
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const o = j * n + i;
        steep[o] = Math.max(Math.abs(d[o + 1]! - d[o]!), Math.abs(d[o + n]! - d[o]!)) > 1.1 * res ? 1 : 0;
      }
    const near = Math.max(2, Math.round(260 / res));
    const many = meanOver(steep, n, near);
    const bad = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) bad[i] = Math.abs(d[i]!) > 110 && many[i]! * (2 * near + 1) ** 2 > 6 ? 1 : 0;
    const round = meanOver(bad, n, Math.max(2, Math.round(320 / res)));
    for (let i = 0; i < d.length; i++)
      if (round[i]! > 0.0005 && !Number.isNaN(d[i]!)) {
        d[i] = NaN;
        needles++;
      }
    // A gap that has the strip on all sides belongs to it; what lies outside does not.
    const reach = Math.max(2, Math.round(900 / res));
    const wide = meanOver(d.map((v) => (Number.isNaN(v) ? 0 : 1)), n, reach).map((v) => (v > 0 ? 1 : 0));
    const there = meanOver(wide, n, reach).map((v) => (v > 0.9995 ? 1 : 0));
    const whole = bridged(d, n);
    const inside = meanOver(there, n, reach);
    for (let i = 0; i < d.length; i++) {
      if (!there[i]) continue;
      const edge = Math.min(1, Math.max(0.02, inside[i]! * 2 - 1)) ** 2;
      // Where another strip knows the place this one's bridge counts for little.
      const w = edge * (Number.isNaN(d[i]!) ? 0.05 : 1);
      sum[i] = sum[i]! + whole[i]! * w;
      weight[i] = weight[i]! + w;
      sure[i] = sure[i]! + edge;
    }
  }
  const h = new Float32Array(soft.length);
  let known = 0;
  for (let i = 0; i < h.length; i++) {
    const w = weight[i]!;
    if (w > 0.17) known++;
    h[i] = soft[i]! + (w > 0 ? (sum[i]! / w) * Math.min(1, sure[i]! * 3) : 0);
  }
  return { h, known: known / h.length, needles };
}

/** `castRelief` drops the land away with the earth's roundness (and the bend of light in its air): what Mars, half as large, takes off besides, metres at a distance. */
export const bentAway = (d: number, earth = 2 * 6_371_000 * 1.15): number => d * d * (1 / (2 * MARS) - 1 / earth);

// ---------------------------------------------------------------- the near ground, painted as one eye sees it

const RAD = Math.PI / 180;

/** The picture of what lies round an eye: every direction from `-side` to `side` degrees has a column, every rise (height over distance) from `to` down to `from` a row. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly side: number;
  readonly from: number;
  readonly to: number;
}

/** Where a place lies in the picture, in points from its left and upper edge, and how far away it is over the ground. Metres from the eye: right, up, towards the viewer. */
export function seenAt(f: Frame, x: number, y: number, z: number): readonly [across: number, down: number, far: number] {
  const far = Math.hypot(x, z);
  return [(Math.atan2(x, -z) / RAD / f.side + 1) * 0.5 * f.width, ((f.to - y / far) / (f.to - f.from)) * f.height, far];
}

/** The way back. */
export function placeAt(f: Frame, across: number, down: number, far: number): readonly [x: number, y: number, z: number] {
  const a = ((across / f.width) * 2 - 1) * f.side * RAD;
  return [Math.sin(a) * far, (f.to - (down / f.height) * (f.to - f.from)) * far, -Math.cos(a) * far];
}

/** What is seen at every point of a picture: which face, and how near it is (the larger, the nearer). */
export interface Sheet {
  readonly wide: number;
  readonly high: number;
  readonly near: Float32Array;
  readonly face: Int32Array;
  /** Its left and right edge are two different places: not a picture that goes once round the eye. */
  readonly flat: boolean;
}
export const sheetOf = (wide: number, high: number, flat = false): Sheet => ({ wide, high, near: new Float32Array(wide * high).fill(-Infinity), face: new Int32Array(wide * high).fill(-1), flat });

/**
 * Draws faces into a sheet. `corner`: for every corner its place in the picture (points across and down) and
 * how near it is, a number that changes evenly over the picture: one over the distance for what an eye sees,
 * the height for what is seen from straight above. `turned`: only faces whose corners run this way round.
 */
export function draw(sheet: Sheet, corner: Float32Array, index: Uint32Array, may: (face: number) => boolean = () => true, turned: 1 | -1 | 0 = 0): void {
  const { wide, high, near, face, flat } = sheet;
  for (let t = 0; t < index.length / 3; t++) {
    const [a, b, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
    const [ax, ay, bx, by, cx, cy] = [corner[a]!, corner[a + 1]!, corner[b]!, corner[b + 1]!, corner[c]!, corner[c + 1]!];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (!(Math.abs(area) > 1e-9) || area * turned < 0) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(wide - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(high - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    // A face that goes once round the picture is one behind the eye.
    if (x1 < x0 || y1 < y0 || (!flat && Math.max(ax, bx, cx) - Math.min(ax, bx, cx) > wide / 2) || !may(t)) continue;
    const [na, nb, nc] = [corner[a + 2]!, corner[b + 2]!, corner[c + 2]!];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const sa = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
        const sb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        const sc = 1 - sa - sb;
        if (sa < -1e-6 || sb < -1e-6 || sc < -1e-6) continue;
        const n = sa * na + sb * nb + sc * nc;
        const o = y * wide + x;
        if (n > near[o]!) {
          near[o] = n;
          face[o] = t;
        }
      }
  }
}

/** The shares of a face's three corners in what is seen at a point of the sheet. `deep`: nearness is one over the distance (an eye), else a height (from above). */
export function sharesAt(sheet: Sheet, corner: Float32Array, index: Uint32Array, o: number, deep: boolean, out: Float64Array): void {
  const t = sheet.face[o]! * 3;
  const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
  const [ax, ay, bx, by, cx, cy] = [corner[a]!, corner[a + 1]!, corner[b]!, corner[b + 1]!, corner[c]!, corner[c + 1]!];
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  const [px, py] = [(o % sheet.wide) + 0.5, Math.floor(o / sheet.wide) + 0.5];
  let sa = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
  let sb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
  let sc = 1 - sa - sb;
  if (deep) {
    [sa, sb, sc] = [sa * corner[a + 2]!, sb * corner[b + 2]!, sc * corner[c + 2]!];
    const sum = sa + sb + sc;
    [sa, sb, sc] = [sa / sum, sb / sum, sc / sum];
  }
  out[0] = sa;
  out[1] = sb;
  out[2] = sc;
}

/** For every square that is known (not NaN) how many squares it is to the nearest one that is not, or to the edge of the map; 0 for the unknown. Good to a few percent (two sweeps over eight neighbours). */
export function inside(v: Float32Array, wide: number, high: number): Float32Array {
  const d = Float32Array.from(v, (x) => (Number.isNaN(x) ? 0 : 1e9));
  const reach = (i: number, j: number, from: readonly (readonly [number, number, number])[]): void => {
    const o = j * wide + i;
    if (d[o] === 0) return;
    let best = Math.min(d[o]!, i + 1, j + 1, wide - i, high - j);
    for (const [di, dj, far] of from) if (i + di >= 0 && i + di < wide && j + dj >= 0 && j + dj < high) best = Math.min(best, d[(j + dj) * wide + i + di]! + far);
    d[o] = best;
  };
  const back = [[-1, 0, 1], [0, -1, 1], [-1, -1, Math.SQRT2], [1, -1, Math.SQRT2]] as const;
  const on = back.map(([i, j, far]) => [-i, -j, far] as const);
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) reach(i, j, back);
  for (let j = high - 1; j >= 0; j--) for (let i = wide - 1; i >= 0; i--) reach(i, j, on);
  return d;
}

/** Beyond the edge of what is known (not NaN): the value of the nearest known square, and how many squares away it is. */
export function carriedOut(v: Float32Array, wide: number, high: number): { readonly v: Float32Array; readonly far: Float32Array } {
  const from = Int32Array.from(v, (x, k) => (Number.isNaN(x) ? -1 : k));
  const far = Float32Array.from(v, (x) => (Number.isNaN(x) ? Infinity : 0));
  const look = (i: number, j: number, di: number, dj: number): void => {
    const [x, y] = [i + di, j + dj];
    if (x < 0 || y < 0 || x >= wide || y >= high) return;
    const o = from[y * wide + x]!;
    if (o < 0) return;
    const d = Math.hypot((o % wide) - i, Math.floor(o / wide) - j);
    if (d < far[j * wide + i]!) [far[j * wide + i], from[j * wide + i]] = [d, o];
  };
  for (let round = 0; round < 2; round++) {
    for (let j = 0; j < high; j++) {
      for (let i = 0; i < wide; i++) for (const [di, dj] of [[-1, 0], [0, -1], [-1, -1], [1, -1]] as const) look(i, j, di, dj);
      for (let i = wide - 1; i >= 0; i--) look(i, j, 1, 0);
    }
    for (let j = high - 1; j >= 0; j--) {
      for (let i = wide - 1; i >= 0; i--) for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) look(i, j, di, dj);
      for (let i = 0; i < wide; i++) look(i, j, -1, 0);
    }
  }
  return { v: Float32Array.from(from, (o) => (o < 0 ? NaN : v[o]!)), far };
}

/**
 * Numbers of a picture made even: every point takes the mean of those round it which lie about as far away
 * (`near` tells it of two of them), so the edge of a shadow is no staircase, and yet what stands before
 * something else keeps its outline. `reach`: points of the picture to every side.
 */
export function evened(data: Uint8Array, channels: number, [W, H]: readonly [number, number], reach: number, near: (a: number, b: number) => boolean): Uint8Array {
  const out = new Uint8Array(data);
  const share = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-(((k - reach) / (reach * 0.55)) ** 2)));
  const sum = new Float64Array(channels);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!near(k, k)) continue;
      sum.fill(0);
      let all = 0;
      for (let y = Math.max(0, j - reach); y <= Math.min(H - 1, j + reach); y++)
        for (let x = Math.max(0, i - reach); x <= Math.min(W - 1, i + reach); x++) {
          const o = y * W + x;
          if (!near(k, o)) continue;
          const w = share[y - j + reach]! * share[x - i + reach]!;
          for (let c = 0; c < channels; c++) sum[c]! += data[o * channels + c]! * w;
          all += w;
        }
      for (let c = 0; c < channels; c++) out[k * channels + c] = Math.round(sum[c]! / all);
    }
  return out;
}

/** What one layer has at a point of the picture: how far away it is, and how much of the ground there is its own (the shares of all layers over one place make one). */
export interface Piece {
  readonly far: number;
  readonly share: number;
}

/**
 * How much each layer has of a point of the picture. The nearest takes its share, the next one of what is
 * left; where the borders of two scans melt into one another both lie at the same place, and their shares
 * make one whichever of them is the nearer by a hair.
 */
export function sharedOut(pieces: readonly Piece[], out: Float64Array): number {
  let left = 1;
  out.fill(0);
  const order = pieces.map((_, k) => k).filter((k) => pieces[k]!.share > 0).sort((a, b) => pieces[a]!.far - pieces[b]!.far);
  for (const k of order) {
    const take = Math.min(left, pieces[k]!.share);
    out[k] = take;
    left -= take;
    if (left <= 1e-4) break;
  }
  return left;
}

/** The plane that lies closest to a few places (right, up, towards the viewer): its height in the middle (0, 0), how much it climbs for a metre to the right and towards the viewer, and how far the worst place lies off it. */
export function planeUnder(feet: readonly (readonly [x: number, y: number, z: number])[]): { readonly high: number; readonly lean: readonly [number, number]; readonly off: number } {
  // Three equations for three unknowns, solved by hand.
  const s = { n: feet.length, x: 0, z: 0, xx: 0, xz: 0, zz: 0, y: 0, xy: 0, zy: 0 };
  for (const [x, y, z] of feet) {
    s.x += x;
    s.z += z;
    s.xx += x * x;
    s.xz += x * z;
    s.zz += z * z;
    s.y += y;
    s.xy += x * y;
    s.zy += z * y;
  }
  const det = (m: readonly number[]): number => m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!);
  const all = det([s.n, s.x, s.z, s.x, s.xx, s.xz, s.z, s.xz, s.zz]);
  const high = det([s.y, s.x, s.z, s.xy, s.xx, s.xz, s.zy, s.xz, s.zz]) / all;
  const right = det([s.n, s.y, s.z, s.x, s.xy, s.xz, s.z, s.zy, s.zz]) / all;
  const near = det([s.n, s.x, s.y, s.x, s.xx, s.xy, s.z, s.xz, s.zy]) / all;
  return { high, lean: [right, near], off: Math.max(...feet.map(([x, y, z]) => Math.abs(high + right * x + near * z - y))) };
}
