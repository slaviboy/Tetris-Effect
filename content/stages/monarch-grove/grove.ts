/**
 * Where the monarchs hang (pure TypeScript, unit-tested).
 *
 * The wood behind the board is a photograph of a real one, and its firs carry the butterflies: each
 * tree here is a trunk of that photograph, measured in degrees from the eye and set as far away as
 * its foot on the ground says. The insects are planted on it, shingled like roof tiles: upright on
 * the bark, and in heavy garlands under boughs that they hide altogether, as the oyamel firs of
 * Michoacán carry them. Seen from the game's camera, which hardly moves, coat and trunk are one.
 *
 * The board stands in the middle of the picture, between the two nearest trunks, so every tree
 * stands well to one side, and no garland reaches into the calm cone.
 */
import { CLEAR_FAR, CLEAR_NEAR, EYE, GROUND } from './motion';

export type Size = 'fine' | 'near' | 'mid' | 'far';

/** Where the board's axis meets the photograph, as a share of its full turn: the sky's `offset` in the manifest. */
export const PHOTO_AT = 0.5415;

/** A trunk of the photograph, in degrees from the eye. */
export interface Seen {
  /** To the right of the board's axis: at the horizon, and forty degrees above it (none stands quite upright). */
  readonly at: number;
  readonly top: number;
  /** How wide it is at the horizon, and how far below it it stands on the ground. */
  readonly wide: number;
  readonly foot: number;
  /** Units from the eye, where the ground is not level and its foot would tell a wrong distance. */
  readonly away?: number;
}

/** The trunks that stand near, whether they carry butterflies or not. */
export const PHOTO = {
  leftGate: { at: -18.95, top: -18.55, wide: 1.7, foot: 13.5 },
  leftSlim: { at: -22.25, top: -22.2, wide: 1, foot: 12.1 },
  leftCrooked: { at: -36.05, top: -35.2, wide: 1.35, foot: 13.2 },
  rightGate: { at: 19.55, top: 19.75, wide: 3.75, foot: 19.3 },
  rightTwin: { at: 22, top: 21.7, wide: 1.2, foot: 9.4 },
  rightSlim: { at: 23, top: 22.75, wide: 0.8, foot: 9.9 },
  rightRock: { at: 35.7, top: 36.6, wide: 1.45, foot: 7.4, away: 70 },
  behindBoard: { at: 5.45, top: 4.85, wide: 2.2, foot: 14.7 },
  behindNext: { at: 13.7, top: 14.5, wide: 1.1, foot: 9.9 },
} as const satisfies Record<string, Seen>;

/** A trunk in the world's units: where it stands, how thick it is and how it leans (units to the right per unit of height). */
export interface Trunk {
  readonly x: number;
  readonly z: number;
  readonly foot: number;
  readonly radius: number;
  readonly lean: number;
}

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
const down = EYE.y - GROUND;

/** Sets a trunk of the photograph up in the world: as far away as the ground under it is low. */
export function stand(s: Seen): Trunk {
  const away = s.away ?? down / Math.tan(rad(s.foot));
  // Across the line of sight a degree is this wide; the lean is that of the trunk's two ends.
  const lean = (away * rad(s.top - s.at)) / (away * Math.tan(rad(40)));
  return { x: away * Math.sin(rad(s.at)), z: EYE.z - away * Math.cos(rad(s.at)), foot: EYE.y - away * Math.tan(rad(s.foot)), radius: (away * rad(s.wide)) / 2, lean };
}

export interface Tree {
  readonly id: string;
  /** Where the trunk stands, and the height of its foot. */
  readonly x: number;
  readonly z: number;
  readonly foot: number;
  /** How far up it carries insects. */
  readonly height: number;
  /** Radius of the trunk above its roots, the insects' coat included, and how it leans. */
  readonly trunk: number;
  readonly lean: number;
  /** Height of its lowest laden bough, and the length of its longest ones. */
  readonly bare: number;
  readonly crown: number;
  /** Which butterfly it carries: the further away, the larger and the simpler. */
  readonly size: Size;
  /** The run's daylight (0..1) at which the sun reaches its crown. */
  readonly dawn: number;
  /** A bough that hangs into the picture from a tree outside it: no trunk to see. */
  readonly spray?: { readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }[];
}

