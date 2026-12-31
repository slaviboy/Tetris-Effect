/**
 * "The Lost Kingdom": an old gate in the rainforest through which a stream has found its way, drawn once from the level's
 * eye as pictures of numbers that the level lights live, and the pool under it.
 *
 *     node scripts/build-kingdom.ts scene [--rough]     ruins, roots, land and forest, for Blender
 *     node scripts/build-kingdom.ts paint [--rough]     Blender works out the light on them, one light at a time
 *     node scripts/build-kingdom.ts air [--rough]       and the light that hangs in the mist
 *     node scripts/build-kingdom.ts pack [--rough]      its results as the level's pictures
 *     node scripts/build-kingdom.ts pool                the pool from above: how deep it is, and what stands in it
 *     node scripts/build-kingdom.ts fall                the ways drops take over the carved wall
 *     node scripts/build-kingdom.ts stars               the stars over Tikal in that night
 *
 * What is real: drones' and cameras' scans (CC BY) of the frieze of Xunantunich, of the arch of Labná, of the painted temple
 * Rosalila as the museum of Copán has built it up again in its full size, of stela A and altar Q of Copán, of roots, trunks and rocks. What is not: they stand hundreds of kilometres apart, and the lower corner
 * that the arch's scan lacks is its other one, turned over.
 * Run these steps again whenever the level's `place.ts` moves something.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { AIR, DAWN, DEEPEST, EARTH, EYE_HIGH, FALL, FAR, GATE, JAGUAR, MIRROR, MOONLIGHT, MOST, NEAR, NIGHT, POOL, REACH, SHORE, sideOf, STELA, SUNS, TEMPLE, WALL } from '../content/stages/lost-kingdom/place.ts';
import { byte, floats, halves, type Net, packed, pieceOf, type Place, rooted, runBlender, said, type Scan, SceneFolder, type Stand } from './baked-view.ts';
import { cutAt } from './city-shape.ts';
import { type Hit, Rays } from './light.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { readScan, ROOT } from './scan.ts';
import { chance, rough } from './watch-shape.ts';

const CACHE = join(ROOT, '.cache', 'kingdom');
const SCENE = join(CACHE, 'scene');
const LEVEL = join(ROOT, 'content/stages/lost-kingdom');
const RAD = Math.PI / 180;

/** From the site (x right, y over the water, z ahead) to Blender's metres: x right, y ahead, z up, the eye at nothing. */
const ahead = (x: number, y: number, z: number): Place => [x, z, y - EYE_HIGH];

/** How a scan is set down: the side of it (degrees round it) that shows `facing` degrees to the right of towards the viewer, its size, and which of its points stands where. */
interface Set {
  readonly side: number;
  readonly facing: number;
  readonly size: number;
  /** How much taller it is made than it is. */
  readonly taller?: number;
  /** Which way is up in the scan, if it was taken askew. */
  readonly up?: Place;
  readonly from: Place;
  readonly at: Place;
}
const setDown = ({ side, facing, size, taller = 1, up = [0, 1, 0], from, at }: Set) => {
  const [c, s] = [Math.cos((side - facing) * RAD) * size, Math.sin((side - facing) * RAD) * size];
  // The shortest turn that sets it upright.
  const lean = Math.hypot(up[0], up[2]);
  const [kx, kz] = lean > 1e-6 ? [-up[2] / lean, up[0] / lean] : [1, 0];
  const upright = (x: number, y: number, z: number): Place => {
    const on = (kx * x + kz * z) * (1 - up[1]);
    return [x * up[1] - kz * y * lean + kx * on, y * up[1] + (kz * x - kx * z) * lean, z * up[1] + kx * y * lean + kz * on];
  };
  return ([gx, gy, gz]: Place): Place => {
    const [x, y, z] = upright(gx - from[0], gy - from[1], gz - from[2]);
    return ahead(at[0] + x * c - z * s, at[1] + y * size * taller, at[2] - x * s - z * c);
  };
};

const smooth = (from: number, to: number, v: number): number => {
  const u = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return u * u * (3 - 2 * u);
};

// ---------------------------------------------------------------- the land

/** How far a point is from a line of points, and the line's own number there: its corner and how far on to the next. */
function besideOf(line: readonly (readonly [x: number, z: number])[], x: number, z: number, round: boolean): readonly [away: number, on: number] {
  let [best, on] = [Infinity, 0];
  for (let k = 0; k < line.length - (round ? 0 : 1); k++) {
    const [[ax, az], [bx, bz]] = [line[k]!, line[(k + 1) % line.length]!];
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) [best, on] = [d, k + t];
  }
  return [best, on];
}
/** Whether a point lies within a ring. */
function within(ring: readonly (readonly [x: number, z: number])[], x: number, z: number): boolean {
  let inside = false;
  ring.forEach(([ax, az], k) => {
    const [bx, bz] = ring[(k + 1) % ring.length]!;
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
  });
  return inside;
}
/** Metres into the pool from its shore; less than nothing on land. */
export const intoPool = (x: number, z: number, shore = SHORE): number => besideOf(shore, x, z, true)[0] * (within(shore, x, z) ? 1 : -1);
/** The pool as if it had no right bank close by. */
const OPEN_SHORE: typeof SHORE = [...SHORE.slice(0, SHORE.findIndex(([x]) => x === 27.4) + 1), [44, 21], [44, 2]];

/** Where the ground reaches the height of the wall: along its lip, and round the pool further and further off. */
const HIGH_GROUND: readonly (readonly [x: number, z: number])[] = [[-60, 84], [-24, 60], [-9, 46], [-1.5, 36.5], [3.4, 30.8], [WALL.from, WALL.lip + 0.25], [WALL.to, WALL.lip + 0.25], [29.4, 26.6], [31.6, 20], [30.6, 9], [28, -4], [90, -4], [90, 160], [-60, 160]];
/** The stream's way down to the gate, behind it: it comes from where the sun rises. */
const valley = (x: number, z: number): number => {
  const [dx, dz] = [Math.sin(24.6 * RAD), Math.cos(24.6 * RAD)];
  const on = (x - GATE.x) * dx + (z - GATE.z) * dz;
  return on < 0 ? 99 : Math.abs((x - GATE.x) * dz - (z - GATE.z) * dx) - on * 0.06;
};

/** The hill the temple stands on: a pyramid that has long been a part of the wood. */
const HILL = { wide: 11.4, long: 8.2, steep: 0.82 } as const;
const hill = (x: number, z: number): number => TEMPLE.y - HILL.steep * Math.hypot(Math.max(0, Math.abs(x - TEMPLE.x) - HILL.wide), Math.max(0, Math.abs(z - TEMPLE.z) - HILL.long));

/** The gate as the viewer has it (degrees to the right). */
const SEEN = Math.atan2(GATE.x, GATE.z) / RAD;
/** Where the stream runs between the gate and the edge it falls over: straight towards the viewer. */
const streamAt = (z: number): number => GATE.x - ((GATE.z - z) * GATE.x) / GATE.z;

