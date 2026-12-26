/**
 * The first morning of the volcano at Geldingadalir, worked out of a scan of it and of the heights of the
 * land before it (`scripts/build-eruption.ts` reads and writes the files; this is what it computes, and what
 * `eruption-shape.test.ts` holds).
 *
 * The site's own space: metres, x and z along the scan's axes with its origin, y up from the valley's old
 * floor. The lava has a thickness (the scan's heights less those of the land before), a heat (read off the
 * glowing photograph), a way it runs and a time after which it gets somewhere from the vents.
 */

/** A map of numbers over the site: squares of `step` metres, `x0`, `z0` the outer corner of the first one. */
export interface Field {
  readonly x0: number;
  readonly z0: number;
  readonly step: number;
  readonly wide: number;
  readonly high: number;
  readonly v: Float32Array;
}

export const fieldOf = (x0: number, z0: number, step: number, wide: number, high: number, fill = 0): Field => ({ x0, z0, step, wide, high, v: new Float32Array(wide * high).fill(fill) });

/** A field's value at a place, smooth between the middles of its squares; it stays level beyond the edge. */
export function at(f: Field, x: number, z: number): number {
  const u = Math.min(f.wide - 1.001, Math.max(0, (x - f.x0) / f.step - 0.5));
  const w = Math.min(f.high - 1.001, Math.max(0, (z - f.z0) / f.step - 0.5));
  const i = Math.floor(u);
  const j = Math.floor(w);
  const a = u - i;
  const b = w - j;
  const o = j * f.wide + i;
  return (f.v[o]! * (1 - a) + f.v[o + 1]! * a) * (1 - b) + (f.v[o + f.wide]! * (1 - a) + f.v[o + f.wide + 1]! * a) * b;
}

