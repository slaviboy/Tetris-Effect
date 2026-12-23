/**
 * The cave of Echo Hollow as a distance field: for any point of the air, how far the nearest rock
 * is. Pure TypeScript without imports: the scan, the glow-worms, the drips, the bats and the tests
 * all stand on this one rock.
 *
 * It is built the way such a place is: water opened a great hall with two bays and galleries that
 * lead off (`HALLS`, `GALLERIES`, joined smoothly and bent by slow noise so that no wall follows a
 * compass); banks of flowstone rise out of the lake in low steps (`BANKS`); columns stand where a
 * drip has worked longest (`COLUMNS`); stalactites hang in rows along the joints of the roof
 * (`JOINTS`), because that is where water comes through; and over everything lies a skin of
 * detail: folds and hanging tiers where flowstone has run, sharp-ribbed scoops where the rock is
 * bare.
 *
 * What the player looks at is placed the way it is seen: `across` is the tangent of the angle to
 * the side (0.21 the edge of the board, 0.31 of its boxes, 0.68 of a 16:9 picture, 0.90 of 21:9)
 * and `depth` the distance ahead of the camera, in world units.
 */

/** Where the camera stands in play (CameraRig at a pitch of one degree). */
export const EYE = { x: 0, y: 0.53, z: 30.37 } as const;
/** The deepest anything is looked for, along a line of sight. */
export const FAR = 430;

export interface Hit {
  x: number;
  y: number;
  z: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A tier of flowstone over one unit of height: widest at its lip, just above the next one's root. */
const tier = (beds: number): number => {
  const f = beds - Math.floor(beds);
  return (1 - f) * smooth(0, 0.14, f);
};

/** `Math.hypot` of two, the quick way: a march asks for it a few million times. */
const len2 = (a: number, b: number): number => Math.sqrt(a * a + b * b);

/** Smallest of two distances with the crease between them filled over `k` units. */
export function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** mulberry32, as the SDK's `seeded` (kept here so that the rock stands on its own). */
export function randoms(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Does all at once what is cut in slices for a loading page (tests). */
export function atOnce<T>(run: Generator<void, T>): T {
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
  }
}

/** World x and z of a place seen `across` (a tangent) at `depth`. */
export const seenAt = (across: number, depth: number): readonly [number, number] => [EYE.x + across * depth, EYE.z - depth];

// ---- Noise ------------------------------------------------------------------------------------

const TILE = 64;
const MASK = TILE - 1;

/**
 * A cube of noise that repeats every 8 units: three octaves baked into 64³ values, so that a
 * lookup costs one straight-line interpolation however fine the detail. About -1 to 1.
 */
export class NoiseTile {
  private readonly data = new Float32Array(TILE * TILE * TILE);

  constructor(seed: number) {
    const rand = randoms(seed * 48271 + 11);
    const data = this.data;
    for (const [cells, amp] of [[8, 0.58], [16, 0.28], [32, 0.14]] as const) {
      const lattice = new Float32Array(cells * cells * cells);
      for (let i = 0; i < lattice.length; i++) lattice[i] = (rand() * 2 - 1) * amp;
      const step = TILE / cells;
      const next = (i: number): number => (i + 1) % cells;
      const w = Float32Array.from({ length: step }, (_, i) => smooth(0, 1, i / step));
      for (let z = 0; z < TILE; z++) {
        const cz = Math.floor(z / step);
        const wz = w[z % step]!;
        const z0 = cz * cells * cells;
        const z1 = next(cz) * cells * cells;
        for (let y = 0; y < TILE; y++) {
          const cy = Math.floor(y / step);
          const wy = w[y % step]!;
          const y0 = cy * cells;
          const y1 = next(cy) * cells;
          const row = (z * TILE + y) * TILE;
          for (let cx = 0; cx < cells; cx++) {
            const x1 = next(cx);
            const a = (lattice[z0 + y0 + cx]! * (1 - wy) + lattice[z0 + y1 + cx]! * wy) * (1 - wz) + (lattice[z1 + y0 + cx]! * (1 - wy) + lattice[z1 + y1 + cx]! * wy) * wz;
            const b = (lattice[z0 + y0 + x1]! * (1 - wy) + lattice[z0 + y1 + x1]! * wy) * (1 - wz) + (lattice[z1 + y0 + x1]! * (1 - wy) + lattice[z1 + y1 + x1]! * wy) * wz;
            for (let i = 0; i < step; i++) data[row + cx * step + i]! += a + (b - a) * w[i]!;
          }
        }
      }
    }
  }