/** The ground's height over the water at a place, and how deep it is under it. */
function landAt(x: number, z: number, shore = SHORE): number {
  const s = intoPool(x, z, shore);
  const bump = 0.16 * (rough(x / 2.3, z / 2.3, 3, 5) - 0.5) + 0.5 * (rough(x / 11, z / 11, 2, 6) - 0.5);
  if (s > 0) {
    // The bed goes down from the shore; where the stream falls in it has dug a hole.
    const hole = 1.1 * Math.exp(-((x - streamAt(WALL.foot)) ** 2) / 14 - (z - 22.6) ** 2 / 9);
    // Along the wall lies what has fallen from it.
    const rubble = 0.5 + 0.42 * Math.max(0, WALL.foot - 0.6 - z) + 0.5 * bump;
    const open = 2.6 * (1 - Math.exp(-s / 2.2));
    const under = smooth(WALL.from - 3, WALL.from + 2, x) * (1 - smooth(WALL.to - 2, WALL.to + 1, x));
    const at = open + (Math.min(open, Math.max(0.2, rubble)) - open) * under;
    return -(at + hole) * (1 + 0.35 * bump) - 0.02;
  }
  const bank = 0.52 * (1 - Math.exp(s / 0.75)) + 0.045 * Math.max(0, -s - 4) + bump * smooth(0, 2.5, -s);
  const [away, on] = besideOf(HIGH_GROUND, x, z, true);
  const beyond = within(HIGH_GROUND, x, z) ? away : -away;
  // Under the carved wall the ground rises as steeply as it leans; elsewhere it is a wooded slope.
  const wall = on > 4.95 && on < 6.6;
  const steep = wall ? 1.6 : 0.62;
  const top = WALL.high - 0.12 + 0.03 * Math.max(0, beyond - 6) + bump * smooth(2, 9, beyond);
  const v = valley(x, z);
  const deep = top + 1.1 * smooth(2, 8, beyond) - 0.2;
  const hills = beyond < 0 ? top + steep * beyond : top + (v < 90 ? Math.min(0.9 * smooth(3, 9, beyond) + 0.02 * Math.max(0, beyond - 6), 1.2) : 0) + 1.5 * smooth(3.5, 12, v < 90 ? v : 0);
  const slope = beyond > 0 && v < 4 ? Math.min(hills, deep) : hills;
  // From the water it rises no steeper than ferns can stand.
  return Math.max(bank, wall && z > WALL.foot - 1 ? slope : Math.min(Math.max(slope, hill(x, z) + 0.5 * bump), bank + 0.9 * -s - 0.1));
}

/**
 * The two banks close by belong to the picture near by, as far ahead as this (left, right; metres). In the picture behind it the
 * left one is sawn off right under the water, and the right one is not there at all, the pool goes on under it: it lies between
 * the viewer and the water behind it, and would stand in the way of every sight that the water has bent.
 */
const CLOSE = { left: 18.5, right: 16 } as const;
const SAWN = -0.05;
const closeBy = (x: number, z: number): boolean => z < (x < 0 ? CLOSE.left : CLOSE.right);
/** The ground as the picture behind has it. */
const landBehind = (x: number, z: number): number => (x > 0 && z < 21 ? landAt(x, z, OPEN_SHORE) : closeBy(x, z) ? Math.min(SAWN, landAt(x, z)) : landAt(x, z));

/** The land ahead as a fan: columns by the way they go, rows further and further apart. `high` says how high it is, `keep` what of it is wanted. */
function fan(near: number, far: number, columns: number, grow: number, high: (x: number, z: number) => number, keep: (x: number, z: number, h: number) => boolean = () => true): Net {
  const rows = Math.ceil(Math.log(far / near) / Math.log(grow)) + 1;
  const place = new Float32Array((columns + 1) * rows * 3);
  const deep = new Float32Array((columns + 1) * rows);
  const wanted = new Uint8Array((columns + 1) * rows);
  for (let i = 0; i <= columns; i++) {
    const a = (-58 + (116 * i) / columns) * RAD;
    for (let k = 0; k < rows; k++) {
      const r = near * grow ** k;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      const h = high(x, z);
      place.set(ahead(x, h, z), (i * rows + k) * 3);
      deep[i * rows + k] = -h;
      wanted[i * rows + k] = keep(x, z, h) ? 1 : 0;
    }
  }
  const index = new Uint32Array(columns * (rows - 1) * 6);
  let o = 0;
  for (let i = 0; i < columns; i++)
    for (let k = 0; k < rows - 1; k++) {
      const [a, b, c, d] = [i * rows + k, (i + 1) * rows + k, (i + 1) * rows + k + 1, i * rows + k + 1];
      if (!(wanted[a]! || wanted[b]! || wanted[c]! || wanted[d]!)) continue;
      index.set([a, b, c, a, c, d], o);
      o += 6;
    }
  return { place, index: index.slice(0, o), own: { deep } };
}

// ---------------------------------------------------------------- what was built, and what has grown over it

const STONE = { frieze: [1.35, 1.26, 1.04], gate: [1.1, 1.12, 1.06], stela: [1.35, 1.32, 1.25], altar: [1.75, 1.78, 1.72], temple: [0.98, 0.84, 0.74], white: [1.45, 5.2, 6.4] } as const;

/** Where the frieze stands. */
const FRIEZE: Set = { side: 0, facing: 0, size: 1.15, from: [-7.24, 1.32, -7], at: [WALL.from, WALL.high, WALL.foot] };
/** The gate, half as large again as its scan says it is, as the real one is; it looks at the viewer, or nobody would see through it. */
const ARCH: Set = { side: 0, facing: -23.4, size: 1.45, from: [0.55, -1.16, -7], at: [GATE.x, GATE.floor, GATE.z] };
const COPAN: Set = { side: 270, facing: STELA.facing, size: 0.96, from: [0.45, 1.2, 0], at: [STELA.x, 0.42, STELA.z] };
/** The altar lies before its stela and looks the same way; the ground has risen round it. */
const ALTAR: Set = { side: 0, facing: STELA.facing, size: 0.1075, up: [-0.0162, 0.978, 0.2081], from: [-0.146, 5.71, 1.39], at: [JAGUAR.x, JAGUAR.y, JAGUAR.z] };
const PAINTED: Set = { side: 0, facing: TEMPLE.facing, size: TEMPLE.size, from: [6.15, -6.1, 0.05], at: [TEMPLE.x, TEMPLE.y, TEMPLE.z] };
/** Its scan has the light of the museum in it, which comes from above: how bright its red paint is, by the scan's own height. */
const MUSEUM = [[-6, 0.165], [-5.1, 0.18], [-4.2, 0.17], [-3.3, 0.2], [-2.4, 0.23], [-1.5, 0.3], [-0.6, 0.5], [0.3, 0.54], [1.2, 0.59], [2.1, 0.69], [3, 0.76], [3.9, 0.83], [5.3, 0.83]] as const;
/** What a colour of the scan is to be multiplied by so that all of it hangs in the same light. */
const evened = (y: number): number => {
  const k = Math.max(1, MUSEUM.findIndex(([at]) => at >= y));
  const [[a, low], [b, high]] = [MUSEUM[k - 1]!, MUSEUM[k]!];
  return 0.42 / (low + (high - low) * Math.min(1, Math.max(0, (y - a) / (b - a))));
};
/** The fig's roots: down over the right end of the wall and into the water. */
const FIG: Set = { side: 270, facing: -14, size: 0.62, from: [5.4, -5.08, -3.6], at: [20.9, -0.5, 25.1] };