/** Fills a field from a rule. */
export function each(f: Field, rule: (x: number, z: number, k: number) => number): Field {
  for (let j = 0, k = 0; j < f.high; j++) for (let i = 0; i < f.wide; i++, k++) f.v[k] = rule(f.x0 + (i + 0.5) * f.step, f.z0 + (j + 0.5) * f.step, k);
  return f;
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- where the scan lies

/**
 * How the scan lies on the survey's map (ArcticDEM, EPSG:3413), found by laying its ground over the ground
 * of the map where no lava and no smoke is: to within 0.2 m. One unit of the scan is `unit` metres of the
 * map; on that projection a metre of Iceland is 1.022 metres long.
 */
export const LAID = { turn: -0.24396, unit: 47.3576, east: 1_111_309.7, north: -2_653_069.45, stretch: 1.022, rise: 46.156, leanX: 1.22151, leanZ: -0.81169, up: 255.3573 } as const;
/** Metres in a unit of the scan. */
export const UNIT = LAID.unit / LAID.stretch;
/** Height of the valley's old floor in the survey's heights. */
export const FLOOR = 246;

/** A place of the site on the survey's map. */
export function onMap(x: number, z: number): readonly [east: number, north: number] {
  const [c, s] = [Math.cos(LAID.turn) * LAID.stretch, Math.sin(LAID.turn) * LAID.stretch];
  return [LAID.east + x * c + z * s, LAID.north + x * s - z * c];
}

/** The same place on the Icelandic grid (ISN93), on which the map of the hills lies: both grids' numbers for one place, and the angle between them. */
export function onGrid(x: number, z: number): readonly [east: number, north: number] {
  const [e, n] = onMap(x, z);
  const [de, dn] = [(e - 1_111_466) / LAID.stretch, (n + 2_653_181) / LAID.stretch];
  const [c, s] = [Math.cos(GRIDS), Math.sin(GRIDS)];
  return [339_397.8 + de * c + dn * s, 380_265.5 - de * s + dn * c];
}
const GRIDS = (25.69 * Math.PI) / 180;

/** A corner of the scan in the site's space. */
export const fromScan = (x: number, y: number, z: number): readonly [number, number, number] => [x * UNIT, y * LAID.rise + x * LAID.leanX + z * LAID.leanZ + LAID.up - FLOOR, z * UNIT];

// ---------------------------------------------------------------- the photograph

/** The colours the photograph has for lava, from the black crust to the white of the vents, and how hot each of them is. */
const GLOWING: readonly (readonly [heat: number, r: number, g: number, b: number])[] = [
  [0, 46, 43, 52],
  [0.13, 88, 42, 48],
  [0.27, 150, 56, 62],
  [0.42, 214, 74, 56],
  [0.56, 248, 106, 50],
  [0.7, 255, 156, 50],
  [0.84, 255, 212, 84],
  [1, 255, 250, 226],
];

/**
 * How hot a point of the photograph is, 0..1: the place on the line of those colours that lies nearest to
 * its own. A camera sees hot rock as red first, then its red is full and the green rises, then the blue: so
 * the colour tells the heat where the brightness no longer does.
 */
export function heatOf(r: number, g: number, b: number): number {
  let [best, heat] = [Infinity, 0];
  for (let k = 0; k + 1 < GLOWING.length; k++) {
    const [h0, r0, g0, b0] = GLOWING[k]!;
    const [h1, r1, g1, b1] = GLOWING[k + 1]!;
    const [dr, dg, db] = [r1 - r0, g1 - g0, b1 - b0];
    const t = Math.min(1, Math.max(0, ((r - r0) * dr + (g - g0) * dg + (b - b0) * db) / (dr * dr + dg * dg + db * db)));
    const far = (r - r0 - dr * t) ** 2 + (g - g0 - dg * t) ** 2 + (b - b0 - db * t) ** 2;
    if (far < best) [best, heat] = [far, h0 + (h1 - h0) * t];
  }
  // What is no redder than it is blue does not glow: grey ground, grey smoke. Only the white of the vents is hot without a colour.
  return heat * Math.max(smooth(1.05, 1.35, r / Math.max(1, b)), r >= b * 0.93 ? smooth(650, 720, r + g + b) : 0);
}

/** Smoke that hangs over the ground: brighter than any of the ground here, and bluer. */
export const isSmoke = (r: number, g: number, b: number): boolean => b > r * 0.9 && (r + g + b) / 3 > 70;

// ---------------------------------------------------------------- working on fields

/** A field blurred by `metres` (three boxes one after the other, nearly a bell). Squares that are NaN count for nothing and are filled where they have neighbours. */
export function blurred(f: Field, metres: number): Field {
  const r = Math.max(1, Math.round(metres / f.step / 1.8));
  let sum = Float32Array.from(f.v, (v) => (Number.isNaN(v) ? 0 : v));
  let weight = Float32Array.from(f.v, (v) => (Number.isNaN(v) ? 0 : 1));
  const line = (src: Float32Array, n: number, stride: number, lines: number, jump: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      const o = l * jump;
      let run = 0;
      for (let k = -r; k <= r; k++) run += src[o + Math.min(n - 1, Math.max(0, k)) * stride]!;
      for (let k = 0; k < n; k++) {
        out[o + k * stride] = run / (2 * r + 1);
        run += src[o + Math.min(n - 1, k + r + 1) * stride]! - src[o + Math.max(0, k - r) * stride]!;
      }
    }
    return out;
  };
  for (let round = 0; round < 3; round++) {
    sum = line(line(sum, f.wide, 1, f.high, f.wide), f.high, f.wide, f.wide, 1);
    weight = line(line(weight, f.wide, 1, f.high, f.wide), f.high, f.wide, f.wide, 1);
  }
  return { ...f, v: sum.map((s, k) => (weight[k]! > 1e-4 ? s / weight[k]! : NaN)) };
}

