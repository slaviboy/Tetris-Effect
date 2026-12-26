/**
 * What Ember Foundry's forge is made of, worked out in plain numbers (`build-forge.ts` reads the scans and
 * writes the models): how the scans stand together in one hall, which of their triangles can be seen at
 * all, and how the daylight that the photographs brought along is taken out of their colours again.
 */
import { CART, DOOR, EYE, FIRES, FURNACE, GROUPS, HAMMER, IRON_AT, LUMP_AT, TOWARDS, type Point, type Post, type Stand } from '../content/stages/ember-foundry/place.ts';
import type { Lamp, Mesh, Rays } from './light.ts';

/** The scan of the barn has units of its own and lies askew in them: how it comes into the hall's space. */
export const BARN: Stand = { scale: 0.048, turn: (-19.6 * Math.PI) / 180, at: [0, 98.5 * 0.048, 0] };

/** Two opposite corners of a box in a scan's own space. */
type Box = readonly [Point, Point];

/** A piece of a machine: the triangles of these materials that lie inside, and not outside, these boxes. */
export interface PartOf {
  /** What the names of its materials begin with; without it, all of them. */
  readonly materials?: readonly string[];
  readonly inside?: readonly Box[];
  readonly outside?: readonly Box[];
  /** Up to this height what lies flat is the ground it was scanned on. */
  readonly ground?: number;
  /** How many triangles it may keep. */
  readonly triangles: number;
  /** Width of its pictures. */
  readonly wide: number;
}

export interface Machine {
  readonly scan: string;
  readonly stand: Stand;
  /** The size all its pictures are brought to, and how many pixels of that make one of the new picture. */
  readonly size: number;
  readonly shrink: number;
  /** How far the light shape may be off the scan (metres). */
  readonly error: number;
  readonly parts: Readonly<Record<string, PartOf>>;
}

/** The steam hammer's ram, the rod it hangs on, and the wedge the museum has put under it. */
const RAM: Box = [[-0.19, 0.42, -0.26], [0.188, 1.385, 0.26]];
const ROD: Box = [[-0.06, 1.37, -0.07], [0.06, 1.87, 0.09]];
const WEDGE: Box = [[-0.13, 0.31, -0.16], [-0.02, 0.46, 0.04]];

/**
 * What stands in the hall. The hammer is the one great thing in it, at the left before the open door; the
 * furnace lies along the right wall, the end with its glowing doors towards the viewer; on the cart a
 * lump of iron comes from the hearth.
 */
export const MACHINES: Readonly<Record<string, Machine>> = {
  hammer: {
    scan: 'ramnas-steam-hammer',
    stand: HAMMER,
    size: 4096,
    shrink: 2,
    error: 0.0045,
    parts: {
      frame: { outside: [RAM, ROD, WEDGE], triangles: 60_000, wide: 2048 },
      ram: { inside: [RAM, ROD], triangles: 6_000, wide: 1024 },
    },
  },
  furnace: {
    scan: 'stromsberg-furnace',
    stand: FURNACE,
    size: 4096,
    shrink: 1,
    error: 0.004,
    parts: {
      // What lies in its pit and behind the wall of the hall is not taken along; nor are the bars of iron deep inside it, which nobody sees.
      body: { materials: ['Vallugn', 'Pipes'], outside: [[[-20, 0, -20], [20, 13.2, 20]], [[-20, 0, -20], [20, 30, 8.6]]], ground: 13.45, triangles: 90_000, wide: 4096 },
    },
  },
  cart: {
    scan: 'iron-smelt-cart',
    stand: CART,
    size: 2048,
    shrink: 2,
    error: 0.003,
    parts: {
      body: { materials: ['vagn2'], triangles: 16_000, wide: 1024 },
      lump: { materials: ['Smalta'], triangles: 5_000, wide: 1024 },
    },
  },
};