function ruins(out: SceneFolder): void {
  const stone = { joined: 50 } as const;
  const frieze = readScan('xunantunich-frieze');
  out.net('frieze', 'ruin', pieceOf(frieze, () => true, setDown(FRIEZE)), { ...stone, tint: STONE.frieze, moss: 0.85, stream: [13.9, 2.5] });

  const arch = readScan('labna-arch');
  out.net('gate', 'ruin', pieceOf(arch, (x, y, z) => y > -2.5 && !(x < -5.2 && z > -5.5) && !(x > 2.9 && z > -6.35), setDown(ARCH)), { ...stone, tint: STONE.gate, moss: 0.9 });
  // The lower corner on the right was not scanned: the one on the left, turned over at the middle of the opening.
  const left: Scan = { ...arch, soup: cutAt(cutAt(arch.soup, 0, -0.35, -1), 1, -0.2, -1) };
  const over = setDown(ARCH);
  out.net('corner', 'ruin', pieceOf(left, (x, y, z) => x > -4.6 && y > -2.3 && z > -8.2 && z < -3.2, ([x, y, z]) => over([1.1 - x, y, z]), true), { ...stone, tint: STONE.gate, moss: 0.9 });

  const copan = readScan('copan-stela-a');
  out.net('stela', 'ruin', pieceOf(copan, (x, y, z) => y > 1.06 && Math.abs(x - 0.45) < 1.05 && Math.abs(z) < 1.05, setDown(COPAN)), { ...stone, tint: STONE.stela, moss: 0.75, near: true });

  const altar = readScan('copan-altar-q');
  out.net('altar', 'ruin', pieceOf(altar, () => true, setDown(ALTAR)), { ...stone, tint: STONE.altar, moss: 0.62, near: true });

  // Behind its door the museum has closed it with a board: out that goes. The room there gets a back wall, pieces of the plain
  // wall beside the door, white as the Maya had their rooms.
  const rosalila = readScan('rosalila');
  const templed = setDown(PAINTED);
  const painted = pieceOf(rosalila, (x, y, z) => y > -6.12 && !(x > 5.4 && x < 7.24 && y > -5.98 && y < -3.84 && z > 4.3 && z < 4.88), templed);
  const upIn = (net: Net, k: number): number => (net.place[k * 3 + 2]! + EYE_HIGH - TEMPLE.y) / TEMPLE.size + PAINTED.from[1];
  for (const [k, middle] of [4.95, 6.15, 7.35].entries()) {
    const back = pieceOf(rosalila, (x, y, z) => x > 4.15 && x < 5.37 && y > -6.0 && y < -3.7 && z > 4.6, ([x, y, z]) => templed([k === 1 ? middle - (x - 4.76) : middle + x - 4.76, y, z - 1.75]), k === 1);
    out.net(`back${k}`, 'ruin', { ...back, own: { even: Float32Array.from({ length: back.place.length / 3 }, (_, i) => evened(upIn(back, i))) } }, { ...stone, tint: STONE.white, moss: 0.3, even: true });
  }
  const [tc, ts] = [Math.cos(TEMPLE.facing * RAD), Math.sin(TEMPLE.facing * RAD)];
  const even = Float32Array.from({ length: painted.place.length / 3 }, (_, k) => {
    const [r, a, u] = [painted.place[k * 3]! - TEMPLE.x, painted.place[k * 3 + 1]! - TEMPLE.z, painted.place[k * 3 + 2]! + EYE_HIGH - TEMPLE.y];
    // Inside, behind its doors, it is dark: the backs of its walls show what is painted on their faces.
    const inside = u < 5.2 && Math.abs(r * tc + a * ts) < 7.75 && Math.abs(a * tc - r * ts) < 5.2;
    return evened(upIn(painted, k)) * (inside ? 0.6 : 1);
  });
  out.net('temple', 'ruin', { ...painted, own: { even } }, { ...stone, tint: STONE.temple, moss: 0.8, even: true });

  const fig = readScan('jungle-tree-roots');
  out.net('fig', 'wood', pieceOf(fig, () => true, setDown(FIG)), { joined: 60, tint: [1.55, 1.45, 1.25] });

  // The trunk that stands at the right edge, close by.
  const trunk = readScan('jungle-tree');
  const rooted = setDown({ side: 180, facing: -30, size: 2.6, taller: 1.3, from: [0, -1.75, 2.1], at: [10.3, -0.3, 10.2] });
  // Beside it lay some beams of today when it was scanned: out they go, as the viewer sees them (across and up for a metre ahead).
  const BEAMS = [[0.53, -0.26], [0.744, -0.26], [0.731, -0.299], [0.718, -0.328], [0.702, -0.347], [0.687, -0.367], [0.664, -0.396], [0.6, -0.39], [0.53, -0.4]] as const;
  out.net('trunk', 'wood', pieceOf(trunk, (x, y, z) => { const [r, a, u] = rooted([x, y, z]); return !within(BEAMS, r / a, u / a); }, rooted), { joined: 60, tint: [1.35, 1.3, 1.15], near: true });

  // Rocks where the stream falls in, and along the shore: scans that are whole, for the water shows them from below.
  const rocks: readonly (readonly [scan: number, turn: number, long: number, deep: number, x: number, z: number, near?: boolean])[] = [
    [0, 20, 2.7, 0.55, 10.2, 24.3],
    [1, 250, 3.3, 0.6, 18.3, 23.9],
    [3, 0, 2.2, 0.7, 7.4, 23.7],
    [0, 170, 3.1, 0.6, 21.9, 23.9],
    [5, 75, 2.1, 0.62, 15.7, 24.3],
    [6, 90, 2.5, 0.5, 3.6, 26.9],
    [2, 310, 2.5, 0.45, 0.6, 29.6],
    [5, 230, 2.1, 0.4, -3.4, 30.4],
    [1, 160, 2.7, 0.45, -7.6, 28.6],
    [3, 300, 2.3, 0.4, -10.1, 24],
    [6, 200, 2.3, 0.5, -4.6, 11.2, true],
    // Smaller ones, sunk into the banks close by.
    [1, 40, 1.5, 0.3, -4.75, 9.4, true],
    [2, 130, 1.3, 0.2, -5.35, 12.6, true],
    [3, 220, 1.2, 0.2, -7.1, 16, true],
    [5, 15, 1.4, 0.22, -9.3, 18.6, true],
    [3, 60, 0.8, 0.14, -4.95, 10.3, true],
    [6, 310, 1.7, 0.3, -6.2, 14.3, true],
    [2, 200, 1.3, 0.2, 6.2, 9.7, true],
    [3, 20, 1.25, 0.24, 6.55, 10.9, true],
    [5, 120, 1.3, 0.2, 7.6, 11.95, true],
  ];
  const kinds = new Map<number, { readonly scan: Scan; readonly low: Place; readonly high: Place }>();
  rocks.forEach(([which, turn, long, deep, x, z, near], k) => {
    if (!kinds.has(which)) {
      const scan = which ? readScan('polyhaven/rock_moss_set_01/rock_moss_set_01_2k.gltf', undefined, (thing) => thing.endsWith(`rock0${which}`)) : readScan('polyhaven/boulder_01/boulder_01_2k.gltf');
      const [low, high]: [number[], number[]] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      scan.soup.position.forEach((v, i) => void ([low[i % 3], high[i % 3]] = [Math.min(low[i % 3]!, v), Math.max(high[i % 3]!, v)]));
      kinds.set(which, { scan, low: low as unknown as Place, high: high as unknown as Place });
    }
    const { scan, low, high } = kinds.get(which)!;
    const foot: Place = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2];
    // Those close by lie on their bank, wherever it is; the others so deep under the water.
    const at: Place = [x, near ? landAt(x, z) - deep : -deep, z];
    const lies = setDown({ side: turn, facing: 0, size: long / Math.max(high[0] - low[0], high[2] - low[2]), from: foot, at });
    out.net(`rock${k}`, 'ruin', pieceOf(scan, () => true, lies), { ...stone, tint: which ? ([1.18, 1.3, 1.36] as const) : ([1.05, 1.1, 1.1] as const), moss: 0.5, ...(near ? { near } : {}) });
  });
}

// ---------------------------------------------------------------- what grows