/** Several channels of a picture whose holes (`known` 0) are filled from what is round them: from ever coarser pictures of it. */
export function filled(channels: readonly Float32Array[], known: Uint8Array, wide: number, high: number): Float32Array[] {
  if (wide <= 2 || high <= 2) {
    let n = 0;
    const sum = channels.map(() => 0);
    for (let k = 0; k < known.length; k++)
      if (known[k]) {
        n++;
        channels.forEach((c, q) => (sum[q]! += c[k]!));
      }
    return channels.map((c, q) => c.map((v, k) => (known[k] ? v : n ? sum[q]! / n : 0)));
  }
  const [w, h] = [Math.ceil(wide / 2), Math.ceil(high / 2)];
  const small = channels.map(() => new Float32Array(w * h));
  const some = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let n = 0;
      for (let b = 0; b < 2; b++)
        for (let a = 0; a < 2; a++) {
          const [x, y] = [i * 2 + a, j * 2 + b];
          if (x >= wide || y >= high || !known[y * wide + x]) continue;
          n++;
          channels.forEach((c, q) => (small[q]![j * w + i]! += c[y * wide + x]!));
        }
      if (n) {
        some[j * w + i] = 1;
        for (const c of small) c[j * w + i]! /= n;
      }
    }
  const under = filled(small, some, w, h);
  return channels.map((c, q) => {
    const out = c.slice();
    for (let j = 0; j < high; j++)
      for (let i = 0; i < wide; i++) {
        const k = j * wide + i;
        if (known[k]) continue;
        const [x, y] = [Math.min(w - 1, Math.max(0, i / 2 - 0.25)), Math.min(h - 1, Math.max(0, j / 2 - 0.25))];
        const [i0, j0] = [Math.min(w - 2, Math.floor(x)), Math.min(h - 2, Math.floor(y))];
        const [a, b] = [x - i0, y - j0];
        const u = under[q]!;
        out[k] = (u[j0 * w + i0]! * (1 - a) + u[j0 * w + i0 + 1]! * a) * (1 - b) + (u[(j0 + 1) * w + i0]! * (1 - a) + u[(j0 + 1) * w + i0 + 1]! * a) * b;
      }
    return out;
  });
}

/**
 * Gives an edge a slope to stand on: every square that `may` be changed becomes at least as high as its
 * neighbours less `fall` a metre. The scan has the crest of the cone, but smoke instead of its far side.
 */
export function sloped(f: Field, may: Uint8Array, fall: number): Field {
  const v = f.v.slice();
  const [w, h] = [f.wide, f.high];
  const [one, two] = [fall * f.step, fall * f.step * Math.SQRT2];
  for (let round = 0; round < 3; round++)
    for (const way of [1, -1])
      for (let j0 = 1; j0 < h - 1; j0++)
        for (let i0 = 1; i0 < w - 1; i0++) {
          const [i, j] = way > 0 ? [i0, j0] : [w - 1 - i0, h - 1 - j0];
          const k = j * w + i;
          if (!may[k]) continue;
          v[k] = Math.max(v[k]!, v[k - way]! - one, v[k - way * w]! - one, v[k - way * (w + 1)]! - two, v[k - way * (w - 1)]! - two);
        }
  return { ...f, v };
}

// ---------------------------------------------------------------- how the lava runs

/**
 * When something that spreads from `starts` with the speed of every square (metres a second) gets to each
 * square: a front that runs down fast channels and creeps over crust (fast marching). Infinity where the
 * speed is 0.
 */
