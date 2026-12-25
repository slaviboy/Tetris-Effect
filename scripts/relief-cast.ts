/**
 * The working part of `build-relief.ts`: follows every line of sight from one place over a map of
 * heights to where it meets the ground, and writes down what the ground is like there. Plain numbers,
 * no files and no network, so that it can be tested.
 */

/** A square map of heights in metres; its first row is the northernmost. */
export interface Dem {
  /** Metres from its middle to each side, metres between two points, points along a side. */
  readonly half: number;
  readonly res: number;
  readonly n: number;
  readonly h: Float32Array;
}

/** What a level asks for in its relief.json. */
export interface ReliefPlace {
  /** The place on earth its maps are laid around, and what they are called in the cache. */
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  /** The maps from fine to coarse: kilometres to every side, metres between two points. */
  readonly maps: readonly { readonly half: number; readonly res: number }[];
  /** Where the viewer stands: kilometres east and north of the place, metres above the ground (or the water). */
  readonly eye: { readonly east: number; readonly north: number; readonly up: number };
  /** Compass bearing of straight ahead, in degrees. */
  readonly bearing: number;
  /** Height of the lake's surface, metres above the sea. */
  readonly water?: number;
  /**
   * The picture: points across all round and points up; the degrees to each side of straight ahead that
   * get `share` of its width; and the rises (height over distance, the horizon is 0) it goes from and to.
   */
  readonly picture: { readonly width: number; readonly height: number; readonly front: number; readonly share: number; readonly from: number; readonly to: number };
  /**
   * How much wider the view is than the eye's own, as through a wide lens: at 1.25 everything is seen a
   * fifth smaller, across and up alike, and mountains that tower out of the picture stand in it with sky over them.
   */
  readonly lens?: number;
  /** Where the sun and the moon stand, in degrees to the right of straight ahead (they rise, they do not wander). */
  readonly sun: number;
  readonly moon: number;
  /** Metres to where the picture begins (nearer land is the level's own) and to where it ends. */
  readonly near?: number;
  readonly far?: number;
  /** Where single trees stand on it: models and pictures of trees, up to a distance at which a forest is only a colour. */
  readonly trees?: TreeRules;
}

export interface TreeRules {
  readonly count: number;
  /** Metres from the viewer, from and to. */
  readonly from: number;
  readonly to: number;
  /** Metres above the sea where the forest ends, and over how many metres it thins out. */
  readonly line: number;
  readonly soft: number;
  /** Heights of the trees in metres. */
  readonly size: readonly [number, number];
  readonly seed?: number;
}

export interface Land {
  /** Height at a place, metres east and north of the middle. */
  height(x: number, y: number): number;
  /** Metres between two points of the map that knows it best. */
  res(x: number, y: number): number;
}

const between = (m: Dem, x: number, y: number): number => {
  const fx = Math.min(m.n - 1.001, Math.max(0, (x + m.half) / m.res - 0.5));
  const fy = Math.min(m.n - 1.001, Math.max(0, (m.half - y) / m.res - 0.5));
  const i = Math.floor(fx), j = Math.floor(fy);
  const a = fx - i, b = fy - j;
  const o = j * m.n + i;
  return (m.h[o]! * (1 - a) + m.h[o + 1]! * a) * (1 - b) + (m.h[o + m.n]! * (1 - a) + m.h[o + m.n + 1]! * a) * b;
};

/** One land out of nested maps: the finest that knows a place, melting into the next at its edge. */
export function landOf(maps: readonly Dem[]): Land {
  const height = (x: number, y: number): number => {
    const reach = Math.max(Math.abs(x), Math.abs(y));
    for (let k = 0; k < maps.length; k++) {
      const m = maps[k]!;
      if (reach >= m.half * 0.985 && k < maps.length - 1) continue;
      const own = between(m, x, y);
      const edge = (reach / m.half - 0.85) / 0.135;
      if (edge <= 0 || k === maps.length - 1) return own;
      const t = Math.min(1, edge);
      return own + (between(maps[k + 1]!, x, y) - own) * t * t * (3 - 2 * t);
    }
    return 0;
  };
  const res = (x: number, y: number): number => {
    const reach = Math.max(Math.abs(x), Math.abs(y));
    return (maps.find((m) => reach < m.half * 0.92) ?? maps[maps.length - 1]!).res;
  };
  return { height, res };
}