function forest(): Record<string, Stand[]> {
  const out: Record<string, Stand[]> = {};
  const plant = (kind: string, x: number, z: number, tall: number, turn: number, y = landAt(x, z), lean: readonly [number, number] = [0, 0]): void => {
    (out[kind] ??= []).push([...ahead(x, y - 0.04, z), turn, tall, ...lean]);
  };
  const pick = (kinds: readonly string[], v: number): string => kinds[Math.min(kinds.length - 1, Math.floor(v * kinds.length))]!;

  // The fig itself, on its roots, and the trees at the back of everything.
  plant('canopy', 21.9, 30, 24, 1.1, 4.6, [0.05, -0.02]);

  /** How high a tree may be at a place so that the sky stays open over the pool and over the gate. */
  const free = (x: number, z: number): number => {
    // The temple stands on its hill alone, and what grows before it is lower than its floor.
    if (Math.abs(x - TEMPLE.x) < HILL.wide && Math.abs(z - TEMPLE.z) < HILL.long) return 0;
    const a = Math.atan2(x, z) / RAD;
    const low = EYE_HIGH + z * 0.12;
    const open = Math.min(smooth(-41, -37, a), 1 - smooth(37, 46, a));
    // Nothing stands in the gate, nor before it, and what stands before the temple is lower than its foot.
    const v = z > GATE.z ? valley(x, z) : 99;
    if (v < 7.5) return 2;
    if (z < GATE.z + 3 && x > 0.2 * z && x < 0.74 * z) return z < WALL.lip ? (x < WALL.from + 0.4 + 1.1 * (z - WALL.foot) ? 1.1 : 0) : EYE_HIGH + (z * (GATE.floor + 0.1 - EYE_HIGH)) / GATE.z - landAt(x, z);
    if (z < TEMPLE.z && x < -0.2 * z && x > -0.66 * z) return EYE_HIGH + z * 0.06 - landAt(x, z);
    return low * open + 26 * (1 - open);
  };
  /** How far a crown reaches to the side, for each metre of a tree's height. */
  const CROWN: Readonly<Record<string, number>> = { canopy: 0.36, 'orchid-tree': 0.55, 'feather-tree': 1.15, 'royal-palm': 0.16 };
  /** Whether a crown would hang into the gate's opening, or before the temple. */
  const hides = (kind: string, x: number, z: number, tall: number): boolean =>
    (z > GATE.z && Math.abs(x - z * Math.tan(SEEN * RAD)) < 1.6 + 0.052 * z + (CROWN[kind] ?? 0.45) * tall) ||
    (z < TEMPLE.z && landAt(x, z) + tall > EYE_HIGH + z * 0.07 && Math.abs(x / z - TEMPLE.x / TEMPLE.z) < 0.15 + ((CROWN[kind] ?? 0.45) * tall * 0.8) / z);
  const TALL = ['canopy', 'canopy', 'orchid-tree', 'feather-tree', 'canopy', 'royal-palm'];
  const LOW = ['orchid-tree', 'feather-tree', 'palm-1', 'palm-2', 'palm-3', 'pachira-1', 'pachira-3', 'orchid-tree', 'broad-1'];
  const UNDER = ['broad-1', 'broad-2', 'split-1', 'split-2', 'split-3', 'fern-1', 'fern-2', 'pachira-2', 'bamboo-palm', 'fern-3'];
  // The wood, in cells: the further off, the wider.
  const grow = (cell: number, near: number, far: number, seed: number, thick: number, each: (x: number, z: number, c: (n: number) => number) => void): void => {
    for (let i = -Math.ceil(90 / cell); i * cell < 90; i++)
      for (let j = Math.floor(near / cell); j * cell < far; j++) {
        const c = (n: number): number => chance(i, j, seed + n);
        const [x, z] = [(i + 0.1 + 0.8 * c(1)) * cell, (j + 0.1 + 0.8 * c(2)) * cell];
        if (Math.abs(x) > 14 + z * 1.15 || c(3) > thick) continue;
        each(x, z, c);
      }
  };
  /** Metres from the shore on land, and how far from what must stay in view: the wall, the gate with its steps, the stela, the jaguar. */
  const room = (x: number, z: number): number => {
    const up = z - WALL.foot;
    if (up > -5 && z < WALL.lip + 0.6 && x > WALL.from + 0.4 + 1.1 * Math.max(0, up) && x < WALL.to - 0.4) return -1;
    const [gx, gz] = [x - GATE.x, z - GATE.z];
    const [c, s] = [Math.cos(ARCH.facing * RAD), Math.sin(ARCH.facing * RAD)];
    const [across, before] = [gx * c + gz * s, -(gz * c - gx * s)];
    if ((across > -7.6 && across < 7.2 && before > -3.6 && before < 3.4) || (z < GATE.z && z > WALL.lip && Math.abs(x - streamAt(z)) < 2.6)) return -1;
    return -intoPool(x, z);
  };
  grow(5.6, 34, 120, 100, 0.95, (x, z, c) => {
    if (room(x, z) < 3) return;
    const most = free(x, z);
    const tall = 15 + 11 * c(4);
    const kind = pick(TALL, c(5));
    if (most > tall * 0.75 && !hides(kind, x, z, Math.min(most, tall))) plant(kind, x, z, Math.min(most, tall), 6.28 * c(6));
  });
  grow(3.1, 26, 100, 200, 0.92, (x, z, c) => {
    if (room(x, z) < 2) return;
    const most = free(x, z);
    const tall = 4.5 + 5.5 * c(4);
    const kind = pick(LOW, c(5));
    if (most > 3 && !hides(kind, x, z, Math.min(most, tall))) plant(kind, x, z, Math.min(most, tall), 6.28 * c(6));
  });
  // Ferns and young plants on every slope one sees.
  grow(0.8, 16, 46, 700, 0.8, (x, z, c) => {
    if (room(x, z) < 0.35 || (x < 0 && z < 20) || (z > GATE.z - 2 && valley(x, z) < 2.6)) return;
    const most = Math.max(free(x, z), 0.4);
    plant(pick(['fern-1', 'fern-2', 'fern-3', 'bank-fern-1', 'bank-fern-2', 'round-1', 'sword-1', 'sword-2'], c(5)), x, z, Math.min(most, 0.45 + 0.75 * c(4)), 6.28 * c(6));
  });
  grow(1.25, 9, 60, 300, 0.95, (x, z, c) => {
    if (room(x, z) < 0.9 || Math.hypot(x - STELA.x, z - STELA.z) < 3.2 || (x < 0 && z < 20) || (x > 0 && z < 18)) return;
    const most = free(x, z);
    const tall = Math.min(most, 1.1 + 1.9 * c(4));
    if (most > 0.5 && !hides('', x, z, tall)) plant(pick(UNDER, c(5)), x, z, tall, 6.28 * c(6));
  });

  // Tall ones on the right bank, outside the picture: the light of the day comes through their leaves.
  for (const [kind, x, z, tall] of [['canopy', 36, 29, 24], ['orchid-tree', 35, 21, 13], ['canopy', 46, 24, 27], ['canopy', 49, 13, 25]] as const) plant(kind, x, z, tall, x + z);

  // The left bank, close by: ferns and broad leaves round the stela, with room for the animal that lives there.
  const bank = (cell: number, seed: number, kinds: readonly string[], low: number, high: number, apart: number): void => {
    for (let i = 0; i * cell < 15; i++)
      for (let j = 0; j * cell < 13; j++) {
        const c = (n: number): number => chance(i, j, seed + n);
        const [x, z] = [-18.5 + (i + c(1)) * cell, 7 + (j + c(2)) * cell];
        const s = -intoPool(x, z);
        if (s < 0.25) continue;
        // Free: the altar and what is in front of it, and the stela's face.
        const [jx, jz] = [x - JAGUAR.x, z - JAGUAR.z];
        if (Math.hypot(jx, jz) < 1.4 + apart || (jz < 0.4 && Math.abs(x - (JAGUAR.x * z) / JAGUAR.z) < 1.3 + apart * 0.5 && !(high < 1 && jz < -1.5 && c(9) < 0.45))) continue;
        if (Math.hypot(x - STELA.x, z - STELA.z) < 1 || (z < STELA.z && Math.abs(x - (STELA.x * z) / STELA.z) < 0.55 + apart * 0.8 && high > 0.6)) continue;
        // One stood behind the altar with a single black leaf in view.
        if (c(3) > 0.9 || Math.hypot(x + 7.4, z - 16.05) < 0.95) continue;
        plant(`${pick(kinds, c(5))}@near`, x, z, low + (high - low) * c(4) ** 1.5, 6.28 * c(6));
      }
  };
  bank(0.62, 400, ['fern-1', 'fern-2', 'fern-3', 'bank-fern-1', 'bank-fern-2', 'sword-2'], 0.35, 0.95, 0);
  bank(1.35, 500, ['round-1', 'round-2', 'sword-1', 'sword-3', 'split-2', 'split-3'], 0.55, 1.35, 0.25);
  // What sprouts out of the fallen leaves where nothing else stands.
  for (let i = 0; i < 260; i++) {
    const c = (n: number): number => chance(i, 13, 1700 + n);
    const [x, z] = [-11 + 7.6 * c(1), 7.2 + 7.4 * c(2)];
    if (intoPool(x, z) > -0.12 || Math.hypot(x - JAGUAR.x, z - JAGUAR.z) < 1.25) continue;
    plant(`${pick(['bank-fern-1', 'bank-fern-2', 'fern-3', 'sword-2', 'fern-1', 'round-2'], c(3))}@near`, x, z, 0.1 + 0.2 * c(4) ** 2, 6.28 * c(5));
  }
  // Taller ones behind it, against the wood.
  for (const [kind, x, z, tall, turn] of [
    ['broad-1', -13.6, 14.2, 3.1, 0.4], ['broad-2', -11.9, 17.2, 2.9, 2.2], ['pachira-1', -15.4, 16.5, 5.2, 1.1], ['split-1', -11.4, 12.6, 1.9, 4.1], ['bamboo-palm', -13.2, 11.6, 2.4, 0.2], ['palm-2', -14.6, 19.5, 6.4, 3.3],
  ] as const) plant(`${kind}@near`, x, z, tall, turn);
  // Low ferns that lean on the altar, and on the big root on the right.
  for (const [kind, x, z, tall] of [['bank-fern-1', -7.95, 12.35, 0.5], ['fern-1', -7.7, 11.75, 0.42], ['bank-fern-2', -5.45, 12.75, 0.46], ['fern-3', -5.75, 11.95, 0.34], ['bank-fern-1', -8.0, 13.5, 0.6]] as const) plant(`${kind}@near`, x, z, tall, x * 3);
  for (let i = 0; i < 150; i++) {
    const c = (n: number): number => chance(i, 11, 1500 + n);
    const [x, z] = [5.7 + 5.4 * c(1), 7.4 + 6.4 * c(2)];
    const s = -intoPool(x, z);
    if (s < 0.08 || s > 2.8 || x > 0.98 * z || c(6) < (s - 1.2) * 0.4) continue;
    plant(`${pick(['bank-fern-1', 'bank-fern-2', 'fern-1', 'fern-3', 'sword-2'], c(3))}@near`, x, z, 0.28 + 0.4 * c(4), 6.28 * c(5));
  }
  // Fallen stones on the bed: many along the wall, few in the middle.
  for (let k = 0; k < 260; k++) {
    const c = (n: number): number => chance(k, 3, 900 + n);
    const [x, z] = [-9 + 36 * c(1), 6 + 19 * c(2) ** 0.55];
    if (intoPool(x, z) < 0.3 || c(3) > (x > WALL.from ? 0.9 : 0.35)) continue;
    const tall = 0.14 + 0.34 * c(4) ** 2;
    plant(`mossy-${1 + Math.floor(c(5) * 4.999)}`, x, z, tall, 6.28 * c(6), landBehind(x, z) - 0.3 * tall, [c(7) - 0.5, c(8) - 0.5]);
  }
  // What grows on the wall: along its lip and on its ends, thin over the carvings.
  for (let k = 0; k < 90; k++) {
    const c = (n: number): number => chance(k, 7, 600 + n);
    const x = WALL.from + (WALL.to - WALL.from) * c(1);
    if (Math.abs(x - streamAt(WALL.lip)) < 2.2) continue;
    plant(pick(['fern-1', 'fern-3', 'bank-fern-1', 'bank-fern-2', 'split-2'], c(2)), x, WALL.lip + 0.15 + 0.9 * c(3), 0.4 + 0.7 * c(4), 6.28 * c(5), WALL.high - 0.12);
  }
  // Ferns and vines have found the painted temple: on its terrace, on the shoulders over it, on the edge of its roof.
  const on = setDown(PAINTED);
  for (let k = 0; k < 46; k++) {
    const c = (n: number): number => chance(k, 17, 1900 + n);
    const [level, wide, long] = k < 34 ? [-0.98, 7.5, 5.0] : [5.12, 3.2, 1.6];
    const side = c(1) < 0.62;
    const spot: Place = side ? [6.15 + wide * (2 * c(2) - 1), level, long * (0.9 + 0.08 * c(3))] : [6.15 + wide * (0.92 + 0.06 * c(3)), level, long * (2 * c(2) - 1)];
    // Its masks stay to be seen.
    if (level < 0 && side && Math.abs(spot[0] - 6.15) < 1.1) continue;
    const [x, z, up] = on(spot);
    const hangs = c(4) < 0.3;
    const tall = hangs ? 0.9 + 1.1 * c(5) : 0.35 + 0.6 * c(5);
    plant(hangs ? `hanging-${1 + Math.floor(c(6) * 2.999)}` : pick(['fern-1', 'fern-3', 'bank-fern-1', 'bank-fern-2'], c(6)), x, z, tall, 6.28 * c(7), up + EYE_HIGH - (hangs ? tall * 0.86 : 0));
  }
  for (let k = 0; k < 90; k++) {
    const c = (n: number): number => chance(k, 19, 2100 + n);
    const [x, z] = [TEMPLE.x - 11 + 23.5 * c(1), TEMPLE.z - 6.3 - 2.6 * c(2)];
    if (Math.abs(x - TEMPLE.x - 0.4) < 1.5) continue;
    plant(pick(['fern-1', 'fern-3', 'bank-fern-1', 'bank-fern-2', 'sword-1'], c(3)), x, z, 0.35 + 0.55 * c(4), 6.28 * c(5));
  }
  // Vines from branches over the picture's upper corners.
  for (const [k, x, top, z, long, turn] of [[1, -11.6, 9.4, 11.8, 3.9, 0.2], [2, -10.2, 9.0, 12.4, 3.0, -0.25], [3, -8.7, 8.7, 11.6, 2.1, 0.1], [1, 9.9, 9.0, 11.6, 3.4, 0.5], [2, 9.1, 8.9, 10.9, 2.5, -0.3], [3, 8.1, 8.4, 11.2, 1.5, 0.2], [3, 7.2, 8.4, 11.8, 1.1, -0.4]] as const) plant(`hanging-${k}@near`, x, z, long, turn, top - long);
  return out;
}