/** A tree of the photograph that carries butterflies: they sit this far outside its bark. */
const COAT = 0.22;
const laden = (id: string, seen: Seen, size: Size, dawn: number, bare: number, crown: number): Tree => {
  const t = stand(seen);
  return { id, x: t.x, z: t.z, foot: t.foot, height: 60, trunk: t.radius + COAT, lean: t.lean, bare, crown, size, dawn };
};

/** A tree deep in the wood, of which the photograph shows only the foliage: `azimuth` and distance from the eye. */
const deep = (id: string, azimuth: number, away: number, size: Size, dawn: number, bare: number, crown: number): Tree => ({
  id,
  x: away * Math.sin(rad(azimuth)),
  z: EYE.z - away * Math.cos(rad(azimuth)),
  foot: GROUND,
  height: 90,
  trunk: 0.8,
  lean: 0,
  bare,
  crown,
  size,
  dawn,
});

const spray = (azimuth: number, distance: number, elevation: number): [number, number, number] => [distance * Math.sin(rad(azimuth)), EYE.y + distance * Math.tan(rad(elevation)), EYE.z - distance * Math.cos(rad(azimuth))];
const hanging = (id: string, side: number, dawn: number, boughs: NonNullable<Tree['spray']>): Tree => ({ id, x: side * 21, z: 9, foot: GROUND, height: 40, trunk: 0, lean: 0, bare: 0, crown: 0, size: 'fine', dawn, spray: boughs });

/**
 * The grove. `dawn` is the order the sun takes: first the trees deep in the wood, then from tree to
 * tree towards the board, so that the last to wake are the nearest.
 */
export const TREES: readonly Tree[] = [
  laden('left-gate', PHOTO.leftGate, 'near', 0.4, 11, 10),
  laden('right-gate', PHOTO.rightGate, 'near', 0.6, 10, 8.5),
  laden('left-slim', PHOTO.leftSlim, 'near', 0.13, 14, 9),
  laden('left-crooked', PHOTO.leftCrooked, 'near', 0.5, 11, 10),
  laden('right-slim', PHOTO.rightSlim, 'mid', 0.2, 15, 10),
  laden('right-rock', PHOTO.rightRock, 'near', 0.68, 9, 10.5),
  deep('left-deep', -29.5, 118, 'mid', 0.05, 16, 13),
  deep('right-deep', 28.5, 112, 'mid', 0.09, 17, 13),
  deep('left-far', -25, 176, 'far', 0.26, 20, 15),
  deep('right-far', 15.8, 190, 'far', 0.32, 24, 13),
  hanging('left-spray', -1, 0.76, [{ from: spray(-47, 27, 21), to: spray(-34.5, 28, 9.5) }, { from: spray(-41, 25, 24), to: spray(-29.5, 26.5, 15) }]),
  hanging('right-spray', 1, 0.84, [{ from: spray(48, 26, 20), to: spray(36.5, 27, 10.5) }, { from: spray(41, 29, 24), to: spray(30.5, 30, 15.5) }]),
];

/** The forest floor under the trunks. */
export const FLOOR = GROUND;

/** A place on the ground that is seen `azimuth` degrees to the right of the board's axis and `below` the horizon. */
const lying = (azimuth: number, below: number): { x: number; z: number } => {
  const away = down / Math.tan(rad(below));
  return { x: away * Math.sin(rad(azimuth)), z: EYE.z - away * Math.cos(rad(azimuth)) };
};

/** Sunlit patches of the photograph's ground where they come down to drink and to bask: centre, half-extents, the tree they belong to. */
export const PUDDLES: readonly { readonly x: number; readonly z: number; readonly rx: number; readonly rz: number; readonly tree: string; readonly size: Size }[] = [
  { ...lying(-24.5, 18.2), rx: 5.2, rz: 3.2, tree: 'left-gate', size: 'near' },
  { ...lying(25.5, 17.6), rx: 4.4, rz: 3.4, tree: 'right-gate', size: 'near' },
  { ...lying(-31.5, 16.2), rx: 4.6, rz: 3.6, tree: 'left-crooked', size: 'near' },
  { ...lying(29.5, 12.6), rx: 6, rz: 6, tree: 'right-rock', size: 'near' },
  { ...lying(-20.8, 11.6), rx: 3.4, rz: 6, tree: 'left-slim', size: 'near' },
];