  at(x: number, y: number, z: number): number {
    const fx = x * 8;
    const fy = y * 8;
    const fz = z * 8;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const ty = fy - y0;
    const tz = fz - z0;
    const xa = x0 & MASK;
    const xb = (x0 + 1) & MASK;
    const ya = (y0 & MASK) << 6;
    const yb = ((y0 + 1) & MASK) << 6;
    const za = (z0 & MASK) << 12;
    const zb = ((z0 + 1) & MASK) << 12;
    const d = this.data;
    const a = d[za + ya + xa]! + (d[za + ya + xb]! - d[za + ya + xa]!) * tx;
    const b = d[za + yb + xa]! + (d[za + yb + xb]! - d[za + yb + xa]!) * tx;
    const c = d[zb + ya + xa]! + (d[zb + ya + xb]! - d[zb + ya + xa]!) * tx;
    const e = d[zb + yb + xa]! + (d[zb + yb + xb]! - d[zb + yb + xa]!) * tx;
    const f = a + (b - a) * ty;
    return f + (c + (e - c) * ty - f) * tz;
  }
}

// ---- The plan ----------------------------------------------------------------------------------

/** Rooms the water opened: squashed spheres of air (centre, then half-sizes). */
const HALLS: readonly { readonly at: readonly [number, number, number]; readonly half: readonly [number, number, number] }[] = [
  { at: [0, 2, -52], half: [88, 30, 118] },
  // Two bays, right and left, where the galleries begin.
  { at: [78, -2, -92], half: [46, 22, 46] },
  { at: [-74, 0, -118], half: [52, 24, 50] },
];

/** Galleries: tubes of air through points [x, y, z, radius]. The two at the sides run along the line of sight, so one looks deep into them. */
export const GALLERIES: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[-66, -4, -130, 20], [-80, -4, -166, 18], [-99, -3, -211, 15], [-119, -2, -262, 13.5], [-147, 0, -318, 12], [-192, 2, -352, 10]],
  [[62, -4, -122, 18], [76, -4, -160, 16], [94, -3, -206, 14], [116, -2, -258, 12.5], [129, 0, -312, 11], [120, 0, -372, 9]],
  [[4, -5, -150, 19], [-7, -5, -215, 14], [6, -4, -280, 12], [30, -2, -345, 9]],
  // A balcony high in the left wall.
  [[-66, 11, -52, 9], [-98, 13, -72, 8], [-126, 15, -104, 7]],
];

/** Columns: [across, depth, waist radius, depth of its folds]. */
export const COLUMNS: readonly (readonly [number, number, number, number])[] = [
  // The great column on the left, and a thin one behind its shoulder.
  [-0.59, 57, 4.5, 0.85],
  [-0.475, 67, 1.4, 0.35],
  // Two posts before each side gallery.
  [-0.335, 121, 3.0, 0.5],
  [-0.505, 133, 3.6, 0.55],
  [0.325, 138, 3.3, 0.5],
  [0.49, 127, 3.8, 0.55],
  // The twins on the right.
  [0.572, 77, 2.8, 0.5],
  [0.652, 84, 1.9, 0.4],
  // The edges of a wide picture.
  [0.845, 48, 2.4, 0.5],
  [-0.94, 71, 2.6, 0.5],
  [-0.8, 104, 3.9, 0.6],
  [0.765, 101, 3.7, 0.6],
  // Far behind the board.
  [-0.155, 172, 3.5, 0.5],
  [0.125, 188, 4.2, 0.55],
];

/** Banks and islands of flowstone: [across, depth, half-width, half-depth, height above the lake]. Between the two in front the lake lies open. */
export const BANKS: readonly (readonly [number, number, number, number, number])[] = [
  [-0.76, 45, 13, 12, 4.8],
  [-0.62, 58, 10, 10, 4.2],
  [0.79, 42, 13, 11, 4.4],
  [-0.98, 66, 21, 24, 6.5],
  [0.99, 63, 21, 22, 6.5],
  [0.612, 80, 10, 8, 3.4],
  [-0.505, 133, 10, 8, 3],
  [-0.335, 121, 8, 7, 2.8],
  [0.325, 138, 9, 7, 3],
  [0.49, 127, 10, 8, 3],
  [-0.82, 104, 17, 14, 4.8],
  [0.79, 101, 17, 14, 4.8],
  [-0.155, 172, 10, 8, 3],
  [0.125, 188, 11, 9, 3],
];

/** Stalagmites placed by eye: [across, depth, height above the bank, radius at the foot]. */
const STALAGMITES: readonly (readonly [number, number, number, number])[] = [
  [-0.545, 48, 6.6, 1.4], [-0.6, 43, 3.4, 1.0], [-0.715, 40, 5.4, 1.4], [-0.83, 45, 9.4, 1.9], [-0.66, 47, 2.4, 0.8], [-0.9, 41, 4.2, 1.2],
  [0.575, 45, 4.6, 1.1], [0.64, 40, 8.0, 1.6], [0.7, 42, 3.2, 0.9], [0.8, 40, 5.6, 1.4], [0.9, 44, 9.6, 2.0],
];

/** Stalactites placed by eye, in front: [across, depth, height of the tip, radius at the root]. */
const HANGERS: readonly (readonly [number, number, number, number])[] = [
  // Between the great column and the board, and beside its other shoulder.
  [-0.41, 61, 12.8, 1.5], [-0.372, 65, 17.4, 0.9], [-0.442, 58, 17.2, 1.0], [-0.695, 49, 14.2, 1.3], [-0.73, 52, 17.6, 0.9],
  // The larger group on the right.
  [0.402, 60, 11.6, 1.7], [0.438, 57, 15.8, 1.1], [0.37, 65, 18.4, 0.9], [0.482, 63, 14.2, 1.4], [0.53, 60, 17.6, 1.0], [0.61, 55, 14.8, 1.3], [0.655, 53, 17.4, 0.9],
];