/** Round about the viewer: the camera sways a little, and nothing may be missing then. */
export const EYES: readonly Point[] = [[0, 0, 0], [-0.6, 0, 0], [0.6, 0, 0], [0, 0.35, 0], [0, -0.35, 0], [-0.45, 0.25, -0.5], [0.45, 0.25, -0.5], [-0.45, -0.25, 0.4], [0.45, -0.25, 0.4]].map(([x, y, z]) => [EYE[0] + x!, EYE[1] + y!, EYE[2] + z!] as const);

/** Whether a triangle lies in the wide cone the viewer looks into (the picture is 84 degrees wide on the widest screen, 42 high). */
export function inSight({ position: p, index }: Pick<Mesh, 'position' | 'index'>, t: number, wide = 52, high = 32): boolean {
  const [fx, fz] = [TOWARDS[0] - EYE[0], TOWARDS[2] - EYE[2]];
  const ahead = Math.atan2(fx, -fz);
  const up = Math.atan2(TOWARDS[1] - EYE[1], Math.hypot(fx, fz));
  for (let e = 0; e < 3; e++) {
    const i = index[t * 3 + e]! * 3;
    const [x, y, z] = [p[i]! - EYE[0], p[i + 1]! - EYE[1], p[i + 2]! - EYE[2]];
    let side = Math.atan2(x, -z) - ahead;
    side = Math.abs(Math.atan2(Math.sin(side), Math.cos(side)));
    if (side * 57.2958 < wide && Math.abs(Math.atan2(y, Math.hypot(x, z)) - up) * 57.2958 < high) return true;
  }
  return false;
}

export function lampsOf(): Lamp[] {
  const of = (name: (typeof GROUPS)[number]): number => GROUPS.indexOf(name);
  const out: Lamp[] = [
    { group: of('iron'), at: IRON_AT, size: 0.16, power: 1 },
    { group: of('lump'), at: LUMP_AT, size: 0.24, power: 1 },
    ...FIRES.map((at, i) => ({ group: of('fire1') + i, at, size: 0.32, power: 1 })),
  ];
  // The sky: a wall of light in the open door.
  const [rows, columns] = [3, 4];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < columns; c++) out.push({ group: of('sky'), at: [DOOR.x, DOOR.y0 + ((DOOR.y1 - DOOR.y0) * (r + 0.5)) / rows, DOOR.z0 + ((DOOR.z1 - DOOR.z0) * (c + 0.5)) / columns], facing: [1, 0, 0], size: 0.6, power: ((DOOR.y1 - DOOR.y0) * (DOOR.z1 - DOOR.z0)) / (rows * columns * Math.PI) });
  return out;
}

/** Puts a mesh where it stands, in place. */
export function stand(mesh: Pick<Mesh, 'position' | 'normal'>, { scale, turn, at }: Stand): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const { position: p, normal: n } = mesh;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]! * scale, p[i + 1]! * scale, p[i + 2]! * scale];
    p[i] = x * c + z * s + at[0];
    p[i + 1] = y + at[1];
    p[i + 2] = z * c - x * s + at[2];
    const [nx, nz] = [n[i]!, n[i + 2]!];
    n[i] = nx * c + nz * s;
    n[i + 2] = nz * c - nx * s;
  }
}

/** Draws the torn sides of a post out straight, in place: what lies round it is brought (almost) on to the sides of a squared timber. */
export function squared({ position: p, normal: n }: Pick<Mesh, 'position' | 'normal'>, post: Post, reach = 0.2, how = 0.86): number {
  let moved = 0;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]! - post.x, p[i + 1]!, p[i + 2]! - post.z];
    if (y <= post.low || y >= post.high || Math.abs(x) > post.wide + reach || Math.abs(z) > post.deep + reach) continue;
    const [u, v] = [x / post.wide, z / post.deep];
    const out = Math.max(Math.abs(u), Math.abs(v));
    if (out < 0.2) continue;
    // At its foot and at its head it goes over into what the scan has there.
    const by = how * smooth(post.low, post.low + 0.2, y) * smooth(post.high, post.high - 0.2, y);
    const to = (out + (1 - out) * by) / out;
    p[i] = post.x + x * to;
    p[i + 2] = post.z + z * to;
    const side = Math.abs(u) > Math.abs(v) ? [Math.sign(u), 0] : [0, Math.sign(v)];
    const facing = [n[i]! * (1 - by * 0.7) + side[0]! * by * 0.7, n[i + 1]! * (1 - by * 0.7), n[i + 2]! * (1 - by * 0.7) + side[1]! * by * 0.7];
    const long = Math.hypot(...facing) || 1;
    for (let c = 0; c < 3; c++) n[i + c] = facing[c]! / long;
    moved++;
  }
  return moved;
}