/** Radius of the coated trunk at `h` above its foot: it swells at the roots and thins a little to the top. */
export function trunkRadius(t: Pick<Tree, 'trunk'>, h: number): number {
  return t.trunk * (1 - 0.0045 * Math.min(60, Math.max(0, h))) * (1 + 0.5 * Math.exp(-Math.max(0, h) / 1.9));
}

/** Where a tree's middle is at `h` above its foot. */
const axis = (t: Pick<Tree, 'x' | 'lean'>, h: number): number => t.x + t.lean * h;

export interface Bough {
  /** Height it leaves the trunk at, the way it goes (radians, 0 = +x) and its length. */
  readonly h: number;
  readonly turn: number;
  readonly length: number;
  /** How it rises as it leaves and droops with its own weight, times its length. */
  readonly rise: number;
  readonly droop: number;
  /** Its own number, 0..1: where its bunches hang. */
  readonly lot: number;
}

/** A point on a bough, `u` from the bark (0) to its tip (1). */
export function boughAt(t: Tree, b: Bough, u: number): [number, number, number] {
  const r = trunkRadius(t, b.h) * 0.6 + b.length * u;
  return [axis(t, b.h) + Math.cos(b.turn) * r, t.foot + b.h + b.length * (b.rise * u - b.droop * u * u), t.z + Math.sin(b.turn) * r];
}

/**
 * How deep the garland hangs below the bough at `u`: a thick sleeve with bunches in it, heaviest
 * towards the end, and drawn in at the very tip.
 */
export function garland(b: Bough, u: number): number {
  const bunch = (at: number, wide: number): number => Math.exp(-(((u - at) / wide) ** 2));
  const inner = 0.34 + 0.2 * b.lot;
  const outer = 0.74 + 0.12 * ((b.lot * 7.3) % 1);
  const sleeve = 0.85 + 0.3 * Math.sin(u * 17 + b.lot * 40);
  const tip = Math.max(0, (u - 0.86) / 0.14);
  return (sleeve + 1.3 * bunch(inner, 0.12) * (0.4 + 0.6 * ((b.lot * 3.7) % 1)) + 1.9 * bunch(outer, 0.15)) * (1 - 0.6 * tip * tip);
}

/** Half-width of the space around the view axis kept clear at depth `z` (as `clearOf`, for homes). */
export const clearHalf = (z: number): number => {
  const ahead = Math.max(0, EYE.z - z);
  const k = Math.min(1, Math.max(0, (ahead - 60) / 65));
  const near = CLEAR_NEAR + (CLEAR_FAR - CLEAR_NEAR) * k * k * (3 - 2 * k);
  const far = Math.min(1, Math.max(0, (ahead - 165) / 50));
  // A home may hang a little closer in than a flight may pass: it hardly moves.
  return ahead * near * 0.93 * (1 - far * far * (3 - 2 * far));
};

/** Heights of the picture's edges at a tree, above its foot. */
function inView(t: { readonly x: number; readonly z: number; readonly foot: number }, elevation: number): number {
  return EYE.y + Math.hypot(t.x, EYE.z - t.z) * Math.tan((elevation * Math.PI) / 180) - t.foot;
}