/** Joints of the roof, as lines [across, depth] the stalactites hang along, with their usual spacing and longest length. */
const JOINTS: readonly { readonly via: readonly (readonly [number, number])[]; readonly every: number; readonly length: number }[] = [
  // Two run away from the viewer to the side galleries: the rows that draw the depth of the roof.
  { via: [[-0.97, 74], [-0.62, 92], [-0.37, 128], [-0.31, 170]], every: 2.0, length: 12 },
  { via: [[0.97, 70], [0.66, 88], [0.38, 122], [0.31, 168]], every: 2.1, length: 12 },
  // The others cross them.
  { via: [[-0.72, 69], [-0.44, 80], [-0.24, 96]], every: 2.3, length: 14 },
  { via: [[0.34, 82], [0.56, 76], [0.84, 70]], every: 2.2, length: 13 },
  { via: [[-0.64, 107], [-0.32, 113], [0.3, 117], [0.68, 108]], every: 2.4, length: 13 },
  { via: [[-0.54, 148], [0.54, 146]], every: 3.0, length: 12 },
  { via: [[-0.92, 88], [-0.5, 121]], every: 2.8, length: 10 },
  { via: [[0.5, 97], [0.93, 88]], every: 2.6, length: 11 },
];

/** Draperies hanging from the roof: from and to [across, depth], where their hem hangs (world height) and how deep their folds are. */
const DRAPERIES: readonly { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly hem: number; readonly fold: number }[] = [
  { from: [-0.99, 48], to: [-0.745, 56], hem: 13, fold: 0.85 },
  { from: [0.98, 52], to: [0.76, 61], hem: 12.5, fold: 0.8 },
  { from: [-0.52, 99], to: [-0.38, 106], hem: 15, fold: 1.0 },
  { from: [0.37, 97], to: [0.52, 91], hem: 16, fold: 0.95 },
  { from: [-0.86, 92], to: [-0.72, 101], hem: 10.5, fold: 1.1 },
  { from: [0.83, 88], to: [0.7, 99], hem: 11, fold: 1.0 },
];

/** Height of one step of the banks. */
const TREAD = 1.25;

/** The most the skin of folds and scoops stands out from the smooth shapes under it, but for a few ribs (a march that steps into one of those is halved back). */
const SKIN = 2.2;
/** The longest step of a march: features further away than this are not looked at. */
const REACH = 6;
/** Nothing further from the rock than this is told apart: a march would not step further anyway. */
const FARTHEST = REACH + SKIN;

const KINDS = ['column', 'stalactite', 'stalagmite', 'drapery'] as const;
type Kind = (typeof KINDS)[number];

interface Feature {
  readonly kind: Kind;
  readonly x: number;
  readonly z: number;
  /** Radius (at the foot or root); a drapery's half length. */
  readonly r: number;
  /** Lowest and highest point it can touch. */
  readonly low: number;
  readonly high: number;
  /** Over how many units it runs into its neighbours. */
  readonly k: number;
  /** Its share of the skin, and how closely it is fluted: 0 the wide folds of the walls .. 1 the close ones of a dripstone. */
  readonly skin: number;
  readonly grown: number;
  /** Direction of a drapery in plan; lean of the others per unit of height. */
  readonly ux: number;
  readonly uz: number;
  readonly fold: number;
}

/** A place on the roof where something hangs. */
export interface Hanging {
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly tip: number;
}

const MACRO = { x0: -205, y0: -24, z0: -395, step: 5, rise: 3.2, nx: 80, ny: 21, nz: 90 } as const;
const PLAIN = { x0: -140, z0: -260, step: 2.5, nx: 113, nz: 121 } as const;
const CELL = 8;
const CELLS = { x0: -216, z0: -396, nx: 54, nz: 56 } as const;
/** Numbers a feature takes in the flat table a march reads (`register`). */
const ROW = 12;

export interface CaveOptions {
  readonly seed: number;
  /** Height of the lake. */
  readonly lake: number;
}

export class Cave {
  readonly lake: number;
  readonly tile: NoiseTile;
  /** Every stalactite, for what hangs or falls from it. */
  readonly stalactites: Hanging[] = [];
  private readonly macroGrid = new Float32Array(MACRO.nx * MACRO.ny * MACRO.nz);
  private readonly floorGrid = new Float32Array(PLAIN.nx * PLAIN.nz);
  private readonly features: Feature[] = [];
  /** The features again, `ROW` numbers each: kind, x, z, r, low, high, k, skin, grown, ux, uz, fold. */
  private table = new Float64Array(0);
  private cellStart = new Int32Array(CELLS.nx * CELLS.nz + 1);
  private cellItems = new Int32Array(0);

  private constructor(options: CaveOptions) {
    this.lake = options.lake;
    this.tile = new NoiseTile(options.seed);
  }