export function arrival(speed: Field, starts: readonly (readonly [x: number, z: number])[]): Field {
  const { wide: w, high: h, step } = speed;
  const time = new Float32Array(w * h).fill(Infinity);
  const done = new Uint8Array(w * h);
  const heap: number[] = [];
  const key: number[] = [];
  const push = (k: number, t: number): void => {
    let i = heap.length;
    heap.push(k);
    key.push(t);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (key[up]! <= t) break;
      heap[i] = heap[up]!;
      key[i] = key[up]!;
      i = up;
    }
    heap[i] = k;
    key[i] = t;
  };
  const pop = (): number => {
    const first = heap[0]!;
    const [k, t] = [heap.pop()!, key.pop()!];
    if (heap.length > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && key[c + 1]! < key[c]!) c++;
        if (key[c]! >= t) break;
        heap[i] = heap[c]!;
        key[i] = key[c]!;
        i = c;
      }
      heap[i] = k;
      key[i] = t;
    }
    return first;
  };
  for (const [x, z] of starts) {
    const [i, j] = [Math.floor((x - speed.x0) / step), Math.floor((z - speed.z0) / step)];
    if (i < 0 || j < 0 || i >= w || j >= h) throw new Error(`a start lies outside the field: ${x}, ${z}`);
    time[j * w + i] = 0;
    push(j * w + i, 0);
  }
  const known = (i: number, j: number): number => (i < 0 || j < 0 || i >= w || j >= h ? Infinity : time[j * w + i]!);
  while (heap.length > 0) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    const [i, j] = [k % w, Math.floor(k / w)];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [u, v] = [i + a, j + b];
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const n = v * w + u;
      if (done[n] || !(speed.v[n]! > 0)) continue;
      const cost = step / speed.v[n]!;
      const across = Math.min(known(u - 1, v), known(u + 1, v));
      const down = Math.min(known(u, v - 1), known(u, v + 1));
      const [low, high] = across < down ? [across, down] : [down, across];
      // From one side only, or from two at once.
      const t = high - low >= cost ? low + cost : (low + high + Math.sqrt(2 * cost * cost - (high - low) ** 2)) / 2;
      if (t < time[n]!) {
        time[n] = t;
        push(n, t);
      }
    }
  }
  return { ...speed, v: time };
}

/** The way a front has run at every square: along its times' slope, smoothed over `metres` so that no two neighbours run against each other. */
export function wayOf(times: Field, metres: number): { readonly x: Field; readonly z: Field } {
  const { wide: w, high: h } = times;
  const [gx, gz] = [new Float32Array(w * h), new Float32Array(w * h)];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      const here = times.v[k]!;
      if (!Number.isFinite(here)) continue;
      const slope = (a: number, b: number): number => {
        const [l, r] = [Number.isFinite(a) ? a : here, Number.isFinite(b) ? b : here];
        return r - l;
      };
      const dx = slope(i > 0 ? times.v[k - 1]! : here, i < w - 1 ? times.v[k + 1]! : here);
      const dz = slope(j > 0 ? times.v[k - w]! : here, j < h - 1 ? times.v[k + w]! : here);
      const long = Math.hypot(dx, dz);
      if (long > 0) {
        gx[k] = dx / long;
        gz[k] = dz / long;
      }
    }
  const [x, z] = [blurred({ ...times, v: gx }, metres), blurred({ ...times, v: gz }, metres)];
  for (let k = 0; k < w * h; k++) {
    const long = Math.hypot(x.v[k]!, z.v[k]!);
    // Where two streams part or meet it stands still: there the length stays under one.
    const to = long > 1e-6 ? Math.min(1, long * 1.6) / long : 0;
    x.v[k]! *= to;
    z.v[k]! *= to;
  }
  return { x, z };
}

// ---------------------------------------------------------------- the lava's light on the land

/** A piece of lava that shines: where, how strongly, and to which group it counts. */
export interface Glow {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Light on a surface one metre away that looks at it. */
  readonly power: number;
  readonly group: number;
  /** A flat stream shines upward and little to its sides; a fountain to all sides alike. */
  readonly flat: boolean;
}

/** The heat of a field gathered into pieces of `cell` metres. A square of heat 1 shines with `strength` a square metre. */
export function gathered(heat: Field, high: (x: number, z: number) => number, cell: number, group: (x: number, z: number) => number, strength = 1): Glow[] {
  const per = Math.max(1, Math.round(cell / heat.step));
  const out: Glow[] = [];
  for (let j = 0; j < heat.high; j += per)
    for (let i = 0; i < heat.wide; i += per) {
      let [sum, sx, sz] = [0, 0, 0];
      for (let b = j; b < Math.min(heat.high, j + per); b++)
        for (let a = i; a < Math.min(heat.wide, i + per); a++) {
          // What glows twice as hot shines far more than twice as much.
          const p = Math.max(0, heat.v[b * heat.wide + a]!) ** 2.2;
          sum += p;
          sx += p * (a + 0.5);
          sz += p * (b + 0.5);
        }
      if (sum * heat.step ** 2 < 0.02) continue;
      const [x, z] = [heat.x0 + (sx / sum) * heat.step, heat.z0 + (sz / sum) * heat.step];
      out.push({ x, y: high(x, z) + 0.4, z, power: sum * heat.step ** 2 * strength, group: group(x, z), flat: true });
    }
  return out;
}