const RAD = Math.PI / 180;
/** Twice the earth's radius, a little more for the air that bends the light along it. */
const ROUND = 2 * 6_371_000 * 1.15;

/** Degrees to the right of straight ahead at a place across the picture (0..1), and back. */
export function azimuthAt(u: number, front: number, share: number): number {
  const x = (u - 0.5) * 2;
  const side = Math.abs(x);
  return Math.sign(x) * (side <= share ? (side / share) * front : front + ((side - share) / (1 - share)) * (180 - front));
}
export function acrossAt(azimuth: number, front: number, share: number): number {
  const side = Math.abs(azimuth);
  return 0.5 + 0.5 * Math.sign(azimuth) * (side <= front ? (side / front) * share : share + ((side - front) / (180 - front)) * (1 - share));
}

/** The direction out there (degrees to the right of straight ahead) that a wider lens shows in a direction of the level, and back. */
export function throughLens(azimuth: number, front: number, lens = 1): number {
  const side = Math.abs(azimuth);
  return Math.sign(azimuth) * (side <= front ? side * lens : front * lens + ((side - front) * (180 - front * lens)) / (180 - front));
}
export const fromLens = (azimuth: number, front: number, lens = 1): number => {
  const side = Math.abs(azimuth);
  return Math.sign(azimuth) * (side <= front * lens ? side / lens : front + ((side - front * lens) * (180 - front)) / (180 - front * lens));
};

/** Shadows are kept as the height (in degrees) that stands before a light: from this to that. */
export const STANDS = [-3, 45] as const;
/** How far away a point is: the logarithm between these two distances, in two bytes. */
export const REACH = [40, 160_000] as const;
/** From this much of that logarithm on, two distances are two different slopes (a tenth further away). */
const APART = 0.0115;

export interface Relief {
  readonly width: number;
  readonly height: number;
  /**
   * `shape`: the slope to the right and towards the viewer (0.5 is level), and what is seen: 0 the sky,
   * a half land, 1 water. `light`: what stands before the sun, what stands before the moon, how much of
   * the sky is open. `place`: how far away it is (two bytes), how hollow it lies (a half is even).
   */
  readonly pictures: { readonly shape: Uint8Array; readonly light: Uint8Array; readonly place: Uint8Array };
  /** What the layer has to know about them. */
  readonly facts: ReliefFacts;
}

export interface ReliefFacts {
  /** Height of the viewer's eye and of the water, metres above the sea. */
  readonly eye: number;
  readonly water: number | null;
  readonly front: number;
  readonly share: number;
  readonly from: number;
  readonly to: number;
  readonly stands: readonly [number, number];
  readonly reach: readonly [number, number];
  readonly sun: number;
  readonly moon: number;
  /** How much wider the view is than the eye's own. */
  readonly lens: number;
}

/** How high (in degrees) the land stands before a light that shines from `azimuth` (compass) on a point. */
export function standsBefore(land: Land, x: number, y: number, h: number, azimuth: number, from: number, to = 25_000, grow = 1.13): number {
  const [sx, sy] = [Math.sin(azimuth), Math.cos(azimuth)];
  let best = -0.2;
  for (let t = from; t < to; t += Math.max(from, t * (grow - 1))) {
    const rise = (land.height(x + sx * t, y + sy * t) - h - (t * t) / ROUND) / t;
    if (rise > best) best = rise;
  }
  return Math.atan(best) / RAD;
}

/**
 * The land as a viewer over a lake is to see it: round them there is water, as far as the picture's
 * `near`, and what stands there out in the world comes up out of the lake as a shore instead.
 */
export function shored(land: Land, place: ReliefPlace): Land {
  const { water } = place;
  if (water === undefined) return land;
  const near = place.near ?? 60;
  const [ex, ey] = [place.eye.east * 1000, place.eye.north * 1000];
  return {
    res: land.res,
    height(x, y) {
      const h = land.height(x, y);
      const t = (Math.hypot(x - ex, y - ey) / near - 1.02) / 1.3;
      if (t >= 1 || h <= water) return h;
      const s = Math.max(0, t);
      return water - 3 + (h - water + 3) * s * s * (3 - 2 * s);
    },
  };
}