  /** Makes the cave in slices, so that a page can go on drawing between them. */
  static *dig(options: CaveOptions): Generator<void, Cave> {
    const cave = new Cave(options);
    yield;
    for (let k = 0, i = 0; k < MACRO.nz; k++) {
      for (let j = 0; j < MACRO.ny; j++) for (let h = 0; h < MACRO.nx; h++, i++) cave.macroGrid[i] = cave.carve(MACRO.x0 + h * MACRO.step, MACRO.y0 + j * MACRO.rise, MACRO.z0 + k * MACRO.step);
      if (k % 4 === 3) yield;
    }
    for (let k = 0, i = 0; k < PLAIN.nz; k++) for (let h = 0; h < PLAIN.nx; h++, i++) cave.floorGrid[i] = cave.raise(PLAIN.x0 + h * PLAIN.step, PLAIN.z0 + k * PLAIN.step);
    yield;
    cave.furnish(randoms(options.seed * 7919 + 3));
    cave.register();
    return cave;
  }

  /** The whole cave at once (tests). */
  static now(options: CaveOptions): Cave {
    return atOnce(Cave.dig(options));
  }

  /** Notes which features can be within reach of each square of the plan. */
  private register(): void {
    this.table = Float64Array.from(this.features.flatMap((f) => [KINDS.indexOf(f.kind), f.x, f.z, f.r, f.low, f.high, f.k, f.skin, f.grown, f.ux, f.uz, f.fold]));
    const lists: number[][] = Array.from({ length: CELLS.nx * CELLS.nz }, () => []);
    this.features.forEach((f, id) => {
      const rx = (f.kind === 'drapery' ? Math.abs(f.ux) * f.r + 3 : f.r * 1.7) + REACH;
      const rz = (f.kind === 'drapery' ? Math.abs(f.uz) * f.r + 3 : f.r * 1.7) + REACH;
      const h0 = Math.max(0, Math.floor((f.x - rx - CELLS.x0) / CELL));
      const h1 = Math.min(CELLS.nx - 1, Math.floor((f.x + rx - CELLS.x0) / CELL));
      const k0 = Math.max(0, Math.floor((f.z - rz - CELLS.z0) / CELL));
      const k1 = Math.min(CELLS.nz - 1, Math.floor((f.z + rz - CELLS.z0) / CELL));
      for (let k = k0; k <= k1; k++) for (let h = h0; h <= h1; h++) lists[k * CELLS.nx + h]!.push(id * ROW);
    });
    this.cellStart = new Int32Array(lists.length + 1);
    this.cellItems = new Int32Array(lists.reduce((n, l) => n + l.length, 0));
    lists.forEach((l, i) => {
      this.cellItems.set(l, this.cellStart[i]!);
      this.cellStart[i + 1] = this.cellStart[i]! + l.length;
    });
  }

  /** The halls and galleries as the water left them, before anything grew in them: air inside, positive. */
  private carve(x: number, y: number, z: number): number {
    const t = this.tile;
    // The whole plan is bent slowly, sideways more than up.
    const px = x + 8 * t.at(x / 74 + 1.3, y / 74, z / 74);
    const py = y + 3.6 * t.at(x / 58 + 4.1, y / 58 + 2.7, z / 58);
    const pz = z + 8 * t.at(x / 74, y / 74 + 5.9, z / 74 + 3.3);
    let rock = 60;
    for (const { at, half } of HALLS) {
      const ax = (px - at[0]) / half[0];
      const ay = (py - at[1]) / half[1];
      const az = (pz - at[2]) / half[2];
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax / half[0];
      const by = ay / half[1];
      const bz = az / half[2];
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      rock = smin(rock, k1 < 1e-6 ? -Math.min(...half) : (k0 * (k0 - 1)) / k1, 11);
    }
    for (const tube of GALLERIES) {
      for (let i = 0; i + 1 < tube.length; i++) {
        const a = tube[i]!;
        const b = tube[i + 1]!;
        // A stretch of gallery well behind or before this place cannot reach it.
        if (pz > a[2] + 32 || pz < b[2] - 32) continue;
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const h = Math.max(0, Math.min(1, ((px - a[0]) * ux + (py - a[1]) * uy + (pz - a[2]) * uz) / (ux * ux + uy * uy + uz * uz)));
        const qx = px - a[0] - ux * h;
        const qy = py - a[1] - uy * h;
        const qz = pz - a[2] - uz * h;
        rock = smin(rock, Math.sqrt(qx * qx + qy * qy + qz * qz) - (a[3] + (b[3] - a[3]) * h), 5);
      }
    }
    return -rock;
  }

  /** Height of the bed and its banks, smooth; `floor` cuts the banks into steps. */
  private raise(x: number, z: number): number {
    const t = this.tile;
    const wx = x + 5 * t.at(x / 26 + 2.2, 0.7, z / 26);
    const wz = z + 5 * t.at(x / 26, 3.1, z / 26 + 6.4);
    let h = this.lake - 14;
    for (const [across, depth, rx, rz, top] of BANKS) {
      const [cx, cz] = seenAt(across, depth);
      const q = ((wx - cx) / rx) ** 2 + ((wz - cz) / rz) ** 2;
      if (q > 9) continue;
      const bank = this.lake + (q < 1 ? top * (1 - q) : (1 - q) * top * 1.4);
      h = -smin(-h, -bank, 2.4);
    }
    return h;
  }