/**
 * The heart of a post: a timber a little thinner than the scan of it, which closes the cracks and the dents
 * where nobody has photographed it. All its corners have one place of the picture, `uv`: its colour.
 */
export function heart(post: Post, uv: readonly [number, number], top = post.high, share = 0.95, rows = 14): Mesh & { readonly uv: Float32Array } {
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (const [nx, nz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const)
    for (let r = 0; r <= rows; r++)
      for (const s of [-1, 1]) {
        const y = post.low - 0.1 + ((top - post.low + 0.1) * r) / rows;
        // Its left and right edge as one looks at the side: to the right is (nz, -nx).
        position.push(post.x + (nx + nz * s) * post.wide * share, y, post.z + (nz - nx * s) * post.deep * share);
        normal.push(nx, 0, nz);
        const at = position.length / 3 - 1;
        if (r > 0 && s === 1) index.push(at - 3, at - 2, at, at - 3, at, at - 1);
      }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), index: Uint32Array.from(index), uv: Float32Array.from({ length: (position.length / 3) * 2 }, (_, i) => uv[i % 2]!) };
}

/**
 * Presses what lies in a box flat on the floor, which falls from `level[0]` at its left side to `level[1]` at
 * its right one: only `rest` of its height stays. Towards the edge of the box less and less is pressed.
 */
export function pressed({ position: p, normal: n }: Pick<Mesh, 'position' | 'normal'>, [low, high]: readonly [Point, Point], level: readonly [number, number] = [0.035, -0.035], rest = 0.12, soft = 0.3): number {
  let many = 0;
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
    if (x < low[0] || x > high[0] || y < low[1] || y > high[1] || z < low[2] || z > high[2]) continue;
    const edge = Math.min(1, Math.min(x - low[0], high[0] - x, z - low[2], high[2] - z) / soft);
    const how = edge * edge * (3 - 2 * edge) * (1 - rest);
    const floor = level[0] + ((x - low[0]) / (high[0] - low[0])) * (level[1] - level[0]);
    p[i + 1] = y + (floor - y) * how;
    const [nx, ny, nz] = [n[i]! * (1 - how), n[i + 1]! * (1 - how) + how, n[i + 2]! * (1 - how)];
    const long = Math.hypot(nx, ny, nz) || 1;
    n[i] = nx / long;
    n[i + 1] = ny / long;
    n[i + 2] = nz / long;
    many++;
  }
  return many;
}