/** The picture of the land. `told` hears how far it has come (0..1). `fine`: lines of sight a point, along each side. */
export function castRelief(real: Land, place: ReliefPlace, told: (part: number) => void = () => undefined, fine = 2): Relief {
  const { width: W, height: H, front, share } = place.picture;
  const lens = place.lens ?? 1;
  // The picture is laid out in the level's directions; from here on they are those out there.
  const [from, to] = [place.picture.from * lens, place.picture.to * lens];
  const bearingOf = (u: number): number => throughLens(azimuthAt(u, front, share), front, lens) + place.bearing;
  const [ex, ey] = [place.eye.east * 1000, place.eye.north * 1000];
  const water = place.water ?? null;
  const eye = Math.max(real.height(ex, ey), water ?? -Infinity) + place.eye.up;
  const land = shored(real, place);
  const near = place.near ?? 60;
  const far = place.far ?? 90_000;
  const shape = new Uint8Array(W * H * 3);
  const light = new Uint8Array(W * H * 3);
  const where = new Uint8Array(W * H * 3);
  const rows = H * fine;
  /** Radians a point of the picture is high. */
  const angle = (to - from) / H;
  const sun = (place.bearing + place.sun) * RAD;
  const moon = (place.bearing + place.moon) * RAD;
  const logs = Math.log(REACH[1] / REACH[0]);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  // What the lines of sight of one column of the picture add up to.
  const sum = { nx: new Float64Array(H), nz: new Float64Array(H), land: new Float64Array(H), wet: new Float64Array(H), log: new Float64Array(H), hits: new Float64Array(H), nearest: new Float64Array(H) };
  for (let c = 0; c < W; c++) {
    for (const v of Object.values(sum)) v.fill(0);
    sum.nearest.fill(Infinity);
    for (let k = 0; k < fine; k++) {
      const a = bearingOf((c + (k + 0.5) / fine) / W) * RAD;
      const [dx, dy] = [Math.sin(a), Math.cos(a)];
      let best = from;
      let [d0, s0] = [near, (land.height(ex + dx * near, ey + dy * near) - eye - (near * near) / ROUND) / near];
      if (s0 > best) best = Math.min(to, s0);
      for (let d = near; d < far && best < to; ) {
        d += Math.max(0.8, d * angle * 0.7);
        const [x, y] = [ex + dx * d, ey + dy * d];
        const s = (land.height(x, y) - eye - (d * d) / ROUND) / d;
        if (s > best) {
          // The rows between what was the highest so far and this: the ground rises evenly from step to step.
          const first = Math.max(0, Math.ceil(((to - Math.min(to, s)) / (to - from)) * rows - 0.5));
          const last = Math.min(rows - 1, Math.ceil(((to - best) / (to - from)) * rows - 0.5) - 1);
          for (let r = first; r <= last; r++) {
            const seen = to - ((r + 0.5) / rows) * (to - from);
            const t = s === s0 ? 1 : Math.min(1, Math.max(0, (seen - s0) / (s - s0)));
            const at = d0 + (d - d0) * t;
            const [px, py] = [ex + dx * at, ey + dy * at];
            const e = Math.max(land.res(px, py) * 0.8, at * angle * 0.8);
            const h = land.height(px, py);
            const row = Math.floor(r / fine);
            const log = Math.log(at / REACH[0]) / logs;
            sum.hits[row]!++;
            // Across a ridge a point of the picture sees a near slope and a far one: it is the near one.
            if (log > sum.nearest[row]! + APART) continue;
            if (log < sum.nearest[row]! - APART) for (const v of [sum.nx, sum.nz, sum.land, sum.wet, sum.log]) v[row] = 0;
            sum.nearest[row] = Math.min(sum.nearest[row]!, log);
            const wet = water !== null && h < water + 0.6 && Math.abs(land.height(px + e, py) - h) + Math.abs(land.height(px, py + e) - h) < 0.5;
            if (wet) sum.wet[row]!++;
            else {
              const [gx, gy] = [(land.height(px + e, py) - land.height(px - e, py)) / (2 * e), (land.height(px, py + e) - land.height(px, py - e)) / (2 * e)];
              const l = Math.hypot(gx, gy, 1);
              // East and north, turned into right and ahead.
              const [cos, sin] = [Math.cos(place.bearing * RAD), Math.sin(place.bearing * RAD)];
              sum.nx[row]! += (-gx * cos + gy * sin) / l;
              sum.nz[row]! += (gx * sin + gy * cos) / l;
              sum.land[row]!++;
            }
            sum.log[row]! += log;
          }
          best = s;
        }
        d0 = d;
        s0 = s;
      }
    }
    // What is asked once a point: light and hollows, where the middle of its lines of sight lies.
    const a = bearingOf((c + 0.5) / W) * RAD;
    for (let row = 0; row < H; row++) {
      const n = sum.land[row]! + sum.wet[row]!;
      const o = (row * W + c) * 3;
      if (n === 0) {
        shape[o] = shape[o + 1] = 128;
        light[o + 2] = where[o] = where[o + 1] = 255;
        where[o + 2] = 128;
        continue;
      }
      const cover = sum.hits[row]! / (fine * fine);
      const wet = sum.wet[row]! / n;
      const lands = Math.max(1, sum.land[row]!);
      shape[o] = byte((sum.nx[row]! / lands) * 0.5 + 0.5);
      shape[o + 1] = byte((sum.nz[row]! / lands) * 0.5 + 0.5);
      shape[o + 2] = byte(cover * 0.5 * (1 + wet));
      const log = sum.log[row]! / n;
      const d = REACH[0] * Math.exp(log * logs);
      const deep = Math.max(0, Math.min(65535, Math.round(log * 65535)));
      where[o] = deep >> 8;
      where[o + 1] = deep & 255;
      if (wet > 0.99) {
        light[o] = light[o + 1] = 0;
        light[o + 2] = 255;
        where[o + 2] = 128;
        continue;
      }
      const [x, y] = [ex + Math.sin(a) * d, ey + Math.cos(a) * d];
      const h = land.height(x, y);
      const e = Math.max(land.res(x, y), d * angle);
      const stand = (azimuth: number): number => byte((standsBefore(land, x, y, h + e * 0.06, azimuth, e * 1.2) - STANDS[0]) / (STANDS[1] - STANDS[0]));
      light[o] = stand(sun);
      light[o + 1] = stand(moon);
      let open = 0;
      for (let k = 0; k < 8; k++) open += Math.cos(Math.max(0, standsBefore(land, x, y, h + e * 0.06, (k * Math.PI) / 4 + 0.2, e * 1.5, 9000, 1.32)) * RAD) ** 2 / 8;
      light[o + 2] = byte(open);
      // A gully lies lower than what is around it, a rib higher: near it and further off.
      const hollow = (r: number): number => {
        const q = r * Math.SQRT1_2;
        const mean = (land.height(x + r, y) + land.height(x - r, y) + land.height(x, y + r) + land.height(x, y - r) + land.height(x + q, y + q) + land.height(x - q, y + q) + land.height(x + q, y - q) + land.height(x - q, y - q)) / 8;
        return Math.max(-1, Math.min(1, (mean - h) / (r * 0.32)));
      };
      where[o + 2] = byte(0.5 + 0.5 * (hollow(Math.max(e * 1.6, 32)) * 0.5 + hollow(Math.max(e * 3, 130)) * 0.5));
    }
    // The sky over a ridge is told what the ridge is like: half a point of it is mixed in where it is drawn.
    let top = 0;
    while (top < H && sum.land[top]! + sum.wet[top]! === 0) top++;
    // What looks over a ridge by less than two points is a row of loose dots there, not a mountain: the ridge ends the land.
    const deepAt = (row: number): number => (where[(row * W + c) * 3]! * 256 + where[(row * W + c) * 3 + 1]!) / 65535;
    for (let below = top; below < Math.min(H - 1, top + 3); below++)
      if (deepAt(below) - deepAt(below + 1) > 4 * APART) {
        for (let row = top; row <= below; row++) shape[(row * W + c) * 3 + 2] = 0;
        top = below + 1;
        break;
      }
    if (top < H)
      for (let row = 0; row < top; row++) {
        const [o, from1] = [(row * W + c) * 3, (top * W + c) * 3];
        shape[o] = shape[from1]!;
        shape[o + 1] = shape[from1 + 1]!;
        for (const p of [light, where]) for (let k = 0; k < 3; k++) p[o + k] = p[from1 + k]!;
      }
    if (c % 64 === 0) told(c / W);
  }
  return {
    width: W,
    height: H,
    pictures: { shape, light, place: where },
    facts: { eye, water, front, share, from: place.picture.from, to: place.picture.to, stands: STANDS, reach: REACH, sun: place.sun, moon: place.moon, lens },
  };
}

