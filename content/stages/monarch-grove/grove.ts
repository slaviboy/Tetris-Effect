/**
 * Where the monarchs hang (pure TypeScript, unit-tested).
 *
 * A tree of the grove is two functions: how thick its trunk is at a height, and where a bough runs.
 * The insects are planted on them, shingled like roof tiles: upright on the bark, and in heavy
 * garlands under the boughs, as the oyamel firs of Michoacán carry them. Nothing of the tree itself
 * is drawn here. `slots.json` puts real firs at the same feet, at the same heights, and the insects
 * then hang on those.
 *
 * Distances and angles are those of the game's camera: the board stands in the middle of the
 * picture, so every tree stands well to one side, and no garland reaches into the calm cone.
 */
import { CLEAR_FAR, CLEAR_NEAR, EYE, GROUND } from './motion';

export type Size = 'fine' | 'near' | 'mid' | 'far';

export interface Tree {
  readonly id: string;
  /** Where the trunk stands. */
  readonly x: number;
  readonly z: number;
  readonly height: number;
  /** Radius of the trunk at the foot, the insects' coat included. */
  readonly trunk: number;
  /** Which butterfly it carries: the fewer dots, the further away. */
  readonly size: Size;
  /** The run's daylight (0..1) at which the sun reaches its crown. */
  readonly dawn: number;
  /** A bough that hangs into the picture from a tree outside it: no trunk to see. */
  readonly spray?: { readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] }[];
}

/** A tree seen `azimuth` degrees to the right of the board's axis, `distance` units from the eye. */
const stand = (id: string, azimuth: number, distance: number, height: number, trunk: number, size: Size, dawn: number): Tree => {
  const a = (azimuth * Math.PI) / 180;
  return { id, x: distance * Math.sin(a), z: EYE.z - distance * Math.cos(a), height, trunk, size, dawn };
};

const spray = (azimuth: number, distance: number, elevation: number): [number, number, number] => {
  const a = (azimuth * Math.PI) / 180;
  return [distance * Math.sin(a), EYE.y + distance * Math.tan((elevation * Math.PI) / 180), EYE.z - distance * Math.cos(a)];
};

/**
 * The grove. `dawn` is the order the sun takes: first the crowns against the light at the back,
 * then from tree to tree towards the board, so that the last to wake are the nearest.
 */
export const TREES: readonly Tree[] = [
  stand('left-near', -29, 46, 84, 1.6, 'near', 0.4),
  stand('right-near', 31.5, 54, 92, 1.7, 'near', 0.6),
  stand('left-mid', -39, 82, 88, 1.45, 'mid', 0.5),
  stand('right-mid', 22, 90, 90, 1.5, 'mid', 0.13),
  stand('left-back', -20, 112, 94, 1.6, 'mid', 0.05),
  stand('right-back', 38.5, 106, 86, 1.5, 'mid', 0.68),
  stand('left-far', -24.5, 158, 96, 1.7, 'far', 0.2),
  stand('right-far', 26.5, 170, 98, 1.7, 'far', 0.26),
  stand('left-deep', -15.8, 215, 92, 1.8, 'far', 0.09),
  stand('right-deep', 17, 235, 96, 1.8, 'far', 0.16),
  stand('left-haze', -11.5, 300, 98, 2, 'far', 0.36),
  stand('right-haze', 12.5, 330, 100, 2, 'far', 0.46),
  { id: 'left-spray', x: -21, z: 9, height: 40, trunk: 0, size: 'fine', dawn: 0.76, spray: [{ from: spray(-45, 27, 23), to: spray(-34, 28, 13.5) }, { from: spray(-40, 25, 25), to: spray(-29.5, 26.5, 18) }] },
  { id: 'right-spray', x: 21, z: 9, height: 40, trunk: 0, size: 'fine', dawn: 0.84, spray: [{ from: spray(46, 26, 22), to: spray(36, 27, 15) }, { from: spray(40, 29, 25.5), to: spray(30, 30, 17.5) }] },
];

/** The forest floor under the trunks. */
export const FLOOR = GROUND;

/** Patches of wet ground where they come down to drink: centre, half-extents, the tree they belong to. */
export const PUDDLES: readonly { readonly x: number; readonly z: number; readonly rx: number; readonly rz: number; readonly tree: string; readonly size: Size }[] = [
  { x: -17.5, z: -14, rx: 3.6, rz: 5.5, tree: 'left-near', size: 'near' },
  { x: 22, z: -19, rx: 3.8, rz: 5.5, tree: 'right-near', size: 'near' },
  { x: -27, z: -34, rx: 6, rz: 6, tree: 'left-mid', size: 'mid' },
  { x: 27, z: -40, rx: 5.5, rz: 6.5, tree: 'right-mid', size: 'mid' },
  { x: -34, z: -58, rx: 7, rz: 8, tree: 'left-back', size: 'mid' },
  { x: 45, z: -36, rx: 7, rz: 6, tree: 'right-back', size: 'mid' },
];

/** Radius of the coated trunk at `h` above the foot: it swells at the roots and thins to the top. */
export function trunkRadius(t: Tree, h: number): number {
  const k = Math.min(1, Math.max(0, h / t.height));
  return t.trunk * (Math.pow(1 - k, 0.75) * 0.9 + 0.1) * (1 + 0.45 * Math.exp(-h / 1.6));
}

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
  return [t.x + Math.cos(b.turn) * r, FLOOR + b.h + b.length * (b.rise * u - b.droop * u * u), t.z + Math.sin(b.turn) * r];
}