/** The triangles without the scraps that hang in the air: small pieces that touch nothing, higher up than `over`. `piece`: which piece each corner belongs to. */
export function withoutScraps({ position: p, index }: Pick<Mesh, 'position' | 'index'>, piece: Uint32Array, size = 0.35, over = 0.3): number[] {
  const box = new Map<number, [number, number, number, number, number, number]>();
  for (let i = 0; i < p.length / 3; i++) {
    let b = box.get(piece[i]!);
    if (!b) box.set(piece[i]!, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (let c = 0; c < 3; c++) {
      b[c] = Math.min(b[c]!, p[i * 3 + c]!);
      b[c + 3] = Math.max(b[c + 3]!, p[i * 3 + c]!);
    }
  }
  const out: number[] = [];
  for (let t = 0; t < index.length / 3; t++) {
    const b = box.get(piece[index[t * 3]!]!)!;
    if (b[1] < over || Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= size) out.push(t);
  }
  return out;
}

/**
 * The triangles that can be seen from at least one of these eyes, and those next to them, so that no crack
 * opens when the eye moves a little. A scan of a house has its outer walls and its tiles too: nobody ever
 * sees them from inside. What stands closer than `skip` before a surface does not count: a coarse copy of
 * the scene lies a little beside the real one.
 */
export function seenFrom(mesh: Mesh, scene: Rays, eyes: readonly Point[], off = 0.02, skip = 0): number[] {
  const { position: p, normal: n, index } = mesh;
  const triangles = index.length / 3;
  const near = new Uint8Array(p.length / 3);
  for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
    const middle = [0, 1, 2].map((k) => (p[a * 3 + k]! + p[b * 3 + k]! + p[c * 3 + k]!) / 3);
    const facing = [0, 1, 2].map((k) => n[a * 3 + k]! + n[b * 3 + k]! + n[c * 3 + k]!);
    const long = Math.hypot(...facing) || 1;
    let seen = false;
    // Its middle, and a point close to each corner.
    for (let q = 0; q < 4 && !seen; q++) {
      const corner = q === 0 ? undefined : [a, b, c][q - 1]!;
      const [x, y, z] = [0, 1, 2].map((k) => (corner === undefined ? middle[k]! : p[corner * 3 + k]! * 0.86 + middle[k]! * 0.14) + (facing[k]! / long) * off) as [number, number, number];
      for (const eye of eyes) {
        const [dx, dy, dz] = [eye[0] - x, eye[1] - y, eye[2] - z];
        if (dx * facing[0]! + dy * facing[1]! + dz * facing[2]! <= 0) continue;
        const d = Math.hypot(dx, dy, dz);
        const from = skip / d;
        if (scene.blocked(x + dx * from, y + dy * from, z + dz * from, dx / d, dy / d, dz / d, d - skip)) continue;
        seen = true;
        break;
      }
    }
    if (seen) near[a] = near[b] = near[c] = 1;
  }
  const out: number[] = [];
  for (let t = 0; t < triangles; t++) if (near[index[t * 3]!]! + near[index[t * 3 + 1]!]! + near[index[t * 3 + 2]!]! >= 2) out.push(t);
  return out;
}

/**
 * For every corner the first one that lies in the same place and looks the same way: a scan has several
 * wherever its picture is cut. The two sides of a hard edge stay two.
 */
export function welded({ position: p, normal: n }: Pick<Mesh, 'position' | 'normal'>, step = 1e-4): Uint32Array {
  const there = new Map<string, number[]>();
  const out = new Uint32Array(p.length / 3);
  for (let i = 0; i < out.length; i++) {
    const key = `${Math.round(p[i * 3]! / step)},${Math.round(p[i * 3 + 1]! / step)},${Math.round(p[i * 3 + 2]! / step)}`;
    const known = there.get(key);
    const at = known?.find((k) => n[k * 3]! * n[i * 3]! + n[k * 3 + 1]! * n[i * 3 + 1]! + n[k * 3 + 2]! * n[i * 3 + 2]! > 0.8);
    if (at === undefined) {
      if (known) known.push(i);
      else there.set(key, [i]);
    }
    out[i] = at ?? i;
  }
  return out;
}

/**
 * Evens out numbers of a mesh (`width` for every corner) over its edges, `passes` times: light that was
 * worked out with a few rays is a little different from corner to corner. Corners of a hard edge keep to
 * their own side.
 */