/** Where light wakes when many rows go at once: in the painted temple and before its great mask, in the gate's two rooms, and behind the masks of the wall. */
const gated = setDown(ARCH);
const walled = setDown(FRIEZE);
const templed = setDown(PAINTED);
const ROOMS: readonly (readonly [at: Place, strong: number])[] = [
  ...([[6.9, -4.5, 4.1], [5.6, -5.2, 4.35]] as const).map((p) => [templed(p), 0.85] as const),
  ...([[3.9, 2.1, 4.3], [8.5, 2.1, 4.3]] as const).map((p) => [templed(p), 3.2] as const),
  ...([[-2.25, -0.5, -7.2], [3.3, -0.65, -7.15], [-2.1, 1.28, -7.1], [3.2, 1.05, -7.1]] as const).map((p) => [gated(p), 1] as const),
  ...([[-2.4, -1.9, -7.6], [2.6, -1.9, -7.4], [7.4, -1.9, -7.6], [-0.2, -0.3, -9.2], [5.4, -0.3, -9]] as const).map((p) => [walled(p), 1] as const),
];

function scene(): void {
  const out = new SceneFolder(SCENE);
  ruins(out);
  out.net('land', 'land', fan(3, 170, 1500, 1.0065, landBehind));
  // A finger's breadth higher where the two lie over each other.
  out.net('bank', 'land', fan(3, 26, 2000, 1.0045, (x, z) => landAt(x, z) + 0.012, (x, z, h) => closeBy(x, z - 1) && h > -0.4), { near: true });
  said('ruins and land');
  for (const [kind, stands] of Object.entries(forest())) out.grown(kind, stands);
  out.save({ water: -EYE_HIGH, jade: ROOMS.map(([at]) => at) });
  said('written');
}