/** How deep the garland hangs below the bough at `u`: bunches, heaviest towards the end. */
export function garland(b: Bough, u: number): number {
  const bunch = (at: number, wide: number): number => Math.exp(-(((u - at) / wide) ** 2));
  const inner = 0.38 + 0.16 * b.lot;
  const outer = 0.76 + 0.14 * ((b.lot * 7.3) % 1);
  return 0.45 + 1.0 * bunch(inner, 0.13) * (0.4 + 0.6 * ((b.lot * 3.7) % 1)) + 1.55 * bunch(outer, 0.17);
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

/** Heights of the picture's edges at a tree, above the floor. */
function inView(t: { readonly x: number; readonly z: number }, elevation: number): number {
  return EYE.y + Math.hypot(t.x, EYE.z - t.z) * Math.tan((elevation * Math.PI) / 180) - FLOOR;
}

const eyeward = (t: { readonly x: number; readonly z: number }): number => Math.atan2(EYE.z - t.z, EYE.x - t.x);
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** The boughs of a tree: whorls of five, each turned from the one below, long at the foot and short at the top. */
export function boughsOf(t: Tree, rand: () => number): Bough[] {
  const out: Bough[] = [];
  if (t.spray) return out;
  const far = t.size === 'far';
  const gap = t.size === 'near' ? 6 : far ? 8.5 : 6.6;
  const top = Math.min(t.height * 0.93, inView(t, 24) + 5);
  let turn = rand() * Math.PI * 2;
  for (let h = t.size === 'near' ? 9 : 8; h < top; h += gap * (0.85 + 0.3 * rand())) {
    const k = h / t.height;
    const count = far ? 4 : 5;
    turn += 2.399;
    for (let i = 0; i < count; i++) {
      const way = turn + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const lot = rand();
      const long = t.height * 0.122 * Math.pow(1 - k, 0.8) * (0.66 + 0.56 * rand());
      const drop = (rand() - 0.5) * 1.6;
      // Straight behind the trunk nothing of it would be seen.
      if (apart(way, eyeward(t)) > 2.45) continue;
      let b: Bough = { h: h + drop, turn: way, length: long, rise: 0.06 + 0.42 * k, droop: 0.62 - 0.28 * k, lot };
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
const PITCH: Readonly<Record<Size, number>> = { fine: 0.34, near: 0.37, mid: 0.4, far: 0.56 };

/** Wingspans, in units of the board's cells: larger than life, so that each reads as a butterfly. */
export const WINGSPAN: Readonly<Record<Size, number>> = { fine: 1.3, near: 1.24, mid: 1.42, far: 1.95 };

/** The coarser the butterfly, the further from the eye it passes when the river goes by. */
const DEEP: Readonly<Record<Size, number>> = { fine: 0, near: 5, mid: 15, far: 60 };
/** Every so many insects of a near tree are drawn finely: they are the ones that come close. */
const FINE_EVERY = 9;

/** The finely drawn insects among those of the near trees, taken out of `near` into `fine`. */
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
      wake: Math.min(1, Math.max(0, (more.top - (y - FLOOR)) / more.top)),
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
    // The trunk: rows of shingles over the half that is seen, thinning towards the ground.
    const row = gap * 1.1;
    for (let h = 0.6, k = 0; h < edge; h += row, k++) {
      const r = trunkRadius(t, h);
      const step = (gap * 1.1) / r;
      const spread = 1.7;
      const bare = Math.sin(h * 0.35 + index * 1.7) * 0.5 + Math.sin(h * 0.13 + index) * 0.5;
      for (let a = -spread + ((k * 0.382) % 1) * step; a < spread; a += step) {
        if (rand() < (h < 6 ? 0.6 - h * 0.09 : 0) + (bare < -0.5 ? 0.4 : 0)) continue;
        const at = face + a + (rand() - 0.5) * step * 0.8;
        const y = FLOOR + h + (rand() - 0.5) * row * 0.9;
        const n = [Math.cos(at), Math.sin(at)] as const;
        // The sun stands behind the grove: what is seen of a trunk is mostly in shade, with a bright edge.
        const sunny = 0.5 + 0.5 * ((n[0] * o.sun[0] + n[1] * o.sun[2]) / Math.max(1e-6, Math.hypot(o.sun[0], o.sun[2])));
        put(index, [t.x + n[0] * r, y, t.z + n[1] * r], at, { reach: h, tip: 0, shade: 0.22 + 0.7 * sunny + 0.16 * (rand() - 0.5), top });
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
      if (y - FLOOR > edge) continue;
      const depth = garland(b, u) * (t.size === 'far' ? 1.2 : 1);
      const sides = head < 0.45 ? 2 : 1;
      for (let s = 0; s < sides; s++) {
        const way = s === 0 ? facing : -facing;
        const rows = Math.max(1, Math.round((depth * 1.2) / gap));
        for (let r = 0; r < rows; r++) {
          const q = (r + 0.5 + (rand() - 0.5) * 0.7 + (k % 2) * 0.3) / rows;
          if (rand() < 0.07) continue;
          const bulge = 0.16 + 0.42 * Math.sqrt(Math.max(0, 1 - (q * 2 - 1) ** 2)) * Math.min(1.25, 0.6 + depth * 0.4);
          const swing = (rand() - 0.5) * gap * 0.8;
          const at = b.turn + way * (Math.PI / 2 - (u > 0.86 ? (u - 0.86) * 7 : 0)) + (rand() - 0.5) * 0.7;
          put(index, [x - cz * way * bulge + cx * swing, y - 0.12 - q * depth * 1.15, z + cx * way * bulge + cz * swing], at, {
            reach: b.h + b.length * u,
            tip: u,
            shade: 1 - 0.72 * q + 0.14 * (rand() - 0.5) - (sides === 2 && u < 0.8 ? 0.15 : 0),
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
