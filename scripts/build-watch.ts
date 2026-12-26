/**
 * "Ten Thousand Li": the Great Wall at Wulonggou as it is seen from the level's eye, drawn once as pictures of
 * numbers that the level lights live.
 *
 *     node scripts/build-watch.ts scene [--rough]     the land, the Wall, and what grows, for Blender
 *     node scripts/build-watch.ts paint [--rough]     Blender works out the light on it, one light at a time
 *     node scripts/build-watch.ts mend 1290,420,1400,490 …   only these pieces of the picture ahead once more (left, top,
 *                                                     right, bottom in its points), after something small has changed
 *     node scripts/build-watch.ts pack [--rough]      its results as the level's pictures, and where its fires are
 *     node scripts/build-watch.ts stars               the stars over the Wall before that October morning
 *     node scripts/build-watch.ts leaves              the oak leaves that drift by
 *
 * What is real: two drone scans of the Wall there (CC BY), the heights of the whole country (Copernicus), the
 * line of the Wall and its towers (OpenStreetMap), and scanned or modelled plants and rocks. What is not:
 * which bush grows where, and the gullies between two points of the map of heights, 30 metres apart.
 * Run the first three again whenever the level's `place.ts` moves the viewer.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { BEARING, EARTH, FRONT, MOON, MOST, REACH, RING, seen, sideOf, SUNS, TOWER, VIEWER } from '../content/stages/ten-thousand-li/place.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { ROOT } from './scan.ts';
import { CACHE, type Floor, Mountains, Nearness, openMap, SCAN, Skyline, tiles, wallFrom, woodAt } from './watch-land.ts';
import { cutOut, type Piece, readPieces, TOWER_SHIFT, Track } from './watch-scan.ts';
import { adrift, bareGround, bled, chance, eased, evenly, plainStone, rough, solid, sown, type Spot } from './watch-shape.ts';

const SCENE = join(CACHE, 'scene');
const LEVEL = join(ROOT, 'content/stages/ten-thousand-li');
/** So many lists of numbers that grow. */
type Lists<N extends number, L extends number[][] = []> = L['length'] extends N ? L : Lists<N, [number[], ...L]>;

const RAD = Math.PI / 180;
const START = Date.now();
const said = (what: string): void => console.log(`${what} (${((Date.now() - START) / 1000).toFixed(1)} s)`);

/** The middle lines of the walls in the scan. */
const SPUR: readonly Spot[] = [[-34, 20.5], [-26, 12.5], [-18, 3.5], [-10, 0.8], [0, 0.3], [15, 0], [28, 6], [40, 12], [50, 13], [60, 13.4], [75, 13.2], [84, 13]];
const NORTH: readonly Spot[] = [[84, 10], [86.5, 14], [94, 27], [104.5, 43]];
const SOUTH: readonly Spot[] = [[84, 12], [87, -20], [90, -55]];
/** The far tower of the scan. */
const OTHER = { east: 91.4, north: -64 } as const;
/** Metres from the middle of a tower to its sides, and how it is turned, measured on its parapet. */
const HALF = 5.3;
const TURNED = 56.5 * RAD;

/**
 * The openings of the tower: on which side (the way its own axes go), metres across it and over the foot. On three
 * sides four windows, on the fourth, where the Wall comes in, two and the door.
 */
const OPENINGS: readonly (readonly [u: -1 | 0 | 1, v: -1 | 0 | 1, across: number, up: number])[] = [
  ...[-3.15, -1, 1.2, 3.35].map((a, k) => [1, 0, a, 8.15 + 0.1 * k] as const),
  ...[-3.4, -1.15, 1.05, 3.25].map((a, k) => [-1, 0, a, 8.5 - 0.1 * k] as const),
  ...[-3.35, -1.1, 1.1, 3.3].map((a) => [0, 1, a, 8.5] as const),
  [0, -1, -3.2, 8.05],
  [0, -1, 0.05, 7.5],
  [0, -1, 3.35, 8.15],
];
/** Metres from the middle of a tower to a light in one of its openings, a hand's breadth before their backs. */
const LIGHT_IN = 4.72;

/** Metres from the middle of a tower, along its own sides: the larger of the two. */
function fromTower(x: number, y: number, tower: { readonly east: number; readonly north: number }): number {
  const [dx, dy] = [x - tower.east, y - tower.north];
  const [c, s] = [Math.cos(TURNED), Math.sin(TURNED)];
  return Math.max(Math.abs(dx * c + dy * s), Math.abs(-dx * s + dy * c));
}

const nearest = (tracks: readonly Track[], x: number, y: number): readonly [left: number, along: number, track: number] => {
  let best: readonly [number, number, number] = [Infinity, 0, 0];
  tracks.forEach((t, k) => {
    const [along, left] = t.of(x, y, 0);
    const [ax, ay] = t.at(along, 0, 0);
    if (Math.hypot(x - ax, y - ay) < Math.abs(best[0])) best = [Math.sign(left) * Math.hypot(x - ax, y - ay), along, k];
  });
  return best;
};

// ---------------------------------------------------------------- the scan's ground

/** The heights of the larger scan from above: a point every quarter of a metre, the first row in the north. */
const TOP = { west: -82, north: 68, step: 0.25, wide: 744, high: 584 } as const;

function seenFromAbove(pieces: readonly Piece[]): Float32Array {
  const file = join(CACHE, 'scan-top.f32');
  if (existsSync(file)) {
    const b = readFileSync(file);
    return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  const h = new Float32Array(TOP.wide * TOP.high).fill(-Infinity);
  for (const { place, index } of pieces)
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const i = index[t + k]! * 3;
        return [(place[i]! - TOP.west) / TOP.step - 0.5, (TOP.north - place[i + 1]!) / TOP.step - 0.5, place[i + 2]!] as const;
      }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(TOP.high - 1, Math.max(a[1], b[1], c[1])); y++)
        for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(TOP.wide - 1, Math.max(a[0], b[0], c[0])); x++) {
          const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
          const v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const at = y * TOP.wide + x;
          h[at] = Math.max(h[at]!, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v);
        }
    }
  writeFileSync(file, Buffer.from(h.buffer));
  return h;
}

/** The ground of the scan without plants, walls and towers: a point to every metre. */
function floorOf(top: Float32Array, walls: readonly Track[]): Floor {
  const step = 1;
  const [wide, high] = [Math.floor((SCAN.east - SCAN.west) / step) + 1, Math.floor((SCAN.north - SCAN.south) / step) + 1];
  const h = new Float32Array(wide * high).fill(NaN);
  for (let j = 0; j < high; j++)
    for (let i = 0; i < wide; i++) {
      const [x, y] = [SCAN.west + i * step, SCAN.south + j * step];
      if (Math.abs(nearest(walls, x, y)[0]) < 4.6 || fromTower(x, y, TOWER) < HALF + 1.6 || fromTower(x, y, OTHER) < HALF + 4) continue;
      const all: number[] = [];
      const [ti, tj] = [(x - TOP.west) / TOP.step - 0.5, (TOP.north - y) / TOP.step - 0.5];
      for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) all.push(top[(Math.round(tj) + q) * TOP.wide + Math.round(ti) + p] ?? NaN);
      const known = all.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
      if (known.length > 12) h[j * wide + i] = known[Math.floor(known.length * 0.2)]!;
    }
  return { step, wide, high, h: bareGround(h, wide, high, 2.2) };
}

// ---------------------------------------------------------------- files for Blender

/** From the map to Blender's metres: x right, y ahead, z up, the eye at nothing. */
const ahead = (x: number, y: number, z: number): readonly [number, number, number] => {
  const p = seen(x, y, z);
  return [p[0], -p[2], p[1]];
};

const told: Record<string, unknown> = {};
function write(name: string, numbers: Float32Array | Uint32Array): string {
  mkdirSync(SCENE, { recursive: true });
  const file = `${name}.${numbers instanceof Uint32Array ? 'u32' : 'f32'}`;
  writeFileSync(join(SCENE, file), Buffer.from(numbers.buffer, numbers.byteOffset, numbers.byteLength));
  return file;
}