export function smoothed(mesh: Mesh, values: Float32Array, width: number, passes: number, same: Uint32Array = welded(mesh)): Float32Array {
  const { normal: n, index } = mesh;
  const corners = same.length;
  let from = values;
  for (let pass = 0; pass < passes; pass++) {
    const sum = new Float32Array(corners * width);
    const weight = new Float32Array(corners);
    const give = (to: number, of: number, w: number): void => {
      weight[to] = weight[to]! + w;
      for (let k = 0; k < width; k++) sum[to * width + k] = sum[to * width + k]! + from[of * width + k]! * w;
    };
    for (let i = 0; i < corners; i++) give(same[i]!, i, 1);
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!];
        const like = Math.max(0, n[a * 3]! * n[b * 3]! + n[a * 3 + 1]! * n[b * 3 + 1]! + n[a * 3 + 2]! * n[b * 3 + 2]!) ** 4;
        give(same[a]!, b, like * 0.5);
        give(same[b]!, a, like * 0.5);
      }
    const next = new Float32Array(corners * width);
    for (let i = 0; i < corners; i++) for (let k = 0; k < width; k++) next[i * width + k] = sum[same[i]! * width + k]! / weight[same[i]!]!;
    from = next;
  }
  return from;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A colour (linear) without what does not belong into a forge of 1880: the turquoise sheets on the barn's
 * floor and the blue paint of its side door become the dusty brown of old wood, as light and dark as they were.
 */
export function greyed(r: number, g: number, b: number): readonly [number, number, number] {
  const most = Math.max(g, b);
  const cold = most > 0 ? smooth(0.22, 0.48, (most - r) / most) * smooth(0.55, 0.8, b / most) : 0;
  if (cold === 0) return [r, g, b];
  const light = 0.3 * r + 0.55 * g + 0.15 * b;
  return [r + (light * 1.12 - r) * cold, g + (light * 0.98 - g) * cold, b + (light * 0.82 - b) * cold];
}

/** Which way a surface looks: up, down or to a side. Floor, roof and walls are different stuff, lit by different things. */
const sideOf = (ny: number): number => (ny > 0.6 ? 0 : ny < -0.35 ? 1 : 2);
const SIDES = 3;

/**
 * What each corner's colour has to be multiplied by, so that the hall looks lit the same everywhere: its
 * photographs were taken by daylight that fell in through the doors, and that light is painted into them.
 * `colour` is the picture's own (three numbers a corner, linear). The mean colour of the surroundings
 * (`wide` metres) is brought to the mean of everything that looks the same way; what is finer than that,
 * the stuff itself, stays.
 */
export function evenedOut(mesh: Mesh, colour: Float32Array, wide: number, strength = 0.9, most = 5): Float32Array {
  const { position: p, normal: n } = mesh;
  const corners = p.length / 3;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    if (p[i]! < low[i % 3]!) low[i % 3] = p[i]!;
    if (p[i]! > high[i % 3]!) high[i % 3] = p[i]!;
  }
  const size = [0, 1, 2].map((k) => Math.ceil((high[k]! - low[k]!) / wide) + 3) as [number, number, number];
  const cell = (x: number, y: number, z: number, side: number): number => (((z * size[1] + y) * size[0] + x) * SIDES + side) * 4;
  let grid = new Float32Array(size[0] * size[1] * size[2] * SIDES * 4);
  /** The eight places round a point, and how much of it each has. */
  const round = (i: number, each: (at: number, w: number) => void): void => {
    const f = [0, 1, 2].map((k) => (p[i * 3 + k]! - low[k]!) / wide + 1) as [number, number, number];
    const b = f.map(Math.floor) as [number, number, number];
    const side = sideOf(n[i * 3 + 1]!);
    for (let e = 0; e < 8; e++) {
      const o = [e & 1, (e >> 1) & 1, e >> 2] as const;
      const w = [0, 1, 2].reduce((m, k) => m * (o[k]! ? f[k]! - b[k]! : 1 - (f[k]! - b[k]!)), 1);
      if (w > 0) each(cell(b[0] + o[0], b[1] + o[1], b[2] + o[2], side), w);
    }
  };
  for (let i = 0; i < corners; i++)
    round(i, (at, w) => {
      for (let c = 0; c < 3; c++) grid[at + c] = grid[at + c]! + colour[i * 3 + c]! * w;
      grid[at + 3] = grid[at + 3]! + w;
    });
  // A little wider, so that no box shows.
  for (const step of [cell(1, 0, 0, 0), cell(0, 1, 0, 0), cell(0, 0, 1, 0)]) {
    const next = new Float32Array(grid.length);
    for (let i = 0; i < grid.length; i++) next[i] = grid[i]! * 0.5 + ((grid[i - step] ?? 0) + (grid[i + step] ?? 0)) * 0.25;
    grid = next;
  }
  const whole = new Float64Array(SIDES * 4);
  for (let i = 0; i < corners; i++) {
    const side = sideOf(n[i * 3 + 1]!) * 4;
    for (let c = 0; c < 3; c++) whole[side + c] = whole[side + c]! + colour[i * 3 + c]!;
    whole[side + 3] = whole[side + 3]! + 1;
  }
  const out = new Float32Array(corners * 3);
  for (let i = 0; i < corners; i++) {
    const mean = [0, 0, 0, 0];
    round(i, (at, w) => {
      for (let c = 0; c < 4; c++) mean[c] = mean[c]! + grid[at + c]! * w;
    });
    const side = sideOf(n[i * 3 + 1]!) * 4;
    for (let c = 0; c < 3; c++) {
      const want = whole[side + c]! / Math.max(1, whole[side + 3]!);
      const is = mean[c]! / Math.max(1e-6, mean[3]!);
      out[i * 3 + c] = Math.min(most, Math.max(1 / most, (want / Math.max(1e-4, is)) ** strength));
    }
  }
  return out;
}