const eyeward = (t: { readonly x: number; readonly z: number }): number => Math.atan2(EYE.z - t.z, EYE.x - t.x);
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** The laden boughs of a tree: whorls of five, each turned from the one below, shorter as they go up. */
export function boughsOf(t: Tree, rand: () => number): Bough[] {
  const out: Bough[] = [];
  if (t.spray) return out;
  const gap = t.size === 'near' ? 6.4 : t.size === 'mid' ? 7.4 : 9;
  const top = Math.min(t.height * 0.93, inView(t, 20) + 5);
  let turn = rand() * Math.PI * 2;
  for (let h = t.bare; h < top; h += gap * (0.85 + 0.3 * rand())) {
    const k = (h - t.bare) / Math.max(1, t.height - t.bare);
    const count = t.size === 'far' ? 4 : 5;
    turn += 2.399;
    for (let i = 0; i < count; i++) {
      let way = turn + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const lot = rand();
      const long = t.crown * (1 - 0.45 * k) * (0.62 + 0.5 * rand());
      const drop = (rand() - 0.5) * 1.6;
      // Straight behind the trunk nothing of it would be seen.
      if (apart(way, eyeward(t)) > 2.45) continue;
      // A bough that would reach for the board grows to the other side: the trunks beside it are laden outwards.
      const inward = Math.cos(way) * Math.sign(t.x) < -0.1;
      if (inward && Math.abs(t.x) - clearHalf(t.z) < long * 0.5) way = Math.PI - way;
      let b: Bough = { h: h + drop, turn: way, length: long, rise: 0.06 + 0.3 * k, droop: 0.46 - 0.14 * k, lot };
      // It ends before the calm cone: shorter, rather than bent.
      for (let cut = 0; cut < 8; cut++) {
        const tip = boughAt(t, b, 1);
        if (Math.abs(tip[0]) > clearHalf(tip[2]) + 1.1) break;
        b = { ...b, length: b.length * 0.84 };
      }
      if (b.length > 2.2) out.push(b);
    }
  }
  return out;
}

/** One insect's home and character. */
export interface Home {
  readonly tree: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Wingspan. */
  readonly size: number;
  readonly out: number;
  readonly lean: number;
  readonly lie: number;
  readonly climb: number;
  readonly a: number;
  readonly b: number;
  readonly wake: number;
  readonly radius: number;
  readonly reach: number;
  readonly tip: number;
  /** How much further from the eye it follows the river (see `Insect.deep`). */
  readonly deep: number;
  /** How open its place is to the light: 1 on top and on the sun's side, little under the others. */
  readonly shade: number;
}

/** How far the insects of a coat stand apart, in wingspans: closer than their wings are wide. */
const PITCH: Readonly<Record<Size, number>> = { fine: 0.36, near: 0.35, mid: 0.38, far: 0.46 };

/**
 * Wingspans, in units of the board's cells. Measured by the photograph a monarch would be about
 * nine tenths of one: they are a little larger than life, so that each reads as a butterfly.
 */
export const WINGSPAN: Readonly<Record<Size, number>> = { fine: 1.3, near: 1.22, mid: 1.5, far: 2.1 };

/** The further away a butterfly lives, the further from the eye it passes when the river goes by. */
const DEEP: Readonly<Record<Size, number>> = { fine: 0, near: 5, mid: 15, far: 60 };
/** Every so many insects of a near tree have wings that bend: they are the ones that come close. */
const FINE_EVERY = 9;

/** Those insects of the near trees, taken out of `near` into `fine`. */
export function promote(near: Home[], fine: Home[]): void {
  const kept = near.filter((h, i) => {
    if (i % FINE_EVERY !== 0) return true;
    fine.push({ ...h, deep: DEEP.fine });
    return false;
  });
  near.length = 0;
  near.push(...kept);
}

export interface Planting {
  /** Insects per place, times: 1 as designed for High. Fewer stand further apart and are a little larger. */
  readonly density: number;
  /** Largest radius of their rounds. */
  readonly radius: number;
  /** The way to the sun (unit vector): which side of a tree it falls on. */
  readonly sun: readonly [number, number, number];
}