const NEAR = 11;

/**
 * The light that arrives at a place from pieces of lava, hills in between taken into account: for every
 * group a vector (towards where most of it comes from, as long as it is strong), three numbers each.
 */
export function lightAt(x: number, y: number, z: number, glows: readonly Glow[], land: (x: number, z: number) => number, out: Float32Array, steps = 14): Float32Array {
  out.fill(0);
  for (const g of glows) {
    const [dx, dy, dz] = [g.x - x, g.y - y, g.z - z];
    const far2 = dx * dx + dy * dy + dz * dz;
    const far = Math.sqrt(far2);
    if (far < 0.5) continue;
    let seen = 1;
    // How deep the line of sight dips into a hill, against how wide the glowing piece is seen: soft edges.
    for (let k = 1; k < steps && seen > 0; k++) {
      const t = (k / steps) ** 1.4;
      const over = y + dy * t - land(x + dx * t, z + dz * t);
      const wide = 0.25 + 3 * t;
      if (over < wide) seen = Math.min(seen, Math.max(0, over / wide + (k < 3 ? 0.6 : 0.15)));
    }
    if (seen <= 0) continue;
    const shines = g.flat ? 0.3 + 0.7 * Math.max(0, -dy / far) : 1;
    // Nearer than `NEAR` a piece is no point any more: it lies beside or under the place and shines past it.
    const e = (g.power * shines * seen) / Math.max(far2, NEAR ** 2) / far;
    out[g.group * 3]! += dx * e;
    out[g.group * 3 + 1]! += dy * e;
    out[g.group * 3 + 2]! += dz * e;
  }
  return out;
}

// ---------------------------------------------------------------- the land as a mesh

export interface FanOptions {
  /** Where the viewer's eye is, and the way it looks (radians, 0 = -z, to the right positive). */
  readonly eye: readonly [x: number, y: number, z: number];
  readonly ahead: number;
  /** Radians to each side of straight ahead that get `share` of the triangles: what a screen shows. The rest goes round behind the viewer, and may be four times as rough. */
  readonly front: number;
  readonly share: number;
  /** Metres from under the eye to where it begins and ends. */
  readonly near: number;
  readonly far: number;
  /** Largest error one may see, in radians. */
  readonly error: number;
  /** Squares along each side: a power of two. */
  readonly grid?: number;
}

export interface Fan {
  /** Three numbers a corner, in the site's space. */
  readonly position: Float32Array;
  readonly index: Uint32Array;
}

/**
 * The land as a fan of triangles round the viewer, fine where the eye would see a difference and coarse
 * where it would not (a right-angled triangle is halved until it lies within `error` of the land, as seen
 * from the eye), without what hides behind the hills.
 */