interface Net {
  readonly place: Float32Array;
  readonly index: Uint32Array;
  readonly uv?: Float32Array;
  readonly picture?: string;
  /** Numbers of a point's own, by name. */
  readonly own?: Readonly<Record<string, Float32Array>>;
}
const nets: Record<string, unknown>[] = [];
/** One surface for Blender, in its metres already. */
function net(name: string, material: string, n: Net): void {
  nets.push({
    name,
    material,
    place: write(`${name}-place`, n.place),
    index: write(`${name}-index`, n.index),
    ...(n.uv ? { uv: write(`${name}-uv`, n.uv) } : {}),
    ...(n.picture ? { picture: n.picture } : {}),
    own: Object.fromEntries(Object.entries(n.own ?? {}).map(([k, v]) => [k, write(`${name}-${k}`, v)])),
  });
  console.log(`  ${name}: ${(n.place.length / 3).toLocaleString('en')} points, ${(n.index.length / 3).toLocaleString('en')} triangles`);
}

const turnedToView = (place: Float32Array): Float32Array => {
  const out = new Float32Array(place.length);
  for (let k = 0; k < place.length; k += 3) out.set(ahead(place[k]!, place[k + 1]!, place[k + 2]!), k);
  return out;
};

// ---------------------------------------------------------------- the land

/** The land as a fan round the viewer: columns by bearing, rows further and further apart. */
function fan(land: Mountains, name: string, from: number, to: number, columns: number, near: number, far: number, grow: number, wall: Nearness): void {
  const rows = Math.ceil(Math.log(far / near) / Math.log(grow)) + 1;
  const place = new Float32Array((columns + 1) * rows * 3);
  const wood = new Float32Array((columns + 1) * rows);
  const track = new Float32Array((columns + 1) * rows);
  for (let i = 0; i <= columns; i++) {
    const a = (BEARING + from + ((to - from) * i) / columns) * RAD;
    for (let k = 0; k < rows; k++) {
      const r = near * grow ** k;
      const [x, y] = [VIEWER.east + Math.sin(a) * r, VIEWER.north + Math.cos(a) * r];
      const at = i * rows + k;
      place.set(ahead(x, y, land.ground(x, y, Math.max(0.4, r * 0.0025))), at * 3);
      wood[at] = r < 12_000 ? woodAt(land, x, y) : 0.4;
      track[at] = r < 4500 ? Math.max(0, 1 - wall.to(x, y) / 14) : 0;
    }
  }
  const index = new Uint32Array(columns * (rows - 1) * 6);
  let o = 0;
  for (let i = 0; i < columns; i++)
    for (let k = 0; k < rows - 1; k++) {
      const [a, b, c, d] = [i * rows + k, (i + 1) * rows + k, (i + 1) * rows + k + 1, i * rows + k + 1];
      index.set([a, b, c, a, c, d], o);
      o += 6;
    }
  net(name, 'ground', { place, index, own: { wood, track } });
}

// ---------------------------------------------------------------- the Wall

/** A wall's middle line with the height of its walkway: the middle of what the scan has between its parapets. */
function walkway(top: Float32Array, line: readonly Spot[]): Track {
  const points = evenly(eased(evenly(line, 2), 3), 1);
  const flat = new Track(points, points.map(() => 0));
  const raw = flat.along.map((s) => {
    const all: number[] = [];
    for (let left = -1.4; left <= 1.4; left += 0.35) {
      const [x, y] = flat.at(s, left, 0);
      const v = top[Math.round((TOP.north - y) / TOP.step - 0.5) * TOP.wide + Math.round((x - TOP.west) / TOP.step - 0.5)];
      if (v !== undefined && Number.isFinite(v)) all.push(v);
    }
    all.sort((a, b) => a - b);
    return all[Math.floor(all.length / 2)] ?? NaN;
  });
  // A bush in the middle of the way is no step in it.
  const high = raw.map((_, k) => {
    const near = raw.slice(Math.max(0, k - 4), k + 5).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    return near[Math.floor(near.length * 0.4)]!;
  });
  return new Track(points, high.map((_, k) => (high[Math.max(0, k - 2)]! + high[Math.max(0, k - 1)]! + high[k]! + high[Math.min(high.length - 1, k + 1)]! + high[Math.min(high.length - 1, k + 2)]!) / 5));
}

interface Skin extends Net {
  readonly own: { readonly along: Float32Array; readonly left: Float32Array; readonly over: Float32Array };
}