/** All the homes of one butterfly size, tree by tree. */
export function plant(size: Size, o: Planting, rand: () => number): Home[] {
  const out: Home[] = [];
  const span = WINGSPAN[size] * Math.pow(o.density, -0.22);
  const gap = (WINGSPAN[size] * PITCH[size]) / Math.sqrt(Math.max(0.05, o.density));
  const put = (tree: number, p: readonly [number, number, number], face: number, more: { lie?: number; reach: number; tip: number; shade: number; top: number }): void => {
    const [x, y, z] = p;
    const room = Math.abs(x) - clearHalf(z);
    if (room < 0.25) return;
    const a = rand();
    const b = rand();
    // Neighbours lean the same way, in patches: shingles, not a brush.
    const patch = Math.sin(x * 0.9 + z * 0.5 + tree) + Math.sin(y * 0.55 + tree * 2.1) + (a - 0.5) * 1.1;
    const lie = more.lie ?? 0;
    const lean = lie ? (a - 0.5) * 0.7 : (patch > 0 ? 1 : -1) * (0.62 + 0.62 * b);
    const wide = (0.42 + 0.58 * rand()) * o.radius * (size === 'far' ? 1.5 : 1);
    out.push({
      tree,
      x,
      y,
      z,
      size: span * (0.86 + 0.28 * rand()),
      out: face,
      lean,
      lie,
      climb: lie ? 0.35 + 0.5 * rand() : -0.22 + 0.85 * rand(),
      a,
      b,
      wake: Math.min(1, Math.max(0, (more.top - (y - (TREES[tree]?.foot ?? FLOOR))) / more.top)),
      // Close to the calm cone the rounds are small, so that they need not be pushed out of it.
      radius: Math.max(0.7, Math.min(wide, room * 0.75 + 0.6)),
      reach: more.reach,
      tip: more.tip,
      deep: DEEP[size],
      shade: Math.min(1, Math.max(0.1, more.shade)),
    });
  };

  TREES.forEach((t, index) => {
    if (t.size !== size) return;
    const top = Math.min(t.height, inView(t, 20));
    if (t.spray) {
      for (const s of t.spray) garlandAlong(s, index, top);
      return;
    }
    const edge = Math.min(t.height * 0.95, inView(t, 23));
    const face = eyeward(t);
    // The trunk: rows of shingles over the half that is seen. Towards the ground they thin out, and
    // here and there the bark of the photograph shows between them.
    const row = gap * 1.05;
    for (let h = 0.8, k = 0; h < edge; h += row, k++) {
      const r = trunkRadius(t, h);
      const step = (gap * 1.05) / r;
      const spread = 1.7;
      const bare = Math.sin(h * 0.35 + index * 1.7) * 0.5 + Math.sin(h * 0.13 + index) * 0.5;
      for (let a = -spread + ((k * 0.382) % 1) * step; a < spread; a += step) {
        if (rand() < Math.max(0, 0.92 - h * 0.11) + (bare < -0.55 ? 0.35 : 0)) continue;
        const at = face + a + (rand() - 0.5) * step * 0.8;
        const y = t.foot + h + (rand() - 0.5) * row * 0.9;
        const n = [Math.cos(at), Math.sin(at)] as const;
        // The sun stands behind the grove: what is seen of a trunk is mostly in shade, with a bright edge.
        const sunny = 0.5 + 0.5 * ((n[0] * o.sun[0] + n[1] * o.sun[2]) / Math.max(1e-6, Math.hypot(o.sun[0], o.sun[2])));
        put(index, [axis(t, h) + n[0] * r, y, t.z + n[1] * r], at, { reach: h, tip: 0, shade: 0.22 + 0.7 * sunny + 0.16 * (rand() - 0.5), top });
      }
    }
    for (const b of boughsOf(t, rand)) hang(b, index, t, face, edge, top);
  });

  for (const p of PUDDLES) {
    if (p.size !== size) continue;
    const index = TREES.findIndex((t) => t.id === p.tree);
    const t = TREES[index]!;
    const top = Math.min(t.height, inView(t, 20));
    const step = gap * 2.3;
    for (let x = -p.rx; x < p.rx; x += step) {
      for (let z = -p.rz; z < p.rz; z += step * 1.25) {
        const [dx, dz] = [x + (rand() - 0.5) * step * 0.9, z + (rand() - 0.5) * step * 1.1];
        const away = Math.hypot(dx / p.rx, dz / p.rz);
        const clump = Math.sin(dx * 1.3 + p.x) + Math.sin(dz * 1.1 + p.z);
        if (away > 1 || rand() < away * 0.75 - clump * 0.22) continue;
        put(index, [p.x + dx, FLOOR + 0.12, p.z + dz], rand() * Math.PI * 2, { lie: 1, reach: 0, tip: 0, shade: 0.75 + 0.25 * rand(), top });
      }
    }
  }
  return out;

  /** A garland under a bough: rows down its side that faces the eye, and around its tip. */
  function hang(b: Bough, index: number, t: Tree, face: number, edge: number, top: number): void {
    const [cx, cz] = [Math.cos(b.turn), Math.sin(b.turn)];
    // The side of the bough turned to the eye; a bough that points at the eye shows both.
    const facing = Math.cos(b.turn + Math.PI / 2 - face) >= 0 ? 1 : -1;
    const head = Math.abs(Math.sin(b.turn - face));
    const step = gap / b.length;
    for (let u = 0.1 + rand() * step, k = 0; u <= 1.001; u += step, k++) {
      const [x, y, z] = boughAt(t, b, Math.min(1, u));
      if (y - t.foot > edge) continue;
      const depth = garland(b, u) * (t.size === 'near' ? 1 : 1.25);
      const sides = head < 0.45 ? 2 : 1;
      for (let s = 0; s < sides; s++) {
        const way = s === 0 ? facing : -facing;
        const rows = Math.max(1, Math.round((depth * 1.2) / gap));
        for (let r = 0; r < rows; r++) {
          const q = (r + 0.5 + (rand() - 0.5) * 0.7 + (k % 2) * 0.3) / rows;
          if (rand() < 0.07) continue;
          // Round like a sleeve: out over the bough, widest a third of the way down, in again at the hem.
          const bulge = 0.16 + 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(q * 1.7 - 0.7), 2.2))) * Math.min(1.7, 0.6 + depth * 0.4);
          const swing = (rand() - 0.5) * gap * 0.8;
          const at = b.turn + way * (Math.PI / 2 - (u > 0.86 ? (u - 0.86) * 7 : 0)) + (rand() - 0.5) * 0.7;
          put(index, [x - cz * way * bulge + cx * swing, y + 0.2 - q * (depth * 1.1 + 0.2), z + cx * way * bulge + cz * swing], at, {
            reach: b.h + b.length * u,
            tip: u,
            // Light from above: bright along the top, its own shadow below.
            shade: 1.04 - 0.95 * Math.pow(q, 0.8) + 0.2 * (rand() - 0.5) - (sides === 2 && u < 0.8 ? 0.12 : 0),
            top,
          });
        }
      }
    }
  }

  /** The same garland along a spray: a bough whose trunk stands outside the picture. */
  function garlandAlong(s: { readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }, index: number, top: number): void {
    const [dx, dy, dz] = [s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]];
    const length = Math.hypot(dx, dy, dz);
    const lot = rand();
    const b: Bough = { h: s.from[1] - FLOOR, turn: Math.atan2(dz, dx), length, rise: 0, droop: 0, lot };
    const step = gap / length;
    const face = Math.atan2(EYE.z - (s.from[2] + s.to[2]) / 2, EYE.x - (s.from[0] + s.to[0]) / 2);
    for (let u = 0.02; u <= 1; u += step) {
      const x = s.from[0] + dx * u;
      const y = s.from[1] + dy * (u * 0.55 + u * u * 0.45);
      const z = s.from[2] + dz * u;
      const depth = garland(b, u) * 0.95;
      const rows = Math.max(1, Math.round((depth * 1.15) / gap));
      for (let r = 0; r < rows; r++) {
        const q = (r + 0.5 + (rand() - 0.5) * 0.5) / rows;
        const bulge = 0.2 + 0.35 * Math.sqrt(Math.max(0, 1 - (q * 2 - 1) ** 2));
        const at = face + (rand() - 0.5) * 1.5;
        put(index, [x + Math.cos(face) * bulge, y - 0.1 - q * depth, z + Math.sin(face) * bulge], at, { reach: length * u + 4, tip: u, shade: 1 - 0.62 * q + 0.14 * (rand() - 0.5), top });
      }
    }
  }
}