/**
 * Lays numbers of a mesh's corners out in its picture: `width` numbers for every pixel, even between the
 * corners, and a few pixels on beyond the edge of each patch. Pixels nobody needs hold `none`.
 */
export function inPicture(uv: Float32Array, index: Uint32Array, values: Float32Array, width: number, wide: number, high: number, none: number, margin = 3): Float32Array {
  const out = new Float32Array(wide * high * width).fill(none);
  const known = new Uint8Array(wide * high);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    const [ax, ay, bx, by, cx, cy] = [uv[a * 2]! * wide - 0.5, uv[a * 2 + 1]! * high - 0.5, uv[b * 2]! * wide - 0.5, uv[b * 2 + 1]! * high - 0.5, uv[c * 2]! * wide - 0.5, uv[c * 2 + 1]! * high - 0.5];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(ax, bx, cx))), Math.min(wide - 1, Math.ceil(Math.max(ax, bx, cx)))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(ay, by, cy))), Math.min(high - 1, Math.ceil(Math.max(ay, by, cy)))];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        let [u, v] = area === 0 ? [1 / 3, 1 / 3] : [((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area];
        const inside = u >= -1e-3 && v >= -1e-3 && u + v <= 1.001;
        const at = y * wide + x;
        // A pixel on the edge belongs to the triangle whose inside it is; the others only fill what is left.
        if (!inside && known[at]) continue;
        if (!inside) {
          u = Math.min(1, Math.max(0, u));
          v = Math.min(1 - u, Math.max(0, v));
        }
        for (let k = 0; k < width; k++) out[at * width + k] = values[a * width + k]! * (1 - u - v) + values[b * width + k]! * u + values[c * width + k]! * v;
        known[at] = inside ? 2 : 1;
      }
  }
  for (let pass = 0; pass < margin; pass++) {
    const edge: number[] = [];
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const at = y * wide + x;
        if (known[at]) continue;
        const from = x > 0 && known[at - 1] ? at - 1 : x < wide - 1 && known[at + 1] ? at + 1 : y > 0 && known[at - wide] ? at - wide : y < high - 1 && known[at + wide] ? at + wide : -1;
        if (from >= 0) edge.push(at, from);
      }
    for (let i = 0; i < edge.length; i += 2) {
      for (let k = 0; k < width; k++) out[edge[i]! * width + k] = out[edge[i + 1]! * width + k]!;
      known[edge[i]!] = 1;
    }
  }
  return out;
}