// ---------------------------------------------------------------- the light on it

/** The lights: the open sky, the glow before the sun, the moon behind the viewer, the suns of the morning and of the afternoon, and the light that wakes in the old rooms. */
const LIGHTS = [
  { name: 'sky', kind: 'sky', rays: 96 },
  { name: 'dawn', kind: 'glow', side: sideOf(DAWN), narrow: 2, strength: 2.4, rays: 80 },
  { name: 'moon', kind: 'far', side: sideOf(MOONLIGHT[0]), up: MOONLIGHT[1], wide: 1.2, rays: 80 },
  { name: 'morning', kind: 'far', side: sideOf(SUNS.morning[0]), up: SUNS.morning[1], rays: 80 },
  { name: 'late', kind: 'far', side: sideOf(SUNS.late[0]), up: SUNS.late[1], rays: 64 },
  { name: 'jade', kind: 'jade', size: 0.12, reach: 1.6, strong: ROOMS.map(([, strong]) => strong), rays: 160 },
] as const;

/** The three pictures, and how much smaller they are for a rough look. */
const views = (small: boolean) => {
  const by = small ? 4 : 1;
  const share = small ? 0.25 : 1;
  return [
    { name: 'far', shape: 'flat', ...FAR, wide: FAR.wide / by, high: FAR.high / by, share },
    { name: 'near', shape: 'flat', ...NEAR, wide: NEAR.wide / by, high: NEAR.high / by, share },
    { name: 'mirror', shape: 'flat', ...MIRROR, wide: MIRROR.wide / by, high: MIRROR.high / by, share, down: 2 * EYE_HIGH, above: -EYE_HIGH + 0.01 },
  ] as const;
};

/** The misty air: how thick it is, and how much of the light goes on nearly the way it came; between two corners of the site. */
const MIST = { thick: 0.0016, forward: 0.62, box: [ahead(-90, 0, 3), ahead(90, 34, 150)] } as const;
const SHAFTS = [
  { name: 'gate', kind: 'far', side: sideOf(SUNS.gate[0]), up: SUNS.gate[1], wide: 0.53, rays: 256 },
  { name: 'morning', kind: 'far', side: sideOf(SUNS.morning[0]), up: SUNS.morning[1], wide: 0.53, rays: 256 },
] as const;

function air(small: boolean): void {
  const out = join(CACHE, small ? 'rough-air' : 'air');
  mkdirSync(out, { recursive: true });
  const by = small ? 2 : 1;
  const job = { name: 'far', shape: 'flat', ...FAR, wide: AIR.wide / by, high: AIR.high / by, out, mist: MIST, lights: SHAFTS.map((l) => ({ ...l, rays: l.rays / (small ? 4 : 1) })) };
  writeFileSync(join(out, 'job.json'), JSON.stringify(job));
  runBlender('bake_kingdom.py', 'view', SCENE, join(out, 'job.json'));
}

function paint(small: boolean, only: readonly string[]): void {
  const lights = only.filter((o) => LIGHTS.some((l) => l.name === o));
  const which = only.filter((o) => !lights.includes(o));
  if (!existsSync(join(SCENE, 'plants.blend')) || which.includes('plants')) runBlender('bake_kingdom.py', 'plants', SCENE);
  for (const view of views(small)) {
    if (which.length && !which.includes(view.name)) continue;
    const out = join(CACHE, `${rest.some((r) => r.startsWith('--piece=')) ? 'piece-' : small ? 'rough-' : ''}${view.name}`);
    mkdirSync(out, { recursive: true });
    const piece = rest.find((r) => r.startsWith('--piece='))?.slice(8).split(',').map(Number);
    const job = { ...view, ...(piece ? { piece } : {}), out, glossy: 1, least: 0.03, lights: LIGHTS.filter((l) => !lights.length || lights.includes(l.name)).map((l) => ({ ...l, rays: Math.max(8, Math.round(l.rays * view.share)) })) };
    writeFileSync(join(out, 'job.json'), JSON.stringify(job));
    runBlender('bake_kingdom.py', 'view', SCENE, join(out, 'job.json'));
  }
}

