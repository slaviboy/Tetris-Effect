import { DataTexture, DataUtils, HalfFloatType, NearestFilter, RGBAFormat } from 'three/webgpu';
import type { Figure } from './atlas';
import type { Body } from './bake';
import { addScaled3, dot3, length3, type Vec3 } from './celestial';
import { onBody, type Fit } from './fit';

/**
 * The table the beasts of one side of the sky are read from: one row of texels for every moment of
 * every clip, one texel a dot. In front of an animal's clips stand two rows that belong to the atlas
 * rather than to the animal: where each dot waits in the drawn lines before it is called, and the
 * star it falls back into.
 *
 * Places on the body are shares of its length; places in the sky are too, measured from the middle of
 * the constellation, so that both fit a half-precision number well at any size. The fourth value of a
 * texel is the way the skin faces there (packed), or how late the dot sets out.
 */
export const TABLE_WIDTH = 4096;

/** Steps of a packed direction: 45 x 45 is the largest square under 2048, up to which half floats hold every whole number. */
const FACES = 45;

/** A unit vector as one whole number below 2025 (its octahedral map), about two degrees fine. */
export function packNormal(x: number, y: number, z: number): number {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s;
  let v = y / s;
  if (z < 0) {
    const w = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1);
    v = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
    u = w;
  }
  const step = (a: number): number => Math.min(FACES - 1, Math.max(0, Math.round((a * 0.5 + 0.5) * (FACES - 1))));
  return step(u) + FACES * step(v);
}