/** Which points of a piece are stone by their colour in the picture: what is green or dark is a bush. */
async function stoneOf(piece: Piece): Promise<Uint8Array> {
  const { data, info } = await sharp(piece.picture, { limitInputPixels: false }).resize(2048, null, { withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = piece.place.length / 3;
  let v = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const [u, w] = [piece.uv[k * 2]!, piece.uv[k * 2 + 1]!];
    const at = (Math.min(info.height - 1, Math.floor((w - Math.floor(w)) * info.height)) * info.width + Math.min(info.width - 1, Math.floor((u - Math.floor(u)) * info.width))) * 3;
    const [r, g, b] = [data[at]!, data[at + 1]!, data[at + 2]!];
    v[k] = g > r * 1.04 && g > b * 1.08 ? 0 : Math.min(1, Math.max(0, (r + g + b - 150) / 150));
  }
  // The word of the neighbours counts too.
  for (let round = 0; round < 5; round++) {
    const [sum, many] = [Float32Array.from(v), new Float32Array(n).fill(1)];
    for (let t = 0; t < piece.index.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [piece.index[t + k]!, piece.index[t + ((k + 1) % 3)]!];
        sum[a]! += v[b]!;
        sum[b]! += v[a]!;
        many[a]! += 1;
        many[b]! += 1;
      }
    v = sum.map((x, k) => x / many[k]!);
  }
  return Uint8Array.from(v, (x) => (x > 0.42 ? 1 : 0));
}

/** The stones of a scanned wall along a piece of its line, without the bushes before it. */
async function skinOf(pieces: readonly Piece[], track: Track, from: number, to: number): Promise<Skin> {
  const [place, left, over, index]: Lists<4> = [[], [], [], []];
  // A quick look first: most of a scan is nowhere near.
  const about = new Nearness([track.points], 8);
  for (const piece of pieces) {
    const inside = cutOut(piece, (x, y, z) => {
      if (about.to(x, y) > 6 || fromTower(x, y, TOWER) < HALF + 0.7) return false;
      const [s, l, o] = track.of(x, y, z);
      return s >= from - 0.5 && s <= to + 0.5 && l > -4.6 && l < 4.2 && o > -5.5 && o < 2.4;
    });
    if (inside.index.length === 0) continue;
    const stone = await stoneOf(inside);
    const base = place.length / 3;
    for (let k = 0; k < inside.place.length; k += 3) {
      const [x, y, z] = [inside.place[k]!, inside.place[k + 1]!, inside.place[k + 2]!];
      const [, l, o] = track.of(x, y, z);
      place.push(x, y, z);
      left.push(l);
      over.push(o);
    }
    for (let t = 0; t < inside.index.length; t += 3) {
      const [a, b, c] = [inside.index[t]!, inside.index[t + 1]!, inside.index[t + 2]!];
      if (stone[a]! + stone[b]! + stone[c]! < 2) continue;
      // The walkway is earth and grass: it is laid anew.
      const mean = (left[base + a]! + left[base + b]! + left[base + c]!) / 3;
      const up = (over[base + a]! + over[base + b]! + over[base + c]!) / 3;
      if (Math.abs(mean + 0.2) < 1.9 && up < 0.35) continue;
      index.push(base + a, base + b, base + c);
    }
  }
  const whole = welded({ place: Float32Array.from(place), index: Uint32Array.from(index) });
  const many = whole.place.length / 3;
  const own = { along: new Float32Array(many), left: new Float32Array(many), over: new Float32Array(many) };
  for (let k = 0; k < many; k++) [own.along[k], own.left[k], own.over[k]] = track.of(whole.place[k * 3]!, whole.place[k * 3 + 1]!, whole.place[k * 3 + 2]!);
  return { ...whole, own };
}

/** How far a wall reaches to its right and left at every metre along it, by the faces of its skin. */
function sidesOf(skin: Skin, long: number): (s: number) => readonly [right: number, left: number] {
  const PLAIN_SIDES = [-2.9, 2.5] as const;
  const { along, left, over } = skin.own;
  const found: number[][][] = Array.from({ length: Math.ceil(long) + 1 }, () => [[], []]);
  for (let k = 0; k < along.length; k++) {
    if (over[k]! > -0.4 || over[k]! < -2.2) continue;
    // The face leans back: measured at the height of the walkway.
    const l = left[k]! + Math.sign(left[k]!) * 0.09 * over[k]!;
    if (Math.abs(l) > 1.8) found[Math.min(found.length - 1, Math.max(0, Math.round(along[k]!)))]![l < 0 ? 0 : 1]!.push(l);
  }
  const raw = [0, 1].map((side) =>
    found.map((_, k) => {
      const all = found.slice(Math.max(0, k - 2), k + 3).flatMap((f) => f[side]!);
      // The inner stones of the face, so that the body stays behind all of them.
      all.sort((a, b) => Math.abs(a) - Math.abs(b));
      return all.length > 6 ? all[Math.floor(all.length * 0.25)]! : PLAIN_SIDES[side]!;
    }),
  );
  const soft = raw.map((v) => v.map((_, k) => v.slice(Math.max(0, k - 2), k + 3).reduce((a, b) => a + b, 0) / v.slice(Math.max(0, k - 2), k + 3).length));
  return (s) => {
    const k = Math.min(found.length - 1, Math.max(0, Math.round(s)));
    return [soft[0]![k]!, soft[1]![k]!];
  };
}

/** What stands behind the skin and shows where it has holes: a plain body of the same stone, and the earth of the walkway on it. */
function coreOf(track: Track, from: number, to: number, step: number, deep: number, sides: (s: number) => readonly [number, number] = () => [-2.9, 2.5]): { readonly body: Skin; readonly way: Net } {
  const INSIDE = 0.22;
  // Left, over: from the foot of one side up, across, and down the other.
  const outline = (s: number): readonly (readonly [number, number])[] => {
    const n = (k: number): number => rough(s / 5, k * 3.1, 2, 51) * 0.1;
    const [right, left] = sides(s);
    return [
      [left - INSIDE + 0.09 * deep, -deep],
      [left - INSIDE + 0.27 + n(1), -3],
      [left - INSIDE + n(2), 0.05 + n(3)],
      [right + INSIDE + n(4), 0.05 + n(5)],
      [right + INSIDE - 0.27 + n(6), -3],
      [right + INSIDE - 0.09 * deep, -deep],
    ];
  };
  const rows = Math.max(1, Math.round((to - from) / step));
  const [place, along, left, over, index]: Lists<5> = [[], [], [], [], []];
  const [wayPlace, wayIndex]: Lists<2> = [[], []];
  for (let k = 0; k <= rows; k++) {
    const s = from + ((to - from) * k) / rows;
    for (const [l, o] of outline(s)) {
      place.push(...track.at(s, l, o));
      along.push(s);
      left.push(l);
      over.push(o);
    }
    const [right, wide] = [sides(s)[0] + INSIDE, sides(s)[1] - sides(s)[0] - 2 * INSIDE];
    for (let q = 0; q <= 10; q++) {
      const l = right + (wide * q) / 10;
      wayPlace.push(...track.at(s, l, 0.02 + rough(s / 1.7, l / 1.7, 3, 57) * 0.16));
    }
    if (k === rows) break;
    for (let q = 0; q < 5; q++) {
      const [a, b] = [k * 6 + q, (k + 1) * 6 + q];
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
    for (let q = 0; q < 10; q++) {
      const [a, b] = [k * 11 + q, (k + 1) * 11 + q];
      wayIndex.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return {
    body: { place: Float32Array.from(place), index: Uint32Array.from(index), own: { along: Float32Array.from(along), left: Float32Array.from(left), over: Float32Array.from(over) } },
    way: { place: Float32Array.from(wayPlace), index: Uint32Array.from(wayIndex) },
  };
}

/** A piece of a wall in the wall's own metres (along, left, over), to be laid along another line. */
interface Loose {
  readonly place: Float32Array;
  readonly index: Uint32Array;
}

/** Points at one place become one point, and points of no triangle go: a scan is cut along the seams of its pictures. */
function welded(n: Loose): Loose {
  const at = new Map<string, number>();
  const place: number[] = [];
  const all = Uint32Array.from(n.index, (i) => {
    const p = [n.place[i * 3]!, n.place[i * 3 + 1]!, n.place[i * 3 + 2]!];
    const key = p.map((v) => Math.round(v * 500)).join('/');
    let k = at.get(key);
    if (k === undefined) {
      at.set(key, (k = at.size));
      place.push(...p);
    }
    return k;
  });
  const index: number[] = [];
  for (let t = 0; t < all.length; t += 3) if (all[t] !== all[t + 1] && all[t + 1] !== all[t + 2] && all[t] !== all[t + 2]) index.push(all[t]!, all[t + 1]!, all[t + 2]!);
  return { place: Float32Array.from(place), index: Uint32Array.from(index) };
}

async function thinner(n: Loose, triangles: number, most: number): Promise<Loose> {
  await MeshoptSimplifier.ready;
  const [index] = MeshoptSimplifier.simplify(n.index, n.place, 3, Math.min(n.index.length, triangles * 3), most, []);
  const fresh = new Map<number, number>();
  for (const i of index) if (!fresh.has(i)) fresh.set(i, fresh.size);
  const place = new Float32Array(fresh.size * 3);
  for (const [i, k] of fresh) place.set(n.place.subarray(i * 3, i * 3 + 3), k * 3);
  return { place, index: Uint32Array.from(index, (i) => fresh.get(i)!) };
}

/** A scanned piece of the Wall, `long` metres of it, laid end to end along a line; every other one the other way round. */
function laid(line: Track, pieces: readonly Loose[], long: number, which: (at: number) => number): Skin {
  const [place, along, left, over, index]: Lists<5> = [[], [], [], [], []];
  for (let k = 0; k * long < line.long; k++) {
    const from = k * long;
    const piece = pieces[which(from + long / 2)]!;
    const back = chance(k, 5, 61) < 0.5;
    const tall = 0.8 + 0.5 * chance(k, 9, 61);
    const base = place.length / 3;
    for (let i = 0; i < piece.place.length; i += 3) {
      const s = from + (back ? long - piece.place[i]! : piece.place[i]!);
      const l = back ? -piece.place[i + 1]! - 0.35 : piece.place[i + 1]!;
      // Only what stands above the walkway is higher or lower from piece to piece.
      const o = piece.place[i + 2]! * (piece.place[i + 2]! > 0 ? tall : 1);
      place.push(...line.at(Math.min(line.long, Math.max(0, s)), l, o));
      along.push(s);
      left.push(l);
      over.push(o);
    }
    for (const i of piece.index) index.push(base + i);
  }
  return { place: Float32Array.from(place), index: Uint32Array.from(index), own: { along: Float32Array.from(along), left: Float32Array.from(left), over: Float32Array.from(over) } };
}

// ---------------------------------------------------------------- the scene

/** What grows, by the models of each kind. Bushes are small trees of the same kinds. */
const KINDS = {
  oak: ['red-oak-82', 'red-oak-83', 'red-oak-94', 'red-oak-99', 'red-oak-38', 'red-oak-97'],
  bush: ['red-oak-36', 'red-oak-96', 'red-oak-111', 'hoary-willow-47', 'hoary-willow-63', 'hoary-willow-84'],
  fringe: ['fringe-flower-6'],
  pine: ['young-pine', 'mountain-pine'],
  grass: ['dry-1', 'dry-2', 'dry-3', 'aged-1', 'aged-2', 'aged-3'],
  tall: ['tall-1', 'tall-2', 'tall-3'],
  stone: ['boulder_01', 'rock_07', 'namaqualand_boulder_02', 'namaqualand_boulder_05'],
  basket: ['medieval-brazier'],
} as const;

/** Shrubs before the torn edges of the scans: metres to the east and north, how tall, and what. */
const TORN: readonly (readonly [x: number, y: number, tall: number, kind: 'bush' | 'fringe', lot: number])[] = [
  [-27.4, 8.2, 4.3, 'bush', 0.42],
  [-14.2, -2.3, 3, 'bush', 0.02],
  [-12.3, -2.9, 2.4, 'fringe', 0.31],
  [-3, -3, 2.4, 'bush', 0.46],
  [14.6, -4, 2.6, 'bush', 0.05],
  [35.4, 5.2, 2.4, 'bush', 0.44],
  [40.2, 4.1, 2.2, 'fringe', 0.77],
];

class Growth {
  readonly #lists = new Map<string, number[]>();

  /** `tall`: metres. */
  add(kind: keyof typeof KINDS, x: number, y: number, z: number, tall: number, lot: number): void {
    const models = KINDS[kind];
    const name = models[Math.min(models.length - 1, Math.floor(((lot * 7.31) % 1) * models.length))]!;
    const list = this.#lists.get(name) ?? [];
    this.#lists.set(name, list);
    const lean = kind === 'stone' ? 0.6 : kind === 'basket' ? 0.04 : 0.09;
    list.push(...ahead(x, y, z), ((lot * 13.7) % 1) * Math.PI * 2, tall, (((lot * 3.77) % 1) - 0.5) * lean, (((lot * 5.13) % 1) - 0.5) * lean, (lot * 29.3) % 1);
  }

  write(): Record<string, { file: string; many: number }> {
    return Object.fromEntries([...this.#lists].map(([name, v]) => [name, { file: write(`grow-${name}`, Float32Array.from(v)), many: v.length / 8 }]));
  }
}

const loose = (skin: Skin, from: number, to: number): Loose => {
  const { along, left, over } = skin.own;
  const place = new Float32Array(along.length * 3);
  for (let k = 0; k < along.length; k++) place.set([along[k]! - from, left[k]!, over[k]!], k * 3);
  const index: number[] = [];
  for (let t = 0; t < skin.index.length; t += 3) {
    const c = [0, 1, 2].map((k) => skin.index[t + k]!);
    if (c.every((i) => along[i]! >= from && along[i]! <= to)) index.push(...c);
  }
  return welded({ place, index: Uint32Array.from(index) });
};

async function scene(rough_: boolean): Promise<void> {
  const stretch = readPieces('wall-stretch');
  const near = readPieces('wall-tower', TOWER_SHIFT);
  const top = seenFromAbove(stretch);
  const [spur, north, south] = [SPUR, NORTH, SOUTH].map((l) => walkway(top, l)) as [Track, Track, Track];
  const floor = floorOf(top, [spur, north, south]);
  const land = new Mountains(await tiles(), floor);
  said('the ground');

  // The Wall on from the scan, by the open map: its pieces towards the north, up to the summit.
  const { pieces, towers } = await openMap();
  const on = wallFrom(land, [103, 44], pieces, (a, b) => b[1] + b[0] * 0.6 > a[1] + a[0] * 0.6 - 60);
  const chainPoints = [...evenly(NORTH, 4), ...on.points.slice(2)];
  const flat = new Track(chainPoints, chainPoints.map(() => 0));
  const OVER_GROUND = 3.4;
  const chain = new Track(
    chainPoints,
    chainPoints.map((p, k) => {
      const free = land.ground(p[0], p[1]) + OVER_GROUND;
      const scanned = north.high[Math.min(north.high.length - 1, Math.round(flat.along[k]!))]!;
      const share = Math.min(1, Math.max(0, (flat.along[k]! - 30) / 50));
      return scanned + (free - scanned) * share * share * (3 - 2 * share);
    }).map((_, k, all) => all.slice(Math.max(0, k - 3), k + 4).reduce((a, b) => a + b, 0) / all.slice(Math.max(0, k - 3), k + 4).length),
  );
  said(`the Wall: ${chain.long.toFixed(0)} m to (${chainPoints.at(-1)!.map((v) => v.toFixed(0)).join(', ')})`);

  // ---- the walls near by: the stones of the scans, and what stands behind them
  const JOIN = 21.5;
  const skins = [await skinOf(near, spur, 0, JOIN), await skinOf(stretch, spur, JOIN, spur.long)] as const;
  said('the stones of the scans');
  const sides = skins.map((s) => sidesOf(s, spur.long));
  const own = coreOf(spur, 0, spur.long, 0.5, 8, (s) => sides[s < JOIN ? 0 : 1]!(s));
  const put = (name: string, material: string, n: Net): void => net(name, material, { ...n, place: turnedToView(n.place) });
  put('skin-tower', 'stone', skins[0]);
  put('skin-spur', 'stone', skins[1]);
  put('core-spur', 'stone', own.body);
  put('way-spur', 'way', own.way);

  // ---- the Wall far away: one scanned piece of 60 metres, laid along the line of the open map
  const PIECE = { from: 63, long: 60 } as const;
  const whole = loose(skins[1], PIECE.from, PIECE.from + PIECE.long);
  const kept = [whole, await thinner(whole, 2600, 0.02), await thinner(whole, 700, 0.06)];
  console.log(`  60 m of wall in ${kept.map((k) => k.index.length / 3).join(', ')} triangles`);
  const farOf = (line: Track) => (at: number): number => {
    const [x, y] = line.at(at, 0, 0);
    const r = Math.hypot(x - VIEWER.east, y - VIEWER.north);
    return r < 420 ? 0 : r < 1500 ? 1 : 2;
  };
  put('skin-chain', 'stone', laid(chain, kept, PIECE.long, farOf(chain)));
  const body = coreOf(chain, 0, chain.long, 4, 10);
  put('core-chain', 'stone', body.body);
  put('way-chain', 'way', body.way);
  const behind = coreOf(south, 0, south.long, 2, 9);
  put('skin-south', 'stone', laid(south, [kept[1]!], PIECE.long, () => 0));
  put('core-south', 'stone', behind.body);
  put('way-south', 'way', behind.way);

  // ---- the towers
  const block = near.map((p) => cutOut(p, (x, y, z) => fromTower(x, y, TOWER) < HALF + 0.5 && z > TOWER.foot - 1.4)).filter((p) => p.index.length > 0);
  block.forEach((p, k) => put(`tower-${k}`, 'tower', { place: p.place, index: p.index, uv: p.uv, picture: p.picture }));
  const local = block.map((p) => {
    const place = new Float32Array(p.place.length);
    const [c, s] = [Math.cos(TURNED), Math.sin(TURNED)];
    for (let k = 0; k < place.length; k += 3) {
      const [dx, dy] = [p.place[k]! - TOWER.east, p.place[k + 1]! - TOWER.north];
      place.set([dx * c + dy * s, -dx * s + dy * c, p.place[k + 2]! - TOWER.foot], k);
    }
    return { ...p, place };
  });
  await MeshoptSimplifier.ready;
  const corners = local.reduce((sum, p) => sum + p.index.length, 0);
  const smaller = [40_000, 5000].map((triangles) =>
    local.map((p) => {
      const [index] = MeshoptSimplifier.simplifyWithAttributes(p.index, p.place, 3, p.uv, 2, [1, 1], null, Math.min(p.index.length, Math.round((triangles * 3 * p.index.length) / corners / 3) * 3), 0.05, []);
      return { ...p, index };
    }),
  );
  const standing = towers
    .filter((t) => Math.hypot(t[0] - TOWER.east, t[1] - TOWER.north) > 25 && Math.hypot(t[0] - OTHER.east, t[1] - OTHER.north) > 25)
    .map((t) => {
      const [along, left] = chain.of(t[0], t[1], 0);
      const [x, y] = chain.at(along, 0, 0);
      const [x2, y2] = chain.at(Math.min(chain.long, along + 3), 0, 0);
      return { t, along, off: Math.hypot(t[0] - x, t[1] - y), left, turn: Math.atan2(y2 - y, x2 - x) };
    })
    .filter((t) => t.off < 45);
  // The open map has only those that still stand. On the long gaps between them stands one on every knoll.
  const known = [0, ...standing.map((t) => t.along).sort((a, b) => a - b), chain.long + 200];
  const added = known.slice(1).flatMap((to, k) => {
    const [from, gap] = [known[k]!, to - known[k]!];
    const many = Math.round(gap / 290) - 1;
    return Array.from({ length: Math.max(0, many) }, (_, q) => {
      const middle = from + ((q + 1) * gap) / (many + 1);
      let [best, at] = [-Infinity, middle];
      for (let s = middle - gap / (many + 1) / 3; s < middle + gap / (many + 1) / 3; s += 4) {
        if (s > chain.long) break;
        const knoll = chain.at(s, 0, 0)[2] - (chain.at(Math.max(0, s - 90), 0, 0)[2] + chain.at(Math.min(chain.long, s + 90), 0, 0)[2]) / 2;
        if (knoll > best) [best, at] = [knoll, s];
      }
      const [x, y] = chain.at(Math.min(chain.long, at), 0, 0);
      const [x2, y2] = chain.at(Math.min(chain.long, at + 3), 0, 0);
      return { t: [x, y] as Spot, along: at, off: 0, left: 0, turn: Math.atan2(y2 - y, x2 - x) };
    });
  });
  console.log(`  ${standing.length} of the open map's ${towers.length} towers stand on this piece of the Wall, ${added.length} more on its knolls`);
  standing.push(...added);
  standing.sort((a, b) => a.along - b.along);
  const farTowers: { x: number; y: number; z: number; along: number }[] = [];
  const windows: { x: number; y: number; z: number; along: number }[] = [];
  /** The lights in a tower's openings; `turn` is the way of its first side. */
  const lit = (x: number, y: number, z: number, turn: number, size: number, along: number): void => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (const [u, v, across, up] of OPENINGS) {
      const [a, b] = u ? [u * LIGHT_IN, u * across] : [-v * across, v * LIGHT_IN];
      windows.push({ x: x + (a * c - b * s) * size, y: y + (a * s + b * c) * size, z: z + up * size, along });
    }
  };
  lit(TOWER.east, TOWER.north, TOWER.foot, TURNED, 1, 0);
  const copies: { place: number[]; index: number[]; uv: number[]; picture: string }[] = [];
  const foot: Record<'place' | 'along' | 'left' | 'over' | 'index', number[]> = { place: [], along: [], left: [], over: [], index: [] };
  /** Four faces of masonry round the middle of a tower, metres over its foot, `high` narrower than `low`; `n` tells one tower's stones from another's. */
  const faces = (tower: { readonly x: number; readonly y: number; readonly z: number }, turn: number, size: number, n: number, high: readonly [over: number, half: number], low: readonly [over: number, half: number]): void => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let q = 0; q < 4; q++) {
      const base = foot.place.length / 3;
      for (const [u, [o, half]] of [[-1, high], [1, high], [1, low], [-1, low]] as const) {
        const wide = half * size;
        const [a, b] = [[u * wide, -wide], [wide, u * wide], [-u * wide, wide], [-wide, -u * wide]][q]! as [number, number];
        foot.place.push(tower.x + a * c - b * s, tower.y + a * s + b * c, tower.z + o);
        foot.along.push(u * high[1] * size + q * 11 + n * 3.7);
        foot.left.push(0);
        foot.over.push(o);
      }
      foot.index.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  };
  /** Behind the walls, up to their windows: where the drone saw nothing the scan has holes, and one must not look through a tower. */
  const CORE = [[6.2, HALF - 0.45], [-1.5, HALF - 0.45]] as const;
  faces({ x: TOWER.east, y: TOWER.north, z: TOWER.foot }, TURNED, 1, 40, ...CORE);
  for (const [n, tower] of [...standing.map((t) => ({ x: t.t[0], y: t.t[1], turn: t.turn, along: t.along })), { x: OTHER.east, y: OTHER.north, turn: TURNED, along: -1 }].entries()) {
    const r = Math.hypot(tower.x - VIEWER.east, tower.y - VIEWER.north);
    const size = 0.94 + 0.16 * chance(n, 3, 71);
    const turn = tower.turn + Math.floor(chance(n, 4, 71) * 4) * (Math.PI / 2);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const z = land.ground(tower.x, tower.y) + 0.4;
    farTowers.push({ x: tower.x, y: tower.y, z: z + (TOWER.roof - TOWER.foot) * size, along: tower.along });
    if (r < 2600) lit(tower.x, tower.y, z, turn, size, tower.along < 0 ? -1 : tower.along + spur.long);
    for (const p of smaller[r < 700 ? 0 : 1]!) {
      let copy = copies.find((o) => o.picture === p.picture);
      if (!copy) copies.push((copy = { place: [], index: [], uv: [], picture: p.picture }));
      const base = copy.place.length / 3;
      const fresh = new Map<number, number>();
      for (const i of p.index) {
        let to = fresh.get(i);
        if (to === undefined) {
          fresh.set(i, (to = fresh.size));
          const [a, b, h] = [p.place[i * 3]! * size, p.place[i * 3 + 1]! * size, p.place[i * 3 + 2]! * size];
          copy.place.push(tower.x + a * c - b * s, tower.y + a * s + b * c, z + h);
          copy.uv.push(p.uv[i * 2]!, p.uv[i * 2 + 1]!);
        }
        copy.index.push(base + to);
      }
    }
    // Under it, where the slope falls away; and inside it.
    faces({ x: tower.x, y: tower.y, z }, turn, size, n, [0.8, HALF - 0.1], [-9, (HALF - 0.1) * 1.12]);
    faces({ x: tower.x, y: tower.y, z }, turn, size, n, ...CORE);
  }
  copies.forEach((c, k) => put(`towers-${k}`, 'tower', { place: Float32Array.from(c.place), index: Uint32Array.from(c.index), uv: Float32Array.from(c.uv), picture: c.picture }));
  put('towers-foot', 'stone', { place: Float32Array.from(foot.place), index: Uint32Array.from(foot.index), own: { along: Float32Array.from(foot.along), left: Float32Array.from(foot.left), over: Float32Array.from(foot.over) } });
  said('the towers');

  // ---- the land
  const lines = [chain.points, spur.points, south.points];
  const wall = new Nearness(lines, 40);
  fan(land, 'land-front', -52, 52, rough_ ? 520 : 1300, 20, 60_000, rough_ ? 1.009 : 1.0042, wall);
  fan(land, 'land-ring', 52, 308, rough_ ? 256 : 512, 6, 60_000, 1.025, wall);
  said('the land');

  // ---- what grows
  const grown = new Growth();
  const skyline = new Skyline(land, BEARING, 180, 2160, 8, 9000);
  const shows = (x: number, y: number, tall: number): boolean => {
    const [dx, dy] = [x - VIEWER.east, y - VIEWER.north];
    return skyline.shows(sideOf(Math.atan2(dx, dy) / RAD), Math.hypot(dx, dy), land.ground(x, y) + tall);
  };
  const walls = [spur, north, south];
  const free = (x: number, y: number, room: number): boolean => Math.abs(nearest(walls, x, y)[0]) > 3.2 + room && fromTower(x, y, TOWER) > HALF + 0.6 + room && fromTower(x, y, OTHER) > HALF + 0.6 + room;
  // On the scan: a plant wherever the drone saw one, as tall as it was.
  const CELL = 0.5;
  const [cw, ch] = [Math.floor((SCAN.east - SCAN.west) / CELL), Math.floor((SCAN.north - SCAN.south) / CELL)];
  const spots: [over: number, x: number, y: number][] = [];
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const [x, y] = [SCAN.west + (i + 0.5) * CELL, SCAN.south + (j + 0.5) * CELL];
      const h = top[Math.round((TOP.north - y) / TOP.step - 0.5) * TOP.wide + Math.round((x - TOP.west) / TOP.step - 0.5)]!;
      const over = h - land.floor(x, y);
      if (Number.isFinite(over) && over > 0.55 && over < 9 && free(x, y, 0)) spots.push([over, x, y]);
    }
  spots.sort((a, b) => b[0] - a[0]);
  const taken = new Uint8Array(cw * ch);
  let scanned = 0;
  for (const [over, x, y] of spots) {
    const [i, j] = [Math.floor((x - SCAN.west) / CELL), Math.floor((y - SCAN.south) / CELL)];
    if (taken[j * cw + i]) continue;
    const reach = Math.max(1, Math.round((over * 0.42) / CELL));
    for (let q = -reach; q <= reach; q++) for (let p = -reach; p <= reach; p++) if (p * p + q * q <= reach * reach && i + p >= 0 && i + p < cw && j + q >= 0 && j + q < ch) taken[(j + q) * cw + i + p] = 1;
    const lot = chance(i, j, 81);
    const kind = over > 3.2 ? (lot < 0.72 ? 'oak' : 'pine') : lot < 0.8 ? 'bush' : lot < 0.92 ? 'fringe' : 'pine';
    grown.add(kind, x, y, land.floor(x, y) - 0.05, over * (1.05 + 0.25 * lot), chance(i, j, 82));
    scanned++;
  }
  // Shrubs where the skin of the scans ends in torn edges, at the foot of the Wall.
  for (const [x, y, tall, kind, lot] of TORN) grown.add(kind, x, y, land.ground(x, y) - 0.1, tall, lot);
  // Beyond it: by slope, shade and hollow.
  const inScan = (x: number, y: number): boolean => x > SCAN.west && x < SCAN.east && y > SCAN.south && y < SCAN.north;
  const rings = [
    { from: 0, to: 170, cell: 3.2, share: 0.55 },
    { from: 170, to: 800, cell: 3.1, share: 0.8 },
    { from: 800, to: 2400, cell: 5.5, share: 0.8 },
    { from: 2400, to: 4200, cell: 9, share: 0.9 },
  ];
  let planted = 0;
  for (const ring of rings)
    for (const [x, y, lot] of sown(VIEWER.east - ring.to, VIEWER.north - ring.to, ring.to * 2, ring.to * 2, ring.cell, 90 + ring.cell, (px, py) => {
      const r = Math.hypot(px - VIEWER.east, py - VIEWER.north);
      if (r < Math.max(ring.from, 14) || r >= ring.to || inScan(px, py)) return 0;
      // What is behind the viewer is seen in a headset only: a third of it is enough.
      const [dx, dy] = [px - VIEWER.east, py - VIEWER.north];
      const behind_ = Math.abs(sideOf(Math.atan2(dx, dy) / RAD)) > 52 ? (r > 750 ? 0 : 0.5) : 1;
      if (behind_ === 0 || !shows(px, py, 7)) return 0;
      return (0.16 + woodAt(land, px, py)) * ring.share * behind_;
    })) {
      if (wall.to(x, y) < 5) continue;
      const wood = woodAt(land, x, y);
      const big = lot < 0.25 + wood * 0.6;
      const kind = big ? ((lot * 11) % 1 < 0.8 ? 'oak' : 'pine') : (lot * 17) % 1 < 0.85 ? 'bush' : 'fringe';
      const tall = big ? 4 + 4.5 * ((lot * 23) % 1) : 1.1 + 2 * ((lot * 31) % 1);
      if (ring.cell > 8 && !big) continue;
      grown.add(kind, x, y, land.ground(x, y) - 0.1, tall, (lot * 101.7) % 1);
      planted++;
    }
  said(`${scanned} plants of the scan, ${planted} beyond it`);
  // Grass: tufts on the ground near by, and on the walkway.
  let tufts = 0;
  for (const [cell, from, to, tall] of [[0.27, 14, 75, 0.5], [0.5, 75, 170, 0.62]] as const)
    for (const [x, y, lot] of sown(VIEWER.east - to, VIEWER.north - to, to * 2, to * 2, cell, 120 + cell * 10, (px, py) => {
      const [dx, dy] = [px - VIEWER.east, py - VIEWER.north];
      const r = Math.hypot(dx, dy);
      if (r < from || r >= to || Math.abs(sideOf(Math.atan2(dx, dy) / RAD)) > 54) return 0;
      if (!free(px, py, 0.1) || !shows(px, py, 0.5)) return 0;
      return 0.62 + 0.7 * rough(px / 4, py / 4, 2, 131);
    })) {
      const high = rough(x / 9, y / 9, 2, 133) > 0.12 && (lot * 19) % 1 < 0.5;
      grown.add(high ? 'tall' : 'grass', x, y, land.ground(x, y) - 0.03, tall * (high ? 1.5 : 1) * (0.6 + 0.9 * ((lot * 7) % 1)), (lot * 57.3) % 1);
      tufts++;
    }
  for (let s = 3; s < spur.long; s += 0.35)
    for (let q = 0; q < 4; q++) {
      const lot = chance(Math.round(s * 20), q, 141);
      if (lot > 0.42) continue;
      const [x, y, z] = spur.at(s, -2.1 + 4.2 * chance(Math.round(s * 20), q, 142), 0.05);
      grown.add('grass', x, y, z, 0.25 + 0.45 * chance(q, Math.round(s * 20), 143), (lot * 91.7) % 1);
      tufts++;
    }
  // Stones that have come down, at the foot of the walls, and rocks that look out of the slopes.
  let rocks = 0;
  for (let s = 2; s < spur.long; s += 0.5)
    for (const side of [-1, 1]) {
      const lot = chance(Math.round(s * 10), side, 151);
      if (lot > 0.5) continue;
      const [x, y] = spur.at(s, side * (3.5 + 3.5 * chance(side, Math.round(s * 10), 152) ** 2), 0);
      grown.add('stone', x, y, land.ground(x, y) - 0.04, 0.16 + 0.4 * chance(Math.round(s * 10), side, 153) ** 2, (lot * 77.7) % 1);
      rocks++;
    }
  for (const [x, y, lot] of sown(VIEWER.east - 900, VIEWER.north - 900, 1800, 1800, 9, 161, (px, py) => {
    const r = Math.hypot(px - VIEWER.east, py - VIEWER.north);
    if (r < 18 || r > 900 || !free(px, py, 0.6) || wall.to(px, py) < 5 || !shows(px, py, 1)) return 0;
    const s = land.slope(px, py);
    return Math.max(0, 0.05 + (Math.hypot(s[0], s[1]) - 0.35) * 0.5 + 0.35 * rough(px / 40, py / 40, 2, 163));
  })) {
    grown.add('stone', x, y, land.ground(x, y) - 0.35, 0.7 + 2.4 * ((lot * 41) % 1) ** 2, (lot * 63.1) % 1);
    rocks++;
  }
  said(`${tufts.toLocaleString('en')} tufts of grass, ${rocks} stones`);

  // ---- fires on the towers' roofs, and torches along the walkway on the side of the viewer
  const fires = [{ x: TOWER.east, y: TOWER.north, z: TOWER.roof + 2.6, along: 0 }, ...farTowers.map((t) => ({ ...t, z: t.z + 2.6, along: t.along < 0 ? -1 : t.along + spur.long }))];
  const torches: { x: number; y: number; z: number; along: number; low?: number }[] = [];
  /** The side of the walkway on which the viewer sees it. */
  const besideWay = (line: Track, at: number): [x: number, y: number, z: number] => {
    const [x, y, z] = line.at(at, 0, 0);
    const [lx, ly] = line.at(at, 1, 0);
    const [px, py] = line.at(at, (lx - x) * (VIEWER.east - x) + (ly - y) * (VIEWER.north - y) > 0 ? 2.3 : -2.7, 0);
    return [px, py, z];
  };
  // Near by they burn in baskets of iron: the light is the middle of the flame, whose foot is in the basket.
  const BASKET = { tall: 1.2, foot: 0.98, light: 1.6 } as const;
  for (let s = 9; s < spur.long - 4; s += 15) {
    const [x, y, z] = besideWay(spur, s);
    grown.add('basket', x, y, z - 0.03, BASKET.tall, chance(Math.round(s), 0, 171));
    torches.push({ x, y, z: z + BASKET.light, along: s, low: BASKET.light - BASKET.foot });
  }
  for (let s = 14; s < chain.long; s += 30) {
    const [x, y, z] = besideWay(chain, s);
    torches.push({ x, y, z: z + 2.1, along: spur.long + s });
  }
  const lamp = (l: { x: number; y: number; z: number; along: number; low?: number }): number[] => [...ahead(l.x, l.y, l.z), l.along, l.low ?? 0].map((v) => Number(v.toFixed(3)));
  Object.assign(told, {
    nets,
    grown: grown.write(),
    models: SCENE,
    textures: join(ROOT, 'assets/external/polyhaven'),
    sketchfab: join(ROOT, 'assets/external/sketchfab'),
    fires: fires.map(lamp),
    torches: torches.map(lamp),
    windows: windows.map(lamp),
    bearing: BEARING,
  });
  writeFileSync(join(SCENE, 'scene.json'), JSON.stringify(told));
  said(`${fires.length} fires, ${torches.length} torches, ${windows.length} lit openings`);
}

// ---------------------------------------------------------------- the light on it

const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';

function blender(...args: string[]): void {
  const run = spawnSync(BLENDER, ['-b', '-Y', '--factory-startup', '-P', join(ROOT, 'scripts', 'bake_watch.py'), '--', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = `${run.stdout}\n${run.stderr}`.split(/\r?\n/).filter((l) => /^\[|Error|Traceback|line \d/.test(l) && !l.includes('CUEW'));
  console.log(lines.join('\n'));
  if (run.status !== 0 || lines.some((l) => l.includes('Traceback'))) throw new Error('Blender gave up');
}

/** The two pictures, and how much smaller they are for a rough look. */
const views = (small: boolean) => {
  const by = small ? 4 : 1;
  return [
    { name: 'ahead', shape: 'flat', ...FRONT, wide: FRONT.wide / by, high: FRONT.high / by, share: small ? 0.3 : 1 },
    { name: 'around', shape: 'round', side: 0, ...RING, wide: RING.wide / by, high: RING.high / by, share: small ? 0.3 : 0.5 },
  ] as const;
};

/**
 * The lights: the open sky, the glow before the sun, the moon behind the viewer's left shoulder, three heights of the
 * sun of an October morning, the fires on the towers, the torches on the Wall, and the lamps in the towers' openings.
 */
const LIGHTS = [
  { name: 'sky', kind: 'sky', rays: 128 },
  { name: 'glow', kind: 'glow', side: 80, rays: 128 },
  { name: 'moon', kind: 'far', side: MOON[0], up: MOON[1], rays: 64 },
  { name: 'sun1', kind: 'far', side: SUNS[0][0], up: SUNS[0][1], wide: 1, rays: 64 },
  { name: 'sun2', kind: 'far', side: SUNS[1][0], up: SUNS[1][1], wide: 0.8, rays: 64 },
  { name: 'sun3', kind: 'far', side: SUNS[2][0], up: SUNS[2][1], rays: 64 },
  { name: 'fires', kind: 'fires', size: 1.2, reach: 14, rays: 160 },
  { name: 'torches', kind: 'torches', size: 0.3, reach: 4, rays: 160 },
  { name: 'windows', kind: 'windows', size: 0.12, reach: 1, rays: 160 },
] as const;

function paint(small: boolean): void {
  blender('plants', SCENE);
  for (const view of views(small)) {
    const out = join(CACHE, view.name);
    mkdirSync(out, { recursive: true });
    const job = { ...view, out, fine: true, dicing: 1.5, lights: LIGHTS.map((l) => ({ ...l, rays: Math.max(8, Math.round(l.rays * view.share)) })) };
    writeFileSync(join(out, 'job.json'), JSON.stringify(job));
    blender('view', SCENE, join(out, 'job.json'));
  }
}

/** Pieces of the picture ahead once more, put into what is there already: `left,top,right,bottom` in points of the full picture. */
function mend(pieces: readonly string[]): void {
  const [ahead] = views(false);
  const [whole, out] = [join(CACHE, ahead.name), join(CACHE, 'piece')];
  mkdirSync(out, { recursive: true });
  for (const piece of pieces) {
    const box = piece.split(',').map(Number) as [number, number, number, number];
    const [x0, y0, x1, y1] = box;
    if (box.length !== 4 || !(x0 >= 0 && y0 >= 0 && x1 > x0 && y1 > y0 && x1 <= ahead.wide && y1 <= ahead.high)) throw new Error(`${piece} is no piece of the picture`);
    writeFileSync(join(out, 'job.json'), JSON.stringify({ ...ahead, out, piece: box, fine: true, dicing: 1.5, lights: LIGHTS }));
    blender('view', SCENE, join(out, 'job.json'));
    for (const [file, bytes] of [['paint.f16', 8], ['far.f32', 4], ['soft.f16', 2], ...LIGHTS.map((l) => [`${l.name}.f16`, 2] as const)] as const) {
      const [all, part] = [readFileSync(join(whole, file)), readFileSync(join(out, file))];
      const row = (x1 - x0) * bytes;
      if (part.length !== row * (y1 - y0)) throw new Error(`${file} of ${piece} has another size`);
      for (let y = y0; y < y1; y++) part.copy(all, (y * ahead.wide + x0) * bytes, (y - y0) * row, (y - y0 + 1) * row);
      writeFileSync(join(whole, file), all);
    }
    said(`${piece} is new`);
  }
}

// ---------------------------------------------------------------- the level's files

/** Points of the picture a gap between leaves may be wide, and how far a thing reaches over what is behind it, where the eye moves past it. */
const [GAPS, BEYOND] = [22, 6] as const;
/** Points of a crown that hangs alone over a far ridge, at most: its trunk is thinner than one of them. */
const SPECK = 160;

/** Half floats as they lie in a file, as numbers. */
function halves(file: string): Float32Array {
  const b = readFileSync(file);
  const from = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const known = new Float32Array(65536);
  for (let k = 0; k < 65536; k++) {
    const [sign, power, rest] = [k >> 15 ? -1 : 1, (k >> 10) & 31, k & 1023];
    known[k] = power === 31 ? 0 : sign * (power ? 2 ** (power - 15) * (1 + rest / 1024) : 2 ** -14 * (rest / 1024));
  }
  return Float32Array.from(from, (v) => known[v]!);
}

const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
const shown = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** The lamps in the towers' openings are weaker than the torches they are told with. */
const WINDOWS = 1.45;

async function pack(small: boolean): Promise<void> {
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  for (const { name, wide, high } of views(small)) {
    const at = join(CACHE, name);
    const all = wide * high;
    const of = (what: string): Float32Array => halves(join(at, `${what}.f16`));
    const four = of('paint');
    const soft = of('soft');
    const [colour, cover] = [new Float32Array(all * 3), new Float32Array(all)];
    for (let k = 0; k < all; k++) {
      const a = Math.min(1, Math.max(0, four[k * 4 + 3]!));
      cover[k] = a;
      const seen = [0, 1, 2].map((c) => four[k * 4 + c]! / Math.max(a, 1e-3)) as [number, number, number];
      const plain = plainStone(...seen);
      for (let c = 0; c < 3; c++) colour[k * 3 + c] = plain[c]! + (seen[c]! - plain[c]!) * Math.min(1, Math.max(0, soft[k]!));
    }
    const far = readFileSync(join(at, 'far.f32'));
    const depth = new Float32Array(far.buffer.slice(far.byteOffset, far.byteOffset + far.byteLength));
    // On a ridge far away nothing may hang in the air.
    if (name === 'ahead') for (const k of adrift(cover, wide, high, SPECK)) if (depth[k]! > 500) cover[k] = 0;
    const known = (k: number): boolean => cover[k]! > 0.04;
    const pictures: Record<string, Buffer> = {};
    const three = (kind: string, value: (k: number, c: number) => number): void => {
      const b = (pictures[kind] = Buffer.alloc(all * 3));
      for (let k = 0; k < all; k++) for (let c = 0; c < 3; c++) b[k * 3 + c] = value(k, c);
    };
    // Where a thing ends against the sky its colour and its light go on a little, so that its edge does not darken.
    const more = bled(colour, 3, wide, high, known, 8);
    three('paint', (k, c) => byte(shown(more[k * 3 + c]!)));
    const light = (a: string, most: number): Float32Array => bled(of(a).map((v) => Math.sqrt(Math.min(1, Math.max(0, v) / most))), 1, wide, high, known, 8);
    const open = [light('sky', MOST.open), light('glow', MOST.open), light('moon', MOST.open)];
    three('open', (k, c) => byte(open[c]![k]!));
    const sun = [light('sun1', MOST.sun), light('sun2', MOST.sun), light('sun3', MOST.sun)];
    three('sun', (k, c) => byte(sun[c]![k]!));
    const lamps = of('windows');
    const torches = of('torches').map((v, k) => v + WINDOWS * lamps[k]!);
    const fire = [light('fires', MOST.fire), bled(torches.map((v) => Math.sqrt(Math.min(1, Math.max(0, v) / MOST.fire))), 1, wide, high, known, 8), cover];
    three('fire', (k, c) => byte(fire[c]![k]!));
    // Thirteen bits of the distance are fine enough, and the file is smaller by the noise of the others.
    const deep = Float32Array.from(depth, (d, k) => (cover[k]! < 0.02 ? 65535 : Math.min(65535, Math.max(0, Math.round((Math.log(d / REACH[0]) / Math.log(REACH[1] / REACH[0])) * 8191) * 8))));
    three('place', (k, c) => (c === 0 ? deep[k]! >> 8 : c === 1 ? deep[k]! & 255 : byte(soft[k]!)));
    if (name === 'ahead') {
      // Half as large, the nearest of four points: how far away things are for the eye that moves past them.
      const [w, h, by] = [wide / 2, high / 2, FRONT.wide / wide];
      const near = Float32Array.from({ length: w * h }, (_, k) => {
        const at = Math.floor(k / w) * 2 * wide + (k % w) * 2;
        return Math.max(...[at, at + 1, at + wide, at + wide + 1].map((i) => (cover[i]! < 0.02 ? 1 / REACH[1] : 1 / depth[i]!)));
      });
      const things = solid(near, w, h, GAPS / 2 / by, Math.ceil(BEYOND / 2 / by));
      const b = (pictures.near = Buffer.alloc(w * h * 3));
      for (let k = 0; k < w * h; k++) {
        const v = Math.min(65535, Math.max(0, Math.round((Math.log(1 / things[k]! / REACH[0]) / Math.log(REACH[1] / REACH[0])) * 8191) * 8));
        b.set([v >> 8, v & 255, 0], k * 3);
      }
    }
    let bytes = 0;
    for (const [kind, b] of Object.entries(pictures)) {
      const file = join(LEVEL, 'textures', `${name}-${kind}.webp`);
      const half = kind === 'near' ? 2 : 1;
      const picture = sharp(b, { raw: { width: wide / half, height: high / half, channels: 3 } });
      // Three numbers a point that have nothing to do with one another: no codec may mix them as it mixes colours.
      await (kind === 'paint' ? picture.webp({ quality: 86, effort: 5, smartSubsample: true }) : picture.webp({ lossless: true, nearLossless: kind !== 'place' && kind !== 'near', quality: kind === 'place' || kind === 'near' ? 100 : 40, effort: 4 })).toFile(file);
      bytes += statSync(file).size;
      said(`  ${name}-${kind}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
    }
    said(`${name}: ${(bytes / 1e6).toFixed(1)} MB`);
    if (name === 'ahead') writeFires(depth, wide, high);
  }
}

/** Every fire and torch the viewer can see (metres from the eye: right, up, towards the viewer; and metres along the Wall). */
function writeFires(depth: Float32Array, wide: number, high: number): void {
  const scene = JSON.parse(readFileSync(join(SCENE, 'scene.json'), 'utf8')) as Record<'fires' | 'torches', number[][]>;
  /** Whether nothing stands before a place, `give` metres of it forgiven, at `least` of the nine points round it. */
  const shows = (x: number, ahead_: number, z: number, give: number, least: number): boolean => {
    if (ahead_ < 5) return false;
    const [u, v] = [(x / ahead_ / FRONT.side + 1) / 2, (FRONT.to - z / ahead_) / (FRONT.to - FRONT.from)];
    const [i, j] = [Math.round(u * wide - 0.5), Math.round(v * high - 0.5)];
    if (i < 1 || i >= wide - 1 || j >= high - 1) return false;
    // Over the picture there is nothing but sky: so high stand the fires of the near tower.
    if (j < 1) return true;
    let open = 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if (depth[(j + q) * wide + i + p]! > ahead_ - give) open++;
    return open >= least;
  };
  const tidy = (v: number): number => Number(v.toFixed(2));
  /** `low`: so far under the light is the foot of the flame. */
  const place = ([x, y, z, along, low = 0]: number[]): number[] => [tidy(x!), tidy(z! - low), tidy(-y!), Math.round(along!)];
  const fires = scene.fires.filter(([x, y, z]) => shows(x!, y!, z! + 1.5, 6, 3)).map(place);
  const torches = scene.torches.filter(([x, y, z]) => shows(x!, y!, z! + 0.2, 3, 5)).map(place);
  writeFileSync(join(LEVEL, 'fires.json'), `${JSON.stringify({ fires, torches })}\n`);
  said(`${fires.length} fires and ${torches.length} torches can be seen`);
}

/** When a run begins: the 14th of October 2026 at 17 h in Greenwich, one o'clock in the morning there, in the calendar that `julianDay` counts in, 13 days behind ours. The level turns the sky on from here. */
const NIGHT = { year: 2026, month: 10, day: 1, hour: 17 } as const;
const CATALOGUE = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';

async function stars(): Promise<void> {
  const known = join(ROOT, '.cache', 'city', 'stars', 'bsc5.dat.gz');
  const file = existsSync(known) ? known : join(CACHE, 'bsc5.dat.gz');
  if (!existsSync(file)) {
    const answer = await fetch(CATALOGUE);
    if (!answer.ok) throw new Error(`${CATALOGUE}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  const sky = nightSky({ lat: EARTH.lat, lon: EARTH.lon, day: julianDay(NIGHT.year, NIGHT.month, NIGHT.day, NIGHT.hour) });
  const up = readStars(gunzipSync(readFileSync(file)).toString('latin1'))
    .filter((s) => s.mag <= 5.2)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    // Those that are still to come up as well.
    .filter(({ at }) => at[1] > -58)
    .sort((a, b) => a.s.mag - b.s.mag);
  const to = (v: number, k: number): number => Math.round(v * k) / k;
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: up.flatMap(({ s, at }) => [to(sideOf(at[0]), 100), to(at[1], 100), s.mag, to(s.bv, 100)]) })}\n`);
  const ahead_ = up.filter(({ at }) => Math.abs(sideOf(at[0])) < 45 && at[1] > 0 && at[1] < 24);
  said(`${up.length} stars; ahead: ${ahead_.slice(0, 14).map(({ s, at }) => `${s.name} ${s.mag} ${sideOf(at[0]).toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

/** Sixteen scanned leaves in four rows of four, the colour going on where a leaf ends. */
async function leaves(): Promise<void> {
  const [wide, from] = [1024, join(ROOT, 'assets/external/ambientcg/LeafSet030')];
  const color = await sharp(join(from, 'LeafSet030_1K-JPG_Color.jpg')).resize(wide, wide).removeAlpha().raw().toBuffer();
  const cover = await sharp(join(from, 'LeafSet030_1K-JPG_Opacity.jpg')).resize(wide, wide).extractChannel(0).raw().toBuffer();
  const whole = bled(Float32Array.from(color), 3, wide, wide, (k) => cover[k]! > 128, 12);
  const out = Buffer.alloc(wide * wide * 4);
  // Never quite nothing: the format forgets the colour of a point that is.
  for (let k = 0; k < wide * wide; k++) out.set([whole[k * 3]!, whole[k * 3 + 1]!, whole[k * 3 + 2]!, Math.max(1, cover[k]!)], k * 4);
  const file = join(LEVEL, 'textures', 'leaves.webp');
  await sharp(out, { raw: { width: wide, height: wide, channels: 4 } }).resize(512, 512).webp({ quality: 88, alphaQuality: 90, effort: 5 }).toFile(file);
  said(`leaves: ${(statSync(file).size / 1e3).toFixed(0)} kB`);
}

const [step, ...rest] = process.argv.slice(2);
const small = rest.includes('--rough');
if (step === 'scene') await scene(small);
else if (step === 'paint') paint(small);
else if (step === 'mend') mend(rest);
else if (step === 'pack') await pack(small);
else if (step === 'stars') await stars();
else if (step === 'leaves') await leaves();
else console.log('scene, paint, mend, pack, stars or leaves');