export function fanOf(land: (x: number, z: number) => number, o: FanOptions): Fan {
  const n = o.grid ?? 1024;
  const s = n + 1;
  const grow = Math.log(o.far / o.near);
  const [px, py, pz] = [new Float32Array(s * s), new Float32Array(s * s), new Float32Array(s * s)];
  const hidden = new Uint8Array(s * s);
  const behind = new Uint8Array(s);
  for (let i = 0; i < s; i++) {
    const u = (i / n - 0.5) * 2;
    const off = Math.abs(u) <= o.share ? (Math.abs(u) / o.share) * o.front : o.front + ((Math.abs(u) - o.share) / (1 - o.share)) * (Math.PI - o.front);
    behind[i] = off > o.front + 1e-6 ? 1 : 0;
    const turn = o.ahead + Math.sign(u) * off;
    const [dx, dz] = [Math.sin(turn), -Math.cos(turn)];
    let highest = -Infinity;
    for (let j = 0; j < s; j++) {
      const r = o.near * Math.exp((grow * j) / n);
      const k = j * s + i;
      const [x, z] = [o.eye[0] + dx * r, o.eye[2] + dz * r];
      const y = land(x, z);
      px[k] = x;
      py[k] = y;
      pz[k] = z;
      // Seen from a little higher than the eye: what is only just hidden stays.
      const rise = (y - o.eye[1] - 2) / r;
      hidden[k] = rise < highest - 0.004 ? 1 : 0;
      highest = Math.max(highest, rise);
    }
  }
  /** How far the middle of a line between two corners lies from the land there, as the eye sees it. */
  const wrong = (a: number, b: number, m: number): number => {
    if (hidden[m]) return 0;
    const [ex, ey, ez] = [(px[a]! + px[b]!) / 2 - px[m]!, (py[a]! + py[b]!) / 2 - py[m]!, (pz[a]! + pz[b]!) / 2 - pz[m]!];
    const [vx, vy, vz] = [px[m]! - o.eye[0], py[m]! - o.eye[1], pz[m]! - o.eye[2]];
    const r2 = vx * vx + vy * vy + vz * vz;
    const along = (ex * vx + ey * vy + ez * vz) / r2;
    return Math.sqrt(Math.max(0, ex * ex + ey * ey + ez * ez - along * along * r2) / r2) * (behind[m % s] ? 0.25 : 1);
  };
  // From the smallest triangles to the largest: an error is never smaller than those of its halves.
  const errors = new Float32Array(s * s);
  const total = n * n * 2 - 2;
  const parents = total - n * n;
  const corner = (t: number): [number, number, number, number] => {
    let id = t + 2;
    let [ax, ay, bx, by, cx, cy] = [0, 0, 0, 0, 0, 0];
    if (id & 1) bx = by = cx = n;
    else ax = ay = cy = n;
    while ((id >>= 1) > 1) {
      const [mx, my] = [(ax + bx) >> 1, (ay + by) >> 1];
      if (id & 1) [bx, by, ax, ay] = [ax, ay, cx, cy];
      else [ax, ay, bx, by] = [bx, by, cx, cy];
      [cx, cy] = [mx, my];
    }
    return [ax, ay, bx, by];
  };
  for (let t = total - 1; t >= 0; t--) {
    const [ax, ay, bx, by] = corner(t);
    const [mx, my] = [(ax + bx) >> 1, (ay + by) >> 1];
    const [cx, cy] = [mx + my - ay, my + ax - mx];
    const m = my * s + mx;
    let e = Math.max(errors[m]!, wrong(ay * s + ax, by * s + bx, m));
    if (t < parents) e = Math.max(e, errors[((ay + cy) >> 1) * s + ((ax + cx) >> 1)]!, errors[((by + cy) >> 1) * s + ((bx + cx) >> 1)]!);
    errors[m] = e;
  }
  const fresh = new Map<number, number>();
  const position: number[] = [];
  const index: number[] = [];
  const taken = (k: number): number => {
    let to = fresh.get(k);
    if (to === undefined) {
      fresh.set(k, (to = fresh.size));
      position.push(px[k]!, py[k]!, pz[k]!);
    }
    return to;
  };
  const split = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): void => {
    const [mx, my] = [(ax + bx) >> 1, (ay + by) >> 1];
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && errors[my * s + mx]! > o.error) {
      split(cx, cy, ax, ay, mx, my);
      split(bx, by, cx, cy, mx, my);
      return;
    }
    const [a, b, c] = [ay * s + ax, by * s + bx, cy * s + cx];
    // Behind the hills with all its corners and its middle: nobody sees it.
    if (hidden[a] && hidden[b] && hidden[c] && hidden[my * s + mx]) return;
    // Upwards: the grid runs to the right and away from the viewer.
    index.push(taken(a), taken(c), taken(b));
  };
  split(0, 0, n, n, n, 0);
  split(n, n, 0, 0, 0, n);
  return { position: Float32Array.from(position), index: Uint32Array.from(index) };
}