/** A little hash noise on the ground, 0..1: meadows and gaps in a forest. */
function patches(x: number, y: number, size: number, seed: number): number {
  const at = (i: number, j: number): number => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const [u, v] = [x / size, y / size];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t)) as [number, number];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

/**
 * Trees on the land: rows of [right, up, towards the viewer (metres from the eye), height, chance 0..1].
 * As many stand in the near as in the far of the picture, so that a forest is dense where its trees can
 * be told apart and only loosened where they cannot; none stands where the land hides its foot.
 */
export function standTrees(real: Land, place: ReliefPlace, rules: TreeRules): number[][] {
  let state = (rules.seed ?? 1) * 7919 + 17;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return ((state ^ (state >>> 15)) >>> 0) / 4294967296;
  };
  const [ex, ey] = [place.eye.east * 1000, place.eye.north * 1000];
  const water = place.water ?? -Infinity;
  const eye = Math.max(real.height(ex, ey), water) + place.eye.up;
  const land = shored(real, place);
  const { front } = place.picture;
  const lens = place.lens ?? 1;
  const side = Math.min(front * lens, 72 * lens);
  // What stands before a place: the highest rise on the way to it, by direction and distance.
  const lines = 1600;
  const steps = 240;
  const reach = Math.log(rules.to / rules.from);
  const ridge = new Float32Array(lines * steps);
  for (let c = 0; c < lines; c++) {
    const a = (((c + 0.5) / lines) * 2 - 1) * side * RAD + place.bearing * RAD;
    let best = -Infinity;
    for (let k = 0; k < steps; k++) {
      ridge[c * steps + k] = best;
      const d = rules.from * Math.exp(((k + 0.5) / steps) * reach);
      best = Math.max(best, (land.height(ex + Math.sin(a) * d, ey + Math.cos(a) * d) - eye - (d * d) / ROUND) / d);
    }
  }
  const out: number[][] = [];
  for (let tries = 0; tries < rules.count * 60 && out.length < rules.count; tries++) {
    const across = rand();
    const along = rand();
    const ahead = (across * 2 - 1) * side * RAD;
    const d = rules.from * Math.exp(along * reach);
    const a = ahead + place.bearing * RAD;
    const [x, y] = [ex + Math.sin(a) * d, ey + Math.cos(a) * d];
    const h = land.height(x, y);
    if (h < water + 0.8) continue;
    const e = Math.max(4, land.res(x, y));
    const steep = Math.hypot(land.height(x + e, y) - land.height(x - e, y), land.height(x, y + e) - land.height(x, y - e)) / (2 * e);
    const high = (rules.line - h) / rules.soft;
    const grows = Math.min(1, Math.max(0, high)) * Math.min(1, Math.max(0, (1.15 - steep) / 0.45)) * Math.min(1, Math.max(0, (patches(x, y, 210, 3) * 0.6 + patches(x, y, 64, 5) * 0.4 - 0.3) / 0.16));
    if (rand() > grows) continue;
    const foot = (h - eye - (d * d) / ROUND) / d;
    if (foot < ridge[Math.floor(across * lines) * steps + Math.floor(along * steps)]! - 0.0006) continue;
    const size = (rules.size[0] + (rules.size[1] - rules.size[0]) * rand() ** 0.8) * (0.55 + 0.45 * Math.min(1, high * 0.8));
    const seen = fromLens(ahead / RAD, front, lens) * RAD;
    out.push([Math.sin(seen) * d, (h - eye - (d * d) / ROUND) / lens, -Math.cos(seen) * d, size / lens, rand()].map((v, i) => Number(v.toFixed(i === 4 ? 2 : 1))));
  }
  return out.sort((p, q) => Math.hypot(p[0]!, p[2]!) - Math.hypot(q[0]!, q[2]!));
}