/**
 * The way a scan's surface looks, as a picture: its own directions (x, y, z of the hall as red, green, blue,
 * -1..1 as 0..255) at every pixel, with the fine relief of `relief` in them (a picture of normals laid out
 * like the new one, green up). A shape made light keeps its corners in the picture, and so looks as finely
 * worked as the million triangles it was.
 */
export function surfaceIn(mesh: Mesh, uv: Float32Array, relief: Uint8Array, wide: number, high: number): Uint8Array {
  const { position: p, normal: n, index } = mesh;
  const corners = p.length / 3;
  // Along the picture's rows and up its columns, on the surface of every corner.
  const [along, up] = [new Float32Array(corners * 3), new Float32Array(corners * 3)];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    const [u1, v1, u2, v2] = [uv[b * 2]! - uv[a * 2]!, uv[b * 2 + 1]! - uv[a * 2 + 1]!, uv[c * 2]! - uv[a * 2]!, uv[c * 2 + 1]! - uv[a * 2 + 1]!];
    const flat = u1 * v2 - u2 * v1;
    if (Math.abs(flat) < 1e-14) continue;
    for (let k = 0; k < 3; k++) {
      const [e1, e2] = [p[b * 3 + k]! - p[a * 3 + k]!, p[c * 3 + k]! - p[a * 3 + k]!];
      // Weighed by the triangle's size: divided by the sign alone.
      const [du, dv] = [(e1 * v2 - e2 * v1) * Math.sign(flat), (e2 * u1 - e1 * u2) * Math.sign(flat)];
      for (const i of [a, b, c]) {
        along[i * 3 + k] = along[i * 3 + k]! + du;
        up[i * 3 + k] = up[i * 3 + k]! - dv;
      }
    }
  }
  const all = new Float32Array(corners * 9);
  for (let i = 0; i < corners; i++) {
    for (let k = 0; k < 3; k++) all[i * 9 + k] = n[i * 3 + k]!;
    for (const [from, to] of [[along, 3], [up, 6]] as const) {
      const [x, y, z] = [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];
      const off = x * n[i * 3]! + y * n[i * 3 + 1]! + z * n[i * 3 + 2]!;
      const s = [x - off * n[i * 3]!, y - off * n[i * 3 + 1]!, z - off * n[i * 3 + 2]!];
      const long = Math.hypot(...s) || 1;
      for (let k = 0; k < 3; k++) all[i * 9 + to + k] = s[k]! / long;
    }
  }
  const map = inPicture(uv, index, all, 9, wide, high, 0);
  const out = new Uint8Array(wide * high * 3).fill(128);
  for (let i = 0; i < wide * high; i++) {
    const [rx, ry, rz] = [relief[i * 3]! / 127.5 - 1, relief[i * 3 + 1]! / 127.5 - 1, relief[i * 3 + 2]! / 127.5 - 1];
    const v = [0, 1, 2].map((k) => map[i * 9 + k]! * rz + map[i * 9 + 3 + k]! * rx + map[i * 9 + 6 + k]! * ry);
    const long = Math.hypot(...v);
    if (long > 0) for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.round((v[k]! / long) * 127.5 + 127.5);
  }
  return out;
}

/** How much light counts as full in each group (what all but the brightest corners stay under), and the numbers as they are stored: the root of the share, 0..1. */
export function stored(light: Float32Array, groups: number, top = 0.995): { readonly full: number[]; readonly share: Float32Array } {
  const corners = light.length / groups;
  const share = new Float32Array(light.length);
  const full = Array.from({ length: groups }, (_, g) => {
    const lit = Float32Array.from({ length: corners }, (_, i) => light[i * groups + g]!).sort();
    const most = lit[Math.min(corners - 1, Math.floor(corners * top))]!;
    const by = most > 0 ? most : 1;
    for (let i = 0; i < corners; i++) share[i * groups + g] = Math.sqrt(Math.min(1, Math.max(0, light[i * groups + g]! / by)));
    return by;
  });
  return { full, share };
}