/** The vector `packNormal` made the number from. The shader does the same (beasts.ts). */
export function unpackNormal(w: number): Vec3 {
  const row = Math.floor(w / FACES);
  const x = ((w - row * FACES) / (FACES - 1)) * 2 - 1;
  const y = (row / (FACES - 1)) * 2 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  const t = Math.max(0, -z);
  const v: Vec3 = [x - Math.sign(x) * t, y - Math.sign(y) * t, z];
  const l = length3(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
export const FACE_STEPS = FACES;

/** Where an animal's rows begin, and its clips as rows. */
export interface TableEntry {
  readonly base: number;
  readonly clips: readonly { readonly name: string; readonly first: number; readonly frames: number; readonly seconds: number; readonly pace: number; readonly strikes: readonly [number, number] }[];
}

export class BeastTable {
  readonly dots: number;
  private readonly rows: Uint16Array[] = [];

  constructor(dots: number) {
    this.dots = dots;
  }

  get rowCount(): number {
    return this.rows.length;
  }

  /** Adds an animal: its two rows of places in the sky (four values a dot), then its clips. `length` is the body's, in its own units. */
  add(body: Body, length: number, source: Float32Array, stars: Float32Array): TableEntry {
    const base = this.rows.length;
    const n = this.dots;
    for (const places of [source, stars]) {
      const row = new Uint16Array(n * 4);
      for (let i = 0; i < n * 4; i++) row[i] = DataUtils.toHalfFloat(places[i] ?? 0);
      this.rows.push(row);
    }
    for (let k = 0; k < body.frames; k++) {
      const row = new Uint16Array(n * 4);
      for (let i = 0; i < n; i++) {
        const o = (k * body.dots + Math.min(i, body.dots - 1)) * 3;
        for (let r = 0; r < 3; r++) row[i * 4 + r] = DataUtils.toHalfFloat((body.positions[o + r] as number) / length);
        row[i * 4 + 3] = DataUtils.toHalfFloat(packNormal(body.normals[o] as number, body.normals[o + 1] as number, body.normals[o + 2] as number));
      }
      this.rows.push(row);
    }
    return { base, clips: body.clips.map((c) => ({ name: c.name, first: base + 2 + c.first, frames: c.frames, seconds: c.seconds, pace: c.pace / length, strikes: c.strikes })) };
  }

  /** The whole table as a texture; the rows run on from one line of texels to the next. */
  texture(): DataTexture {
    const texels = Math.max(1, this.rows.length * this.dots);
    const height = Math.max(1, Math.ceil(texels / TABLE_WIDTH));
    const data = new Uint16Array(TABLE_WIDTH * height * 4);
    this.rows.forEach((row, i) => data.set(row, i * this.dots * 4));
    this.rows.length = 0;
    const t = new DataTexture(data, TABLE_WIDTH, height, RGBAFormat, HalfFloatType);
    t.minFilter = NearestFilter;
    t.magFilter = NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }
}

/** Nearest point to `p` on the line from `a` to `b`, as a share of it. */
function nearestShare(p: Vec3, a: Vec3, b: Vec3): number {
  const d = addScaled3(b, a, -1);
  return Math.min(1, Math.max(0, dot3(addScaled3(p, a, -1), d) / Math.max(1e-9, dot3(d, d))));
}

/**
 * Where the dots of a body come from and where they go. Each is lifted off the drawn line nearest to
 * its place on the animal (a third from anywhere on the figure, so that the whole of it gives), in the
 * order the pen drew them; and each falls into one of the nearest stars, the tail first.
 */
export function skyPlaces(figure: Figure, fit: Fit, body: Body, dots: number, random: () => number): { source: Float32Array; stars: Float32Array; length: number } {
  const length = body.max[0] - body.min[0];
  const units = fit.scale * length;
  const { origin } = figure.plate;
  const lines: { a: Vec3; b: Vec3; from: number; to: number }[] = [];
  let ink = 0;
  for (const names of figure.constellation.strokes) {
    for (let i = 1; i < names.length; i++) {
      const at = (name: string | undefined): Vec3 => figure.stars[figure.constellation.stars.findIndex((s) => s.name === name)] as Vec3;
      const a = at(names[i - 1]);
      const b = at(names[i]);
      const l = length3(addScaled3(b, a, -1));
      lines.push({ a, b, from: ink, to: ink + l });
      ink += l;
    }
  }
  const source = new Float32Array(dots * 4);
  const stars = new Float32Array(dots * 4);
  const put = (out: Float32Array, i: number, p: Vec3, late: number): void => {
    out[i * 4] = (p[0] - origin[0]) / units;
    out[i * 4 + 1] = (p[1] - origin[1]) / units;
    out[i * 4 + 2] = (p[2] - origin[2]) / units;
    out[i * 4 + 3] = Math.min(1, Math.max(0, late));
  };
  const near = (s: number): number => (random() - 0.5) * s * units;
  for (let i = 0; i < dots; i++) {
    const o = Math.min(i, body.dots - 1) * 3;
    const own: Vec3 = [body.positions[o] as number, body.positions[o + 1] as number, body.positions[o + 2] as number];
    const p = onBody(fit, own);
    let best = lines[0];
    let share = 0;
    if (random() < 0.34) {
      const at = random() * ink;
      best = lines.find((l) => at <= l.to) ?? best;
      share = best ? (at - best.from) / Math.max(1e-9, best.to - best.from) : 0;
    } else {
      let least = Infinity;
      for (const l of lines) {
        const t = nearestShare(p, l.a, l.b);
        const d = length3(addScaled3(addScaled3(l.a, addScaled3(l.b, l.a, -1), t), p, -1));
        if (d < least) {
          least = d;
          best = l;
          share = t;
        }
      }
      share = Math.min(1, Math.max(0, share + (random() - 0.5) * 0.3));
    }
    if (best) {
      const on = addScaled3(best.a, addScaled3(best.b, best.a, -1), share);
      const order = (best.from + (best.to - best.from) * share) / Math.max(1e-9, ink);
      put(source, i, [on[0] + near(0.014), on[1] + near(0.014), on[2] + near(0.014)], order * 0.55 + random() * 0.45);
    }
    // The nearest star, or now and then any other; a bright one draws from further off.
    let star = 0;
    if (random() < 0.25) star = Math.floor(random() * figure.stars.length);
    else {
      let least = Infinity;
      figure.stars.forEach((s, k) => {
        const pull = 1 + 0.22 * Math.max(0, 4 - (figure.constellation.stars[k]?.magnitude ?? 4));
        const d = length3(addScaled3(s, p, -1)) / pull;
        if (d < least) {
          least = d;
          star = k;
        }
      });
    }
    const s = figure.stars[Math.min(star, figure.stars.length - 1)] as Vec3;
    const along = own[0] / Math.max(1e-9, length) + 0.5;
    put(stars, i, [s[0] + near(0.012), s[1] + near(0.012), s[2] + near(0.012)], along * 0.6 + random() * 0.4);
  }
  return { source, stars, length };
}