/** A quick view of a place in simple light, as the game's camera would have it at 21:9: to choose where to stand. */
export function lookAt(land: Land, place: ReliefPlace, width = 1600, rise = 14): { data: Uint8Array; width: number; height: number } {
  const height = Math.round((width / 2560) * 1080);
  const small = castRelief(land, { ...place, picture: { ...place.picture, width: 2048, height: 512 } }, undefined, 1);
  const out = new Uint8Array(width * height * 3);
  const tall = 0.5;
  const wide = (tall * width) / height;
  const { front, share, from, to } = place.picture;
  const [la, le] = [place.sun * RAD, rise * RAD];
  const L = [Math.sin(la) * Math.cos(le), Math.sin(le), -Math.cos(la) * Math.cos(le)] as const;
  const pitch = Math.tan(1.5 * RAD);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const [px, py] = [((i + 0.5) / width - 0.5) * 2 * wide, (0.5 - (j + 0.5) / height) * 2 * tall + pitch];
      const s = py / Math.hypot(px, 1);
      const azimuth = Math.atan(px) / RAD;
      let rgb: readonly [number, number, number] = [0.42 - s * 0.3, 0.56 - s * 0.25, 0.78 - s * 0.12];
      const look = (up: number): readonly [number, number, number] | null => {
        const c = Math.floor(acrossAt(azimuth, front, share) * 2048);
        const r = Math.floor(((to - up) / (to - from)) * 512);
        if (r < 0 || r > 511) return null;
        const o = (r * 2048 + c) * 3;
        const seen = small.pictures.shape[o + 2]! / 255;
        if (seen < 0.25) return null;
        const [nx, nz] = [small.pictures.shape[o]! / 127.5 - 1, small.pictures.shape[o + 1]! / 127.5 - 1];
        const ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
        const stands = STANDS[0] + (small.pictures.light[o]! / 255) * (STANDS[1] - STANDS[0]);
        const lit = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]) * Math.min(1, Math.max(0, (rise - stands) * 2 + 0.5));
        const open = small.pictures.light[o + 2]! / 255;
        const d = REACH[0] * Math.exp((((small.pictures.place[o]! << 8) + small.pictures.place[o + 1]!) / 65535) * Math.log(REACH[1] / REACH[0]));
        const haze = 1 - Math.exp(-d / 40_000);
        const v = 0.42 * (0.35 * open + 1.1 * lit);
        return [v * 1.05 * (1 - haze) + 0.6 * haze, v * (1 - haze) + 0.7 * haze, v * 0.96 * (1 - haze) + 0.84 * haze];
      };
      const land1 = look(s);
      if (land1) rgb = land1;
      const c = Math.floor(acrossAt(azimuth, front, share) * 2048);
      const r = Math.floor(((to - s) / (to - from)) * 512);
      if (s < 0 && (r > 511 || small.pictures.shape[(r * 2048 + c) * 3 + 2]! > 190)) {
        const up = look(-s) ?? [0.42 + s * 0.3, 0.56 + s * 0.25, 0.78 + s * 0.12];
        rgb = [up[0] * 0.6, up[1] * 0.68, up[2] * 0.72];
      }
      for (let k = 0; k < 3; k++) out[(j * width + i) * 3 + k] = Math.round(255 * Math.min(1, Math.max(0, rgb[k]!)) ** (1 / 1.8));
    }
  // Where the board stands.
  const box = (u: number, v: number): void => {
    const o = (Math.round(v) * width + Math.round(u)) * 3;
    out[o] = out[o + 1] = out[o + 2] = 0;
  };
  const px = height / (2 * tall) / 31;
  for (let t = -1; t <= 1; t += 0.002) {
    for (const s of [-1, 1]) {
      box(width / 2 + s * 5 * px, height / 2 + (1.5 - 0.8 + t * 10) * px);
      box(width / 2 + t * 5 * px, height / 2 + (1.5 - 0.8 + s * 10) * px);
    }
  }
  return { data: out, width, height };
}