/** What hangs in the air before the far picture, and the light that wakes in the old rooms: three numbers a point, half as fine as the pictures. */
async function packAir(small: boolean): Promise<void> {
  const by = small ? 2 : 1;
  const [wide, high] = [AIR.wide / by, AIR.high / by];
  const from = (folder: string, name: string): Float32Array => halves(join(CACHE, small ? `rough-${folder}` : folder, `${name}.f16`));
  const [gate, morning, jade] = [from('air', 'gate'), from('air', 'morning'), from('far', 'jade')];
  const across = jade.length / (high * wide) >= 4 ? 2 : 1;
  const b = Buffer.alloc(wide * high * 3);
  for (let k = 0; k < wide * high; k++) {
    const [x, y] = [k % wide, Math.floor(k / wide)];
    let sum = 0;
    for (let j = 0; j < across; j++) for (let i = 0; i < across; i++) sum += jade[(y * across + j) * wide * across + x * across + i]!;
    // A little chance in the last bit: the light in the mist is so even that its steps would show.
    const dither = (v: number, n: number): number => Math.min(255, Math.max(0, Math.floor(v * 255 + chance(x, y, n))));
    b.set([dither(rooted(gate[k]!, MOST.air), 71), dither(rooted(morning[k]!, MOST.air), 72), Math.round(255 * rooted(sum / across ** 2, MOST.own))], k * 3);
  }
  const file = join(LEVEL, 'textures', 'air.webp');
  await sharp(b, { raw: { width: wide, height: high, channels: 3 } }).webp({ lossless: true, effort: 4 }).toFile(file);
  said(`  air: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}

async function pack(small: boolean): Promise<void> {
  await packAir(small);
  for (const { name, wide, high } of views(small))
    await packed({
      from: join(CACHE, small ? `rough-${name}` : name),
      to: join(LEVEL, 'textures'),
      name,
      wide,
      high,
      reach: REACH,
      light: {
        open: { most: MOST.open, of: [[['sky', 1]], [['dawn', 1]], [['moon', 1]]] },
        sun: { most: MOST.sun, of: [[['morning', 1]], [['late', 1]], 'cover'] },
      },
      gaps: small ? 6 : 22,
      beyond: small ? 2 : 6,
      carry: 3,
      ...(name === 'mirror' ? { beside: { light: 'jade', most: MOST.own } } : {}),
    });
}

// ---------------------------------------------------------------- the water

/** The solid things of the scene whose names begin so, as one net (Blender's metres). */
function solids(names: readonly string[]): { readonly position: Float32Array; readonly index: Uint32Array } {
  const told = JSON.parse(readFileSync(join(SCENE, 'scene.json'), 'utf8')) as { nets: { name: string; place: string; index: string }[] };
  const nets = told.nets.filter((n) => names.some((w) => n.name.startsWith(w))).map((n) => {
    const b = readFileSync(join(SCENE, n.index));
    return { place: floats(join(SCENE, n.place)), index: new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
  });
  const position = new Float32Array(nets.reduce((a, n) => a + n.place.length, 0));
  const index = new Uint32Array(nets.reduce((a, n) => a + n.index.length, 0));
  let [p, i] = [0, 0];
  for (const n of nets) {
    position.set(n.place, p);
    index.set(n.index.map((v) => v + p / 3), i);
    p += n.place.length;
    i += n.index.length;
  }
  return { position, index };
}

/** The pool from above: how deep it is, how much of a cell is open water, and how far that is from anything solid (up to a metre). */
async function pool(): Promise<void> {
  // From high up what lies there, and from close over the water what leans over it.
  const [lying, leaning] = [new Rays(solids(['land', 'bank', 'rock', 'stela', 'altar'])), new Rays(solids(['frieze', 'fig', 'trunk']))];
  said('rays');
  const { across, along } = POOL;
  const [deep, open] = [new Float32Array(across * along), new Float32Array(across * along)];
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      let [sum, free, lowest] = [0, 0, 0];
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const [x, y, z] = ahead(POOL.x + ((i + a) / across) * POOL.wide, 0, POOL.z + ((j + b) / along) * POOL.long);
        const under = Math.min(DEEPEST, lying.nearest(x, y, z + 3, 1e-6, 1e-6, -1, 12) - 3, leaning.nearest(x, y, z + 0.3, 1e-6, 1e-6, -1, 9) - 0.3);
        lowest = Math.max(lowest, under);
        if (under > 0.03) [free, sum] = [free + 1, sum + under];
      }
      deep[j * across + i] = free ? sum / free : Math.max(0, lowest);
      open[j * across + i] = free / 4;
    }
  said('from above');
  // Scans of rocks and trunks are hollow: water that no way leads to from the middle of the pool is none.
  const met = new Uint8Array(across * along);
  const way = [Math.round(((16 - POOL.z) / POOL.long) * along) * across + Math.round(((4 - POOL.x) / POOL.wide) * across)];
  met[way[0]!] = 1;
  while (way.length) {
    const k = way.pop()!;
    const i = k % across;
    for (const [n, there] of [[k - 1, i > 0], [k + 1, i < across - 1], [k - across, k >= across], [k + across, k < across * (along - 1)]] as const)
      if (there && !met[n] && open[n]! >= 0.5) {
        met[n] = 1;
        way.push(n);
      }
  }
  met.forEach((m, k) => void (m || (open[k] = 0)));
  // How far open water is from what is solid: over the cells, there and back.
  const [cx, cz] = [POOL.wide / across, POOL.long / along];
  const far = Float32Array.from(open, (v) => (v < 0.5 ? 0 : 9));
  const least = (k: number, from: number, by: number): void => void (far[k] = Math.min(far[k]!, far[from]! + by));
  for (let turn = 0; turn < 2; turn++) {
    for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
      const k = j * across + i;
      if (i) least(k, k - 1, cx);
      if (j) least(k, k - across, cz);
      if (i && j) least(k, k - across - 1, Math.hypot(cx, cz));
      if (j && i < across - 1) least(k, k - across + 1, Math.hypot(cx, cz));
    }
    for (let j = along - 1; j >= 0; j--) for (let i = across - 1; i >= 0; i--) {
      const k = j * across + i;
      if (i < across - 1) least(k, k + 1, cx);
      if (j < along - 1) least(k, k + across, cz);
      if (i < across - 1 && j < along - 1) least(k, k + across + 1, Math.hypot(cx, cz));
      if (i && j < along - 1) least(k, k + across - 1, Math.hypot(cx, cz));
    }
  }
  const b = Buffer.alloc(across * along * 3);
  for (let k = 0; k < across * along; k++) b.set([byte(deep[k]! / DEEPEST), byte(open[k]!), byte(far[k]!)], k * 3);
  const file = join(LEVEL, 'textures', 'pool.webp');
  await sharp(b, { raw: { width: across, height: along, channels: 3 } }).webp({ lossless: true, effort: 5 }).toFile(file);
  said(`pool: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}

/** The scan of the carved wall is a skin: along its upper edge a lid keeps the water from running down behind it. */
function lidded({ position, index }: { readonly position: Float32Array; readonly index: Uint32Array }): { readonly position: Float32Array; readonly index: Uint32Array } {
  const n = position.length / 3;
  // From in the ground behind the edge up over it, and on to the front of the wall.
  const rows = [[WALL.lip + 1, WALL.high - 0.35], [WALL.lip + 0.3, WALL.high - 0.04], [WALL.lip - 0.17, WALL.high - 0.11]] as const;
  const lid = rows.flatMap(([z, y]) => [...ahead(WALL.from - 0.5, y, z), ...ahead(WALL.to, y, z)]);
  const out = { position: new Float32Array(position.length + lid.length), index: new Uint32Array(index.length + 12) };
  out.position.set(position);
  out.position.set(lid, position.length);
  out.index.set(index);
  out.index.set([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4].map((k) => n + k), index.length);
  return out;
}

/**
 * The stream comes out of the gate, over the edge and down the carved wall: single drops that fall, strike the real stones,
 * glide on them and fall again, until they reach the pool. The level sends its water along these ways.
 */
async function fall(): Promise<void> {
  const mesh = lidded(solids(['land', 'frieze', 'gate', 'corner', 'rock', 'fig']));
  const rays = new Rays(mesh);
  said('rays');
  const water = -EYE_HIGH;
  const corner = (t: number, e: number, c: number): number => mesh.position[mesh.index[t * 3 + e]! * 3 + c]!;
  /** Which way a triangle looks, towards where the drop comes from. */
  const facing = (t: number, vx: number, vy: number, vz: number): Place => {
    const [a, b] = [[0, 1, 2].map((c) => corner(t, 1, c) - corner(t, 0, c)), [0, 1, 2].map((c) => corner(t, 2, c) - corner(t, 0, c))] as [number[], number[]];
    const n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
    const long = Math.hypot(...n) || 1;
    const to = n[0]! * vx + n[1]! * vy + n[2]! * vz > 0 ? -1 : 1;
    return [(n[0]! / long) * to, (n[1]! / long) * to, (n[2]! / long) * to];
  };
  const [dx, dz] = [-Math.sin(SEEN * RAD), -Math.cos(SEEN * RAD)];
  /** Beside the fall some water finds a way of its own: metres to the side of the stream. */
  const TRICKLES = [-4.4, -3.1, 3.3, 5.3, 7.2] as const;
  const dt = 1 / 240;
  const each = Math.round(FALL.every / dt);
  const ways: { places: Place[]; life: number; alone: boolean }[] = [];
  const hit: Hit = { triangle: 0, u: 0, v: 0 };
  let tried = 0;
  for (; ways.length < FALL.ways && tried < 20_000; tried++) {
    const c = (n: number): number => chance(tried, 5, 1300 + n);
    const start = WALL.lip + 0.8;
    const beside = c(6) < 0.17 ? TRICKLES[Math.floor(c(7) * TRICKLES.length)]! + 0.22 * (c(8) - 0.5) : undefined;
    let [x, y, z] = ahead(streamAt(start) + (beside ?? 2 * (c(1) + c(2) - 1)), WALL.high + 0.25 + 0.2 * c(3), start);
    let [vx, vy, vz] = [dx * (1.1 + 0.5 * c(4)) + 0.3 * (c(5) - 0.5), dz * (1.1 + 0.5 * c(4)), 0];
    const places: Place[] = [];
    let [life, slow, begun] = [0, 0, false];
    for (let k = 0; k < 6 / dt; k++) {
      const speed = Math.hypot(vx, vy, vz);
      const [ux, uy, uz] = [vx / speed, vy / speed, vz / speed];
      const t = rays.nearest(x, y, z, ux, uy, uz, speed * dt + 0.012, hit);
      if (t < Infinity) {
        const n = facing(hit.triangle, vx, vy, vz);
        const go = Math.max(0, t - 0.012);
        [x, y, z] = [x + ux * go + n[0] * 0.002, y + uy * go + n[1] * 0.002, z + uz * go + n[2] * 0.002];
        const into = vx * n[0] + vy * n[1] + vz * n[2];
        // What strikes hard springs off a little and to all sides; what lies on the stone glides, and the stone holds it back.
        const hard = Math.min(1, Math.max(0, (-into - 0.9) / 2.5));
        const back = 1 + hard * (0.12 + 0.3 * chance(tried, k, 1310));
        [vx, vy, vz] = [vx - back * into * n[0], vy - back * into * n[1], vz - back * into * n[2]];
        // Joints and carving lead it: drops that glide close to each other come together.
        const lead = (rough(x * 3.1, z * 1.7, 2, 21) - rough(x * 3.1 + 40, z * 1.7, 2, 22)) * 26 * dt;
        vx += lead;
        // Where the stream comes over the edge it is deep, and nothing holds it.
        const held = Math.exp(-(hit.triangle >= mesh.index.length / 3 - 4 ? 0.3 : hard > 0 ? 22 : 2.6) * dt);
        const off = -into * hard * 0.34;
        [vx, vy, vz] = [vx * held + off * (chance(tried, k, 1311) - 0.5) * 2, vy * held - off * chance(tried, k, 1312), vz * held + off * (chance(tried, k, 1313) - 0.4)];
      } else [x, y, z] = [x + vx * dt, y + vy * dt, z + vz * dt];
      vz -= 9.81 * dt;
      // What has come to rest in a hollow is pushed on by what comes after it.
      slow = Math.hypot(vx, vy, vz) < 0.25 ? slow + dt : 0;
      if (slow > 0.05) [vx, vy, vz] = [vx + dx * 0.9 + 0.6 * (chance(tried, k, 1314) - 0.5), vy - 0.8, vz + 0.55];
      // It counts from a little behind the edge on: there nobody sees it, and so the edge itself says where the water begins.
      begun ||= y < WALL.lip + 0.6;
      if (begun && k % each === 0) places.push([x, y, z]);
      if (begun) life += dt;
      if (z < water || places.length >= FALL.places) break;
    }
    if (z > water || life < 0.55) continue;
    places.push([x, y, water]);
    ways.push({ places, life, alone: beside !== undefined });
  }
  said(`${ways.length} of ${tried} drops came down`);
  // From left to right as they come over the edge: what flows side by side stands side by side.
  ways.sort((a, b) => a.places[0]![0] - b.places[0]![0]);
  const stream = [ways.findIndex((v) => !v.alone), ways.findLastIndex((v) => !v.alone)];
  const [w, h] = [FALL.places, FALL.ways];
  const b = Buffer.alloc(w * h * 2 * 3);
  ways.forEach(({ places }, k) => {
    for (let i = 0; i < w; i++) {
      const at = places[Math.min(places.length - 1, i)]!;
      const site = [at[0], at[2] + EYE_HIGH, at[1]];
      for (let c = 0; c < 3; c++) {
        const v = Math.min(65535, Math.max(0, Math.round(((site[c]! - FALL.from[c]!) / FALL.size[c]!) * 65535)));
        b[(k * w + i) * 3 + c] = v >> 8;
        b[((k + h) * w + i) * 3 + c] = v & 255;
      }
    }
  });
  const file = join(LEVEL, 'textures', 'fall.webp');
  await sharp(b, { raw: { width: w, height: h * 2, channels: 3 } }).webp({ lossless: true, effort: 5 }).toFile(file);
  // Where they reach the pool: the middle, and how far apart.
  const ends = ways.map(({ places }) => places[places.length - 1]!);
  const middle = (c: number): number => ends.reduce((a, e) => a + e[c]!, 0) / ends.length;
  const apart = (c: number): number => Math.sqrt(ends.reduce((a, e) => a + (e[c]! - middle(c)) ** 2, 0) / ends.length);
  const to = (v: number): number => Math.round(v * 100) / 100;
  const told = { foot: { x: to(middle(0)), z: to(middle(1)), wide: to(apart(0)), deep: to(apart(1)) }, stream, lives: ways.map((v) => to(v.life)) };
  writeFileSync(join(LEVEL, 'fall.json'), `${JSON.stringify(told)}\n`);
  said(`fall: ${(statSync(file).size / 1e6).toFixed(2)} MB; foot ${JSON.stringify(told.foot)}, lives ${Math.min(...told.lives)} .. ${Math.max(...told.lives)}, on the average ${to(told.lives.reduce((a, v) => a + v, 0) / told.lives.length)} s`);
}

// ---------------------------------------------------------------- the stars

const CATALOGUE = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';

/** The stars over Tikal as a run begins (Bright Star Catalogue): four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. Also those that rise before the morning. */
async function stars(): Promise<void> {
  const known = join(ROOT, '.cache', 'city', 'stars', 'bsc5.dat.gz');
  const file = existsSync(known) ? known : join(CACHE, 'bsc5.dat.gz');
  if (!existsSync(file)) {
    const answer = await fetch(CATALOGUE);
    if (!answer.ok) throw new Error(`${CATALOGUE}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  // `julianDay` counts in the calendar of Julius Caesar, thirteen days behind ours.
  const day = julianDay(NIGHT.year, NIGHT.month, NIGHT.day, NIGHT.clock - NIGHT.zone) - 13;
  const sky = nightSky({ lat: EARTH.lat, lon: EARTH.lon, day });
  const all = readStars(gunzipSync(readFileSync(file)).toString('latin1'))
    .filter((s) => s.mag <= 5.2)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    .sort((a, b) => a.s.mag - b.s.mag);
  // The viewer sees the east from the horizon to a third of the way up: whatever goes through there between evening and dawn.
  const seen = all.filter(({ s }) =>
    Array.from({ length: 10 }, (_, k) => nightSky({ lat: EARTH.lat, lon: EARTH.lon, day: day + k / 24 }).stands(s.ra, s.dec)).some(([bearing, up]) => up > 0 && up < 42 && Math.abs(sideOf(bearing)) < 62),
  );
  const to = (v: number, k: number): number => Math.round(v * k) / k;
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: seen.flatMap(({ s, at }) => [to(sideOf(at[0]), 100), to(at[1], 100), s.mag, to(s.bv, 100)]) })}\n`);
  const ahead = seen.filter(({ at }) => Math.abs(sideOf(at[0])) < 45 && at[1] > 4 && at[1] < 24);
  said(`${seen.length} stars; ahead: ${ahead.slice(0, 14).map(({ s, at }) => `${s.name} ${s.mag} ${sideOf(at[0]).toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

const [step, ...rest] = process.argv.slice(2);
const small = rest.includes('--rough');
const only = rest.filter((r) => !r.startsWith('--'));
if (step === 'scene') scene();
else if (step === 'paint') paint(small, only);
else if (step === 'air') air(small);
else if (step === 'pack') await pack(small);
else if (step === 'pool') await pool();
else if (step === 'fall') await fall();
else if (step === 'stars') await stars();
else console.log('scene, paint, air, pack, pool, fall or stars');