  /** Everything that has grown: columns, stalactites along the joints, the stalagmites under them, draperies. */
  private furnish(rand: () => number): void {
    const add = (f: Partial<Feature> & Pick<Feature, 'kind' | 'x' | 'z' | 'r' | 'low' | 'high'>): void => {
      this.features.push({ k: 2, skin: 0.2, grown: 1, ux: 0, uz: 0, fold: 0, ...f });
    };
    for (const [across, depth, r, skin] of COLUMNS) {
      const [x, z] = seenAt(across, depth);
      add({ kind: 'column', x, z, r, low: this.lake - 14, high: 46, k: 3 + r * 1.1, skin, ux: (rand() - 0.5) * 0.03, uz: (rand() - 0.5) * 0.03 });
    }
    for (const [across, depth, tip, r] of HANGERS) {
      const [x, z] = seenAt(across, depth);
      const top = this.roof(x, z);
      if (top < tip + 3) continue;
      this.stalactites.push({ x, z, top, tip });
      add({ kind: 'stalactite', x, z, r, low: tip, high: top + 4, k: 2, skin: 0.3, ux: (rand() - 0.5) * 0.04, uz: (rand() - 0.5) * 0.04 });
    }
    for (const { via, every, length } of JOINTS) {
      const line = via.map(([a, d]) => seenAt(a, d));
      const phase = rand() * 100;
      let s = rand() * every;
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i]!;
        const [bx, bz] = line[i + 1]!;
        const len = Math.hypot(bx - ax, bz - az);
        for (; s < len; s += every * (0.45 + 1.1 * rand())) {
          const x = ax + ((bx - ax) * s) / len + (rand() - 0.5) * 1.8;
          const z = az + ((bz - az) * s) / len + (rand() - 0.5) * 1.8;
          // They grow longest where the joint leaks most, which changes slowly along it.
          const wet = Math.max(0, 0.5 + 0.75 * this.tile.at((s + phase + i * 40) / 14, 5.5, phase));
          // Behind the board they stay short.
          const calm = 0.35 + 0.65 * smooth(0.2, 0.36, Math.abs((x - EYE.x) / (EYE.z - z)));
          const long = (1.6 + length * wet * wet * (0.55 + 0.75 * rand())) * calm;
          this.hang(x, z, long, rand, add);
        }
        s -= len;
      }
    }
    // Loners between the joints.
    for (let i = 0; i < 70; i++) {
      const across = (rand() < 0.5 ? -1 : 1) * (0.3 + 0.66 * rand());
      const [x, z] = seenAt(across, 66 + 96 * rand());
      this.hang(x, z, 1.2 + 4.5 * rand() * rand(), rand, add);
    }
    const foot = (x: number, z: number, height: number, r: number): void => {
      const ground = this.floor(x, z);
      if (ground < this.lake - 0.6) return;
      add({ kind: 'stalagmite', x, z, r, low: ground - 2, high: ground + height, k: 1.4, skin: 0.2, ux: (rand() - 0.5) * 0.06, uz: (rand() - 0.5) * 0.06 });
    };
    for (const [across, depth, height, r] of STALAGMITES) {
      const [x, z] = seenAt(across, depth);
      foot(x, z, height, r);
    }
    // Under a long stalactite the drip has built an answer wherever it lands on stone.
    for (const s of [...this.stalactites]) if (s.top - s.tip > 4.5 && rand() < 0.75) foot(s.x + (rand() - 0.5), s.z + (rand() - 0.5), (s.top - s.tip) * (0.3 + 0.4 * rand()), 0.7 + rand());
    // Candles in stands, as they grow under one wet patch of the roof.
    for (let i = 0; i < 26; i++) {
      const [cx, cz] = seenAt((rand() < 0.5 ? -1 : 1) * (0.4 + 0.58 * rand()), 38 + 96 * rand());
      const tall = 1.6 + 4 * rand() * rand();
      for (let n = 1 + Math.floor(4.5 * rand()); n > 0; n--) foot(cx + 5 * (rand() - 0.5), cz + 5 * (rand() - 0.5), tall * (0.45 + 0.55 * rand()), 0.32 + 0.3 * rand());
    }
    for (const { from, to, hem, fold } of DRAPERIES) {
      const [ax, az] = seenAt(...from);
      const [bx, bz] = seenAt(...to);
      const len = Math.hypot(bx - ax, bz - az);
      add({ kind: 'drapery', x: (ax + bx) / 2, z: (az + bz) / 2, r: len / 2, low: hem - 3, high: 46, k: 1.6, skin: 0.1, grown: 0, ux: (bx - ax) / len, uz: (bz - az) / len, fold });
    }
  }

  private hang(x: number, z: number, length: number, rand: () => number, add: (f: Partial<Feature> & Pick<Feature, 'kind' | 'x' | 'z' | 'r' | 'low' | 'high'>) => void): void {
    const top = this.roof(x, z);
    if (top < 5) return;
    // The skin of the roof hides the first of it.
    const tip = Math.max(this.lake + 9, top - 1.3 - length);
    this.stalactites.push({ x, z, top, tip });
    // The root reaches into the rock: the roof's own scoops may stand a little higher.
    add({ kind: 'stalactite', x, z, r: 0.4 + 0.105 * length * (0.75 + 0.6 * rand()), low: tip, high: top + 4, k: 1.7, skin: 0.13, ux: (rand() - 0.5) * 0.05, uz: (rand() - 0.5) * 0.05 });
  }

  /** The smooth halls, from the grid. */
  private macro(x: number, y: number, z: number): number {
    const m = MACRO;
    const fx = Math.max(0, Math.min(m.nx - 1.001, (x - m.x0) / m.step));
    const fy = Math.max(0, Math.min(m.ny - 1.001, (y - m.y0) / m.rise));
    const fz = Math.max(0, Math.min(m.nz - 1.001, (z - m.z0) / m.step));
    const h = Math.floor(fx);
    const j = Math.floor(fy);
    const k = Math.floor(fz);
    const tx = fx - h;
    const ty = fy - j;
    const tz = fz - k;
    const g = this.macroGrid;
    const i = (k * m.ny + j) * m.nx + h;
    const up = i + m.nx;
    const back = i + m.nx * m.ny;
    const a = g[i]! + (g[i + 1]! - g[i]!) * tx;
    const b = g[up]! + (g[up + 1]! - g[up]!) * tx;
    const c = g[back]! + (g[back + 1]! - g[back]!) * tx;
    const e = g[back + m.nx]! + (g[back + m.nx + 1]! - g[back + m.nx]!) * tx;
    const f = a + (b - a) * ty;
    return f + (c + (e - c) * ty - f) * tz;
  }

  /** The bed and its banks from the grid, before they are cut into steps. */
  private bed(x: number, z: number): number {
    const p = PLAIN;
    const fx = (x - p.x0) / p.step;
    const fz = (z - p.z0) / p.step;
    if (fx < 0 || fz < 0 || fx >= p.nx - 1 || fz >= p.nz - 1) return this.lake - 14;
    const h = Math.floor(fx);
    const k = Math.floor(fz);
    const tx = fx - h;
    const tz = fz - k;
    const g = this.floorGrid;
    const i = k * p.nx + h;
    const a = g[i]! + (g[i + 1]! - g[i]!) * tx;
    const b = g[i + p.nx]! + (g[i + p.nx + 1]! - g[i + p.nx]!) * tx;
    return a + (b - a) * tz;
  }

  /** Flowstone builds in steps, each with a level tread behind a lip that wanders, as rimstone pools do: the smooth bank `low` at (x, z), cut so. */
  private steps(low: number, x: number, z: number): number {
    const dry = low - this.lake;
    if (dry < -1.5) return low;
    const u = dry / TREAD + 0.6 * this.tile.at(x / 8.5, 1.9, z / 8.5);
    const step = Math.floor(u);
    const stepped = TREAD * (step + smooth(0.68, 1, u - step)) + this.lake;
    return low + (stepped - low) * 0.86 * smooth(-1.5, 0.3, dry);
  }

  /** Height of the bed, the banks and the islands at (x, z). */
  floor(x: number, z: number): number {
    return this.steps(this.bed(x, z), x, z);
  }

  /** Height of the bare roof over (x, z), before anything hangs from it; -Infinity where there is only rock. */
  roof(x: number, z: number): number {
    let y = 0;
    if (this.macro(x, y, z) <= 0) return Number.NEGATIVE_INFINITY;
    while (y < 46 && this.macro(x, y + 1.5, z) > 0) y += 1.5;
    let hi = y + 1.5;
    for (let i = 0; i < 7; i++) {
      const mid = (y + hi) / 2;
      if (this.macro(x, mid, z) > 0) y = mid;
      else hi = mid;
    }
    return y;
  }

  /**
   * How far the skin of the rock stands out from the smooth shape under it: `grown` 0 for the
   * walls, 1 for what has grown in the cave, whose folds are closer and whose tiers are shorter.
   */
  private skin(x: number, y: number, z: number, grown: number): number {
    const t = this.tile;
    const zone = t.at(x / 46 + 5.1, y / 60 + 2.2, z / 46 + 7.7);
    // Roughness too small to be seen from the far half of the cave is left out there.
    const small = z > -95 ? 0.2 * t.at(x / 3.3, y / 3.3, z / 3.3) + 0.12 : 0.12;
    let wall = 0;
    if (grown < 1) {
      // Where water has run the rock is dressed in flowstone; elsewhere it is bare.
      const dressed = smooth(-0.14, 0.16, zone);
      // Folds: rounded, with sharp creases between them, drawn out downwards.
      const fold = Math.min(1, Math.abs(t.at(x / 12.5, y / 96, z / 12.5 + 3.1)) * 2.3);
      // Scoops: hollows with sharp ribs between them.
      const rib = dressed < 1 ? Math.max(0, 1 - Math.abs(t.at(x / 16 + 9.3, y / 12, z / 16)) * 2.5) : 0;
      // Tiers: each widens downwards to a lip and is cut back under it.
      const skirt = tier(y / 7.4 + zone * 1.7 + fold * 0.17);
      wall = dressed * (1.3 * fold + 1.25 * skirt) + (1 - dressed) * (1.35 * rib + 0.65 * skirt);
      if (grown <= 0) return wall + small;
    }
    // Flutes a hand's breadth apart, and skirts that hang over one another like the bark of a palm.
    const flute = Math.min(1, Math.abs(t.at(x / 2.3 + 1.7, y / 44 + 4.4, z / 2.3)) * 2.6);
    const own = 0.75 * flute + 1.35 * tier(y / 5.1 + zone * 2.1 + flute * 0.22);
    return wall + (own - wall) * grown + small;
  }

  /** Distance to one feature, by its row in the table. */
  private distance(row: number, x: number, y: number, z: number): number {
    const t = this.table;
    const dx = x - t[row + 1]!;
    const dz = z - t[row + 2]!;
    const r = t[row + 3]!;
    const low = t[row + 4]!;
    const high = t[row + 5]!;
    const ux = t[row + 9]!;
    const uz = t[row + 10]!;
    switch (t[row]) {
      // A column: a waist between two feet.
      case 0: {
        const h = len2(dx - ux * y, dz - uz * y);
        const waist = (2 * (y - this.lake)) / 42 - 0.9;
        return (h - r * (0.86 + 0.5 * waist * waist)) * 0.94;
      }
      // A stalactite: slim at the tip, wide where it leaves the roof.
      case 1: {
        const dy = y - low;
        const h = len2(dx - ux * dy, dz - uz * dy);
        if (dy <= 0) return Math.sqrt(h * h + dy * dy) - 0.06;
        const s = Math.min(1, dy / (high - low));
        return (h - 0.06 - r * (0.32 * Math.sqrt(s) + 0.68 * s)) * 0.96;
      }
      // A stalagmite: drawn out to a point, spreading at the foot.
      case 2: {
        const dy = high - y;
        const h = len2(dx + ux * dy, dz + uz * dy);
        if (dy <= 0) return Math.sqrt(h * h + dy * dy) - 0.05 * r;
        const s = Math.min(1.2, dy / (high - low));
        return (h - r * (0.05 + s * (0.62 + 0.42 * s))) * 0.9;
      }
      // A drapery: a thin sheet in folds.
      default: {
        const fold = t[row + 11]!;
        const s = dx * ux + dz * uz;
        const q = dz * ux - dx * uz;
        const turn = s * 2.05 + 0.7 * Math.sin(y * 0.17 + r) + 0.6 * Math.sin(s * 0.61 + low);
        const wave = fold * Math.sin(turn) + 0.8 * fold * Math.sin(s * 0.47 + low);
        // The hem climbs towards both ends and hangs in a point at each fold.
        const end = Math.abs(s) / r;
        const hem = low + 3 + 6 * end * end * end + 1.5 * Math.abs(Math.sin(turn * 0.5 + 0.8)) + 1.8 * Math.sin(s * 0.33 + r);
        return Math.max(Math.abs(q - wave) * 0.52 - 0.24, (hem - y) * 0.8, Math.abs(s) - r);
      }
    }
  }

  /**
   * Distance from (x, y, z) to the nearest rock, never more than it is: positive in the open air,
   * negative inside. Far from everything it says `REACH`, the longest step one may take.
   */
  air(x: number, y: number, z: number): number {
    const wall = this.macro(x, y, z);
    // The steps are felt only close by: from further up the bank stands as high as they could make it.
    const low = this.bed(x, z);
    const bed = y - low < 6.5 ? (y - this.steps(low, x, z)) * 0.8 : (y - low - TREAD) * 0.8;
    let a = Math.min(smin(wall, bed, 3.5), FARTHEST);
    // The banks have steps of their own and little of the walls' skin.
    let skin = 1 - 0.7 * smooth(-3, 3, wall - bed);
    let grown = 0;
    const column = Math.floor((x - CELLS.x0) / CELL);
    const line = Math.floor((z - CELLS.z0) / CELL);
    if (column >= 0 && line >= 0 && column < CELLS.nx && line < CELLS.nz) {
      const cell = line * CELLS.nx + column;
      const end = this.cellStart[cell + 1]!;
      const f = this.table;
      for (let i = this.cellStart[cell]!; i < end; i++) {
        const row = this.cellItems[i]!;
        const k = f[row + 6]!;
        const near = a + k;
        if (y < f[row + 4]! - near || y > f[row + 5]! + near) continue;
        const d = this.distance(row, x, y, z);
        if (d >= near) continue;
        const w = Math.max(k - Math.abs(a - d), 0) / k;
        const share = w * w * 0.5;
        // Where two run together the skin passes from one to the other.
        if (d < a) {
          skin = f[row + 7]! + (skin - f[row + 7]!) * share;
          grown = f[row + 8]! + (grown - f[row + 8]!) * share;
          a = d - w * w * k * 0.25;
        } else {
          skin += (f[row + 7]! - skin) * share;
          grown += (f[row + 8]! - grown) * share;
          a -= w * w * k * 0.25;
        }
      }
    }
    const clear = a - SKIN * skin;
    if (clear > 1) return Math.min(clear, REACH);
    return Math.min(REACH, a - skin * this.skin(x, y, z, grown));
  }

  /** The direction the rock faces at a point on it, written to `out`. `h`: how fine to feel. */
  normal(x: number, y: number, z: number, h: number, out: Hit): Hit {
    const a = this.air(x + h, y - h, z - h);
    const b = this.air(x - h, y - h, z + h);
    const c = this.air(x - h, y + h, z - h);
    const d = this.air(x + h, y + h, z + h);
    const nx = a - b - c + d;
    const ny = -a - b + c + d;
    const nz = -a + b - c + d;
    const l = Math.hypot(nx, ny, nz) || 1;
    out.x = nx / l;
    out.y = ny / l;
    out.z = nz / l;
    return out;
  }

  /** Distance to the rock at `t` along a line of sight (its unit direction), through the water's mirror. */
  private along(dx: number, dy: number, dz: number, t: number): number {
    const y = EYE.y + dy * t;
    return this.air(EYE.x + dx * t, y < this.lake ? 2 * this.lake - y : y, EYE.z + dz * t);
  }

  /**
   * How far every line of sight within `radius` (a tangent) of this one runs through open air: a
   * bundle of lines can share this much of their way, which is most of it.
   */
  clear(across: number, rise: number, radius: number, from = 6): number {
    const l = Math.sqrt(across * across + rise * rise + 1);
    let t = from;
    for (let i = 0; i < 160 && t < FAR; i++) {
      const s = this.along(across / l, rise / l, -1 / l, t) * 0.75 - radius * t;
      if (s < 0.3) break;
      t += s;
    }
    return t;
  }

  /**
   * Looks from the eye along (`across`, `rise`), tangents to the side and up, and finds the rock.
   *
   * The lake is a mirror: below its surface the line goes on straight through the mirrored cave,
   * which is the same as a line that bounces off the water. A hit there is written to `out` where
   * it is seen, under the lake; `real` folds it back. Returns the distance looked along, or -1
   * where the line is lost in the dark. `from` starts the search part of the way, `until` gives
   * it up there; `slack` accepts a point that much further from the rock than is needed to draw
   * it, for a caller that settles it with `onto`.
   */
  look(across: number, rise: number, out: Hit, from = 6, until = FAR, slack = 1): number {
    const l = Math.sqrt(across * across + rise * rise + 1);
    const dx = across / l;
    const dy = rise / l;
    const dz = -1 / l;
    let t = from;
    let last = -1;
    let before = 0;
    for (let i = 0; i < 180 && t <= until; i++) {
      const a = this.along(dx, dy, dz, t);
      if (a < (0.015 + t * 0.0003) * slack) {
        // Started inside: the caller must begin nearer.
        if (last < 0) return -1;
        if (a < -0.03 * slack) t = this.between(dx, dy, dz, last, before, t, a);
        out.x = EYE.x + dx * t;
        out.y = EYE.y + dy * t;
        out.z = EYE.z + dz * t;
        return t;
      }
      // Far from the rock a careful share of the distance; near it, where the line would creep, as
      // far as the way the distance has been falling says (one step too many is halved back).
      let s = a > 2.5 ? a * 0.82 : a * 0.7;
      if (last >= 0 && a < 2 && a < before) s = Math.max(s, Math.min((a * (t - last)) / (before - a), a * 2.2));
      last = t;
      before = a;
      t += Math.max(s, 0.08 + t * 0.0007);
    }
    return -1;
  }

  /** The place between `lo` (in the air by `a`) and `hi` (in the rock by `b`) where a line meets the rock. */
  private between(dx: number, dy: number, dz: number, lo: number, a: number, hi: number, b: number): number {
    let t = hi;
    for (let n = 0; n < 5; n++) {
      const share = Math.max(0.12, Math.min(0.88, a / (a - b)));
      t = lo + (hi - lo) * share;
      const d = this.along(dx, dy, dz, t);
      if (Math.abs(d) < 0.02) return t;
      if (d > 0) {
        lo = t;
        a = d;
      } else {
        hi = t;
        b = d;
      }
    }
    return t;
  }

  /** Settles a point near the rock onto it along a line of sight, by its slope `into` the rock (negative): the distance, or -1 where it would not hold. */
  onto(across: number, rise: number, t: number, into: number, out: Hit): number {
    const l = Math.sqrt(across * across + rise * rise + 1);
    const slope = Math.min(-0.2, into);
    for (let n = 0; n < 3; n++) {
      const d = this.along(across / l, rise / l, -1 / l, t);
      if (Math.abs(d) < 0.03 + t * 0.0006) {
        out.x = EYE.x + (across / l) * t;
        out.y = EYE.y + (rise / l) * t;
        out.z = EYE.z - t / l;
        return t;
      }
      t -= d / slope;
    }
    return -1;
  }

  /** The true height of a point seen at height `y`: what is seen under the lake is above it. */
  real(y: number): number {
    return y < this.lake ? 2 * this.lake - y : y;
  }
}
