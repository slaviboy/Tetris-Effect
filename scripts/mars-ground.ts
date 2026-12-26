/**
 * The ground of "Morning on Mars": several scans of the ground in Jezero crater, made from the rover's own
 * photographs, laid side by side round the viewer and painted into one picture as the viewer's eye sees
 * them, with the shape of it as a mesh. So the ground is as sharp as the scans are wherever one looks, and
 * light and shadow can move over it. `build-mars.ts ground` calls this.
 *
 * The scans keep their stones, dunes and tracks, but not the large lie of the land they were taken from: all
 * of them are laid on one gentle ground, so they meet at one height. What none of them covers is filled with
 * the sand of one of them.
 */
import sharp, { type Sharp } from 'sharp';
import { NEAR, UP } from '../content/stages/morning-on-mars/place.ts';
import { at, blurred, each, fieldOf, smooth, type Field } from './eruption-shape.ts';
import { brokenCrest, garish, lumps, mended, RIPPLES, ripples, wider, type Painted } from './mars-mend.ts';
import { carriedOut, draw, inside, placeAt, seenAt, sharedOut, sharesAt, sheetOf, type Frame } from './mars-shape.ts';
import { readScan } from './scan.ts';
import type { Soup } from './cherry-shape.ts';

export interface Site {
  readonly scan: string;
  /** Only the materials whose names begin like this (a file may hold several places). */
  readonly only?: string;
  /** A place of the scan (its own metres), and where on the site it stands: metres right of the viewer, up from the ground, towards them. */
  readonly middle: readonly [number, number, number];
  readonly at: readonly [number, number, number];
  /** Degrees it is turned to the left, seen from above. */
  readonly turn: number;
  /** It keeps its own lie of the land: the near ground, a cliff. */
  readonly own?: boolean;
  /** Metres over which its border melts into what lies beside it. */
  readonly melt: number;
  /** How far its colours are drawn towards the common tone (0..1), over a few metres. */
  readonly even: number;
  /** It is only used from x to x and from z to z of the site: beyond that lies something better. */
  readonly within?: readonly [number, number, number, number];
  /** Its pictures are read this many times smaller: far away they are finer than the eye. */
  readonly shrink: number;
  /** It stands up against the sky, and from so many metres over the viewer's feet on its picture has caught some of that sky. */
  readonly crest?: number;
  /** How far the shadows and bright places of its photographs are drawn together (0..1), as the eye sees it: it gets a light of its own. */
  readonly flat?: number;
  /** How much it climbs for every metre to the left of its middle, and for every metre away from the viewer: that is taken off it. */
  readonly level?: readonly [number, number];
  /** It is seen as in a mirror: its left is its right. */
  readonly mirrored?: boolean;
  /** Faces with a side longer than this (metres) are not ground but a hole that was closed, where the rover stood in its own picture. */
  readonly hole?: number;
  /** Pieces that are cut out (from x to x, from z to z in the scan's own metres): what is left of such a hole. */
  readonly cut?: readonly (readonly [number, number, number, number])[];
  /** Places of the finished picture where the scan has a smear that the eye finds and the numbers do not: degrees to the right (from, to) and rises (from, to). They are painted again too. */
  readonly smears?: readonly (readonly [number, number, number, number])[];
  /** Bright yellow and orange specks in it are none of the rock's (`garish`): they are painted again as well. */
  readonly specks?: boolean;
}

/** From the most to the least important: where two lie over one another, the first one is seen. */
export const SITES: readonly Site[] = [
  { scan: 'mars-rocky-top-526', middle: [-20, 11.4, -4], at: [-18.4, 0.65, -15.5], turn: -6, mirrored: true, level: [0.086, 0], own: true, melt: 1.2, even: 0.5, shrink: 1, crest: 1.8, flat: 0.55, specks: true, smears: [[-20.65, -17.9, -0.035, 0.006], [-20.2, -19.2, -0.056, -0.04], [-21.9, -21.1, -0.064, -0.049]] },
  { scan: 'mars-rio-chiquito', middle: [69, 1.45, -13], at: [1.5, 0, -10], turn: 0, own: true, melt: 1.3, even: 0, shrink: 1, hole: 0.48, cut: [[67.5, 70.8, -15.8, -13.9]] },
  { scan: 'mars-caille', middle: [-6.5, 63, 65], at: [-13, 0, -14], turn: 35, melt: 1.6, even: 0.6, shrink: 1 },
  { scan: 'mars-caille-village', middle: [38, 8.2, -50], at: [8, 0, -52], turn: 180, melt: 3, even: 0.6, shrink: 2 },
  { scan: 'mars-seitah', only: 'm15c_site', middle: [-220, -41, -36], at: [8, 0, -27], turn: 45, melt: 2.5, even: 0.6, within: [-60, 60, -100, -15.5], shrink: 1 },
];

/** The common tone of the sand (light, not picture values). */
const TONE = [0.372, 0.298, 0.24] as const;

/** The gentle ground everything is laid on, metres over the viewer's feet: level at first, then a low rise that ends the view of the ground. */
export function designed(x: number, z: number): number {
  const swell = 1.95 * Math.exp(-(((x - 12) / 30) ** 2)) * Math.exp(-(((z + 47) / 9.5) ** 2));
  const left = 0.9 * smooth(-9, -30, x) * smooth(-6, -26, z);
  const waves = 0.16 * Math.sin(x * 0.53 + z * 0.21 + 1.3) * Math.cos(z * 0.47 - 0.6) + 0.1 * Math.sin(x * 0.91 - z * 0.37);
  return swell + left + waves * smooth(4, 12, Math.hypot(x, z)) - 0.35 * smooth(-52, -68, z);
}

/** The square of ground that is worked on: squares of a quarter of a metre. */
const PLAN = { x0: -56, z0: -100, step: 0.25, wide: 448, high: 424 } as const;
const plan = (fill = 0): Field => fieldOf(PLAN.x0, PLAN.z0, PLAN.step, PLAN.wide, PLAN.high, fill);

/** One scan, standing in its place. */
interface Laid {
  readonly site: Site;
  readonly soup: Soup;
  readonly pictures: readonly string[];
  readonly may: Uint8Array;
  /** How much of the ground at a place is this scan's (before those that are more important). */
  weight: Field;
  /** What its colours are multiplied with there, for the three of them. */
  gain: readonly Field[];
}

export interface Told {
  (line: string): void;
}

const LIGHT = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const toPicture = (v: number): number => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));

/** Reads a scan, turns it and stands it in its place; says which of its faces are used. */
function standing(site: Site): Laid {
  const { soup, pictures, material, materials } = readScan(site.scan);
  const [c, s] = [Math.cos((site.turn * Math.PI) / 180), Math.sin((site.turn * Math.PI) / 180)];
  const [mx, my, mz] = site.middle;
  const [left, away] = site.level ?? [0, 0];
  const { position: p, normal: n } = soup;
  const side = site.mirrored ? -1 : 1;
  for (let i = 0; i < p.length; i += 3) {
    const [own, z] = [p[i]! - mx, p[i + 2]! - mz];
    const x = own * side;
    p[i] = x * c + z * s + site.at[0];
    p[i + 1] = p[i + 1]! - my + site.at[1] + left * own + away * z;
    p[i + 2] = z * c - x * s + site.at[2];
    const [nx, nz] = [n[i]! * side, n[i + 2]!];
    n[i] = nx * c + nz * s;
    n[i + 2] = nz * c - nx * s;
  }
  const good = materials.map((m) => !m.startsWith('Material') && (!site.only || m.startsWith(site.only)));
  const may = Uint8Array.from(material, (m) => (good[m] ? 1 : 0));
  if (site.cut) {
    const boxes = site.cut;
    // Asked of the places the scan itself has: what has been turned is turned back.
    for (let t = 0; t < may.length; t++) {
      const a = soup.index[t * 3]! * 3;
      const [dx, dz] = [p[a]! - site.at[0], p[a + 2]! - site.at[2]];
      const [ox, oz] = [(dx * c - dz * s) * side + mx, dz * c + dx * s + mz];
      if (boxes.some(([x0, x1, z0, z1]) => ox > x0 && ox < x1 && oz > z0 && oz < z1)) may[t] = 0;
    }
  }
  // Where the cameras saw nothing the scan is closed with a few large flat faces: sand is better.
  if (site.hole)
    for (let t = 0; t < may.length; t++)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [soup.index[t * 3 + k]! * 3, soup.index[t * 3 + ((k + 1) % 3)]! * 3];
        if (Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!) > site.hole) may[t] = 0;
      }
  return { site, soup, pictures, may, weight: plan(), gain: [] };
}

/** What a scan has at every square of a map, seen from straight above. */
function fromAbove(l: Laid, f: Field): { readonly corner: Float32Array; readonly sheet: ReturnType<typeof sheetOf> } {
  const p = l.soup.position;
  const corner = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) corner.set([(p[i]! - f.x0) / f.step, (p[i + 2]! - f.z0) / f.step, p[i + 1]!], i);
  const sheet = sheetOf(f.wide, f.high);
  draw(sheet, corner, l.soup.index, (t) => l.may[t] === 1);
  return { corner, sheet };
}
const heightsOf = (l: Laid, f: Field): Field => ({ ...f, v: Float32Array.from(fromAbove(l, f).sheet.near, (v) => (v === -Infinity ? NaN : v)) });

/** Places of a scan's picture with less fine detail than this (steps of 255 between a point and its neighbours) were never photographed: the program that made it left a smear of colour there. */
const DULL = 0.55;

/** How much fine detail a picture has round every fourth point of it, in quarters of those steps of 255... times 24, to keep it in a byte. */
async function detailOf(file: string): Promise<{ readonly size: number; readonly v: Buffer }> {
  const grey = (): Sharp => sharp(file, { limitInputPixels: false }).greyscale();
  const [raw, soft] = await Promise.all([grey().extractChannel(0).raw().toBuffer({ resolveWithObject: true }), grey().blur(1.2).extractChannel(0).raw().toBuffer()]);
  const { width, height } = raw.info;
  const fine = Buffer.alloc(raw.data.length);
  for (let i = 0; i < fine.length; i++) fine[i] = Math.min(255, Math.abs(raw.data[i]! - soft[i]!) * 24);
  const size = Math.round(width / 4);
  return { size, v: await sharp(fine, { raw: { width, height, channels: 1 } }).blur(5).resize(size, size).extractChannel(0).raw().toBuffer() };
}

/** Reads the pictures of a scan one after the other and tells the colour (0..255) at every point of a sheet, with the shares its face's corners have there, and (`asked`) whether a photograph ever saw it. */
async function coloured(l: Laid, sheet: ReturnType<typeof sheetOf>, corner: Float32Array, shrink: number, deep: boolean, put: (o: number, t: number, s: Float64Array, r: number, g: number, b: number, dull: boolean) => void, asked = false): Promise<void> {
  const { soup } = l;
  const s = new Float64Array(3);
  for (const [n, file] of l.pictures.entries()) {
    const own = sharp(file, { limitInputPixels: false });
    const size = Math.round((await own.metadata()).width! / shrink);
    const raw = await (shrink === 1 ? own : own.resize(size, size)).removeAlpha().raw().toBuffer();
    const detail = asked ? await detailOf(file) : undefined;
    for (let o = 0; o < sheet.face.length; o++) {
      const t = sheet.face[o]!;
      if (t < 0 || soup.picture[t] !== n) continue;
      sharesAt(sheet, corner, soup.index, o, deep, s);
      const [a, b, c] = [soup.index[t * 3]! * 2, soup.index[t * 3 + 1]! * 2, soup.index[t * 3 + 2]! * 2];
      const u = Math.max(0, Math.min(size - 1.001, (s[0]! * soup.uv[a]! + s[1]! * soup.uv[b]! + s[2]! * soup.uv[c]!) * size - 0.5));
      const v = Math.max(0, Math.min(size - 1.001, (s[0]! * soup.uv[a + 1]! + s[1]! * soup.uv[b + 1]! + s[2]! * soup.uv[c + 1]!) * size - 0.5));
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [fu, fv] = [u - i, v - j];
      const k = (j * size + i) * 3;
      const down = size * 3;
      const [w0, w1, w2, w3] = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
      const of = (q: number): number => raw[k + q]! * w0 + raw[k + 3 + q]! * w1 + raw[k + down + q]! * w2 + raw[k + down + 3 + q]! * w3;
      const dull = detail !== undefined && detail.v[Math.floor((v / size) * detail.size) * detail.size + Math.floor((u / size) * detail.size)]! < DULL * 24;
      put(o, t, s, of(0), of(1), of(2), dull);
    }
  }
}

/** One scan as the eye sees it. */
export interface Layer {
  readonly far: Float32Array;
  readonly share: Float32Array;
  readonly rgb: Uint8Array;
  readonly normal: Int8Array;
}

/** The ground: the picture, the way it faces, how far away it is (metres over the ground), how solid it is (0..1), and its heights from above. */
export interface Ground {
  readonly frame: Frame;
  readonly rgb: Uint8Array;
  readonly normal: Int8Array;
  readonly far: Float32Array;
  readonly solid: Float32Array;
  readonly heights: readonly Field[];
}

/** Smooth sand of the first scan, seen from above: a piece without tracks and stones, for all that no scan covers. */
const SAND = { scan: 'mars-rio-chiquito', x0: -5.7, z0: -15.6, step: 0.005, wide: 690, high: 2060 } as const;

export async function buildGround({ frame = NEAR as Frame, fine = [2, 3] as readonly [number, number], shrink = 1, say = console.log as Told } = {}): Promise<Ground> {
  const laid: Laid[] = [];
  for (const site of SITES) laid.push(standing(site));
  say(`  ${laid.length} scans, ${(laid.reduce((n, l) => n + l.may.reduce((k, v) => k + v, 0), 0) / 1e6).toFixed(1)} million faces`);

  // ---- One lie of the land: that of the scans which keep their own, and the designed one around them.
  const lie = each(plan(), designed);
  for (const l of laid.filter((q) => q.site.own).reverse()) {
    const h = heightsOf(l, plan());
    const off = blurred({ ...h, v: h.v.map((v, k) => v - lie.v[k]!) }, 0.7);
    const out = carriedOut(off.v.map((v, k) => (Number.isNaN(h.v[k]!) ? NaN : v)), PLAN.wide, PLAN.high);
    // Beyond its edge the ground falls to the common one as sand does, no steeper than it can lie.
    const fall = blurred({ ...h, v: out.v.map((v, k) => Math.sign(v) * Math.max(0, Math.abs(v) - Math.max(0, out.far[k]! * PLAN.step - 0.4) * 0.42)) }, 0.8);
    // Slipped sand is no smooth cone: it lies in tongues and hollows.
    const slipped = (k: number): number => {
      const v = fall.v[k]! || 0;
      const [x, z] = [PLAN.x0 + ((k % PLAN.wide) + 0.5) * PLAN.step, PLAN.z0 + (Math.floor(k / PLAN.wide) + 0.5) * PLAN.step];
      return v + smooth(0.15, 1.1, Math.abs(v)) * (0.3 * lumps(x / 2.7, z / 2.7, 11) + 0.13 * lumps(x / 1.1, z / 1.1, 12));
    };
    for (let k = 0; k < lie.v.length; k++) {
      const more = Number.isNaN(h.v[k]!) ? slipped(k) : off.v[k]!;
      lie.v[k] = lie.v[k]! + more - 0.03;
      // The sand that has slipped from it buries the ground of the others.
      if (Number.isNaN(h.v[k]!)) for (const under of laid) if (under !== l && under.site.own) under.weight.v[k] = under.weight.v[k]! * (1 - smooth(0.04, 0.2, more));
    }
    // It melts into its surroundings where it meets the ground, never at a crest that stands against the sky.
    const crest = out.v.map((v, k) => (Number.isNaN(h.v[k]!) && v > 1.4 && out.far[k]! < 4 ? 1 : 0));
    const mask = h.v.map((v, k) => (!Number.isNaN(v) || crest[k] ? 1 : NaN));
    l.weight = { ...h, v: inside(mask, PLAN.wide, PLAN.high).map((d, k) => (crest[k] ? 1 : Number.isNaN(h.v[k]!) ? 0 : smooth(0, l.site.melt, (d - 0.5) * PLAN.step))) };
  }
  for (const l of laid.filter((q) => !q.site.own)) {
    const h = heightsOf(l, plan());
    const low = blurred(h, 2.6);
    const p = l.soup.position;
    for (let i = 0; i < p.length; i += 3) p[i + 1] = p[i + 1]! - at(low, p[i]!, p[i + 2]!) + at(lie, p[i]!, p[i + 2]!);
    // The low ground of a scan is only known where it is: a corner outside of it would fall into a hole.
    const { index } = l.soup;
    for (let t = 0; t < l.may.length; t++) if (l.may[t] && [0, 1, 2].some((k) => Number.isNaN(p[index[t * 3 + k]! * 3 + 1]!))) l.may[t] = 0;
    l.weight = { ...h, v: inside(h.v, PLAN.wide, PLAN.high).map((d) => smooth(0, l.site.melt, (d - 0.5) * PLAN.step)) };
    const [x0, x1, z0, z1] = l.site.within ?? [-1e3, 1e3, -1e3, 1e3];
    each(l.weight, (x, z, k) => (l.weight.v[k] = l.weight.v[k]! * smooth(0, l.site.melt, Math.min(x - x0, x1 - x, z - z0, z1 - z))));
  }
  /** What of the ground at a place belongs to each scan; what is left is sand. */
  const sharesOf = (x: number, z: number, out: Float64Array): number => {
    let left = 1;
    for (let k = 0; k < laid.length; k++) {
      const w = Math.min(left, left * at(laid[k]!.weight, x, z));
      out[k] = w;
      left -= w;
    }
    return left;
  };

  // ---- One tone.
  for (const l of laid) {
    const [r, g, b] = [plan(NaN), plan(NaN), plan(NaN)];
    const { corner, sheet } = fromAbove(l, plan());
    await coloured(l, sheet, corner, 8, false, (o, _t, _s, cr, cg, cb) => {
      r.v[o] = LIGHT[Math.round(cr)]!;
      g.v[o] = LIGHT[Math.round(cg)]!;
      b.v[o] = LIGHT[Math.round(cb)]!;
    });
    const soft = [r, g, b].map((f) => blurred(f, 3));
    l.gain = soft.map((f, c) => ({ ...f, v: f.v.map((v) => (Number.isNaN(v) ? 1 : Math.min(1.8, Math.max(0.5, (TONE[c]! / v) ** l.site.even)))) }));
    const mean = [r, g, b].map((f) => f.v.reduce((n, v) => n + (Number.isNaN(v) ? 0 : v), 0) / f.v.reduce((n, v) => n + (Number.isNaN(v) ? 0 : 1), 0));
    say(`  ${l.site.scan}: mean tone ${mean.map((v) => v.toFixed(3)).join(' ')}`);
  }

  // ---- The sand between them.
  const first = laid.find((l) => l.site.scan === SAND.scan)!;
  const sand = { rgb: new Float32Array(SAND.wide * SAND.high * 3), normal: new Float32Array(SAND.wide * SAND.high * 3).fill(0) };
  {
    const { corner, sheet } = fromAbove(first, { ...SAND, v: new Float32Array(0) });
    await coloured(first, sheet, corner, 1, false, (o, t, s, r, g, b) => {
      sand.rgb.set([LIGHT[Math.round(r)]!, LIGHT[Math.round(g)]!, LIGHT[Math.round(b)]!], o * 3);
      for (let c = 0; c < 3; c++) sand.normal[o * 3 + c] = s[0]! * first.soup.normal[first.soup.index[t * 3]! * 3 + c]! + s[1]! * first.soup.normal[first.soup.index[t * 3 + 1]! * 3 + c]! + s[2]! * first.soup.normal[first.soup.index[t * 3 + 2]! * 3 + c]!;
    });
  }
  {
    // Where nothing of it was seen the nearest grain stands in. The noise of the cameras has colours that sand has not: most of that goes.
    const nearest = carriedOut(Float32Array.from({ length: SAND.wide * SAND.high }, (_, k) => (sand.rgb[k * 3]! > 0 ? k : NaN)), SAND.wide, SAND.high).v;
    const middle = [0, 1, 2].map((c) => sand.rgb.reduce((n, v, i) => (i % 3 === c ? n + v : n), 0) / (SAND.wide * SAND.high));
    const [rgb, normal] = [sand.rgb.slice(), sand.normal.slice()];
    for (let k = 0; k < SAND.wide * SAND.high; k++) {
      const o = nearest[k]! * 3;
      const own = [0, 1, 2].map((c) => rgb[o + c]! / middle[c]!);
      const bright = (own[0]! + own[1]! + own[2]!) / 3;
      for (let c = 0; c < 3; c++) {
        sand.rgb[k * 3 + c] = middle[c]! * (bright + (own[c]! - bright) * 0.3);
        sand.normal[k * 3 + c] = normal[o + c]!;
      }
    }
  }
  /** The piece of sand in ever coarser versions, so that far away it is no pepper: six numbers a point, its colour and the way it faces. */
  const grain: { readonly wide: number; readonly high: number; readonly v: Float32Array }[] = [];
  {
    const v = new Float32Array(SAND.wide * SAND.high * 6);
    for (let k = 0; k < SAND.wide * SAND.high; k++) for (let q = 0; q < 3; q++) [v[k * 6 + q], v[k * 6 + 3 + q]] = [sand.rgb[k * 3 + q]!, sand.normal[k * 3 + q]!];
    grain.push({ wide: SAND.wide, high: SAND.high, v });
    for (let level = 1; level < 6; level++) {
      const from = grain[level - 1]!;
      const [wide, high] = [from.wide >> 1, from.high >> 1];
      const half = new Float32Array(wide * high * 6);
      for (let k = 0; k < wide * high; k++)
        for (let q = 0; q < 6; q++) {
          const o = (Math.floor(k / wide) * 2 * from.wide + (k % wide) * 2) * 6 + q;
          half[k * 6 + q] = (from.v[o]! + from.v[o + 6]! + from.v[o + from.wide * 6]! + from.v[o + from.wide * 6 + 6]!) / 4;
        }
      grain.push({ wide, high, v: half });
    }
  }
  const lying = new Float64Array(6);
  /** The sand at a place of the ground, for points of the picture that cover `size` metres of it: the piece is laid again and again, every second time mirrored. */
  const inSand = (x: number, z: number, size: number): Float64Array => {
    const level = Math.min(grain.length - 1.001, Math.max(0, Math.log2(size / SAND.step)));
    lying.fill(0);
    for (const l of [Math.floor(level), Math.floor(level) + 1]) {
      const { wide, high, v } = grain[l]!;
      const fold = (at0: number, n: number): number => {
        const m = ((at0 % (2 * n)) + 2 * n) % (2 * n);
        return Math.min(n - 1, Math.floor(m < n ? m : 2 * n - m));
      };
      const o = (fold((z - SAND.z0) / SAND.step / 2 ** l, high) * wide + fold((x - SAND.x0) / SAND.step / 2 ** l, wide)) * 6;
      const share = 1 - Math.abs(l - level);
      for (let q = 0; q < 6; q++) lying[q] = lying[q]! + v[o + q]! * share;
    }
    return lying;
  };

  // ---- What the eye sees of each of them.
  const { width: W, height: H } = frame;
  const layers: Layer[] = [];
  const shares = new Float64Array(laid.length);
  for (const [me, l] of laid.entries()) {
    const big: Frame = { ...frame, width: W * fine[0], height: H * fine[1] };
    const p = l.soup.position;
    const n = l.soup.normal;
    const corner = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const [u, v, far] = seenAt(big, p[i]!, p[i + 1]! - UP, p[i + 2]!);
      corner.set([u, v, 1 / Math.max(0.3, far)], i);
    }
    const sheet = sheetOf(big.width, big.height);
    // Only what faces the eye: from behind, a cliff is a hollow.
    const { index } = l.soup;
    draw(sheet, corner, index, (t) => {
      if (!l.may[t]) return false;
      const [a, b, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
      let dot = 0;
      for (let q = 0; q < 3; q++) dot += (n[a + q]! + n[b + q]! + n[c + q]!) * (p[a + q]! + p[b + q]! + p[c + q]! - (q === 1 ? 3 * UP : 0));
      return dot < 0;
    });
    const sum = new Float32Array(W * H * 6);
    const [hits, dulls] = [new Uint8Array(W * H), new Uint8Array(W * H)];
    const near = new Float32Array(W * H);
    const placeOf = (o: number): number => Math.floor(Math.floor(o / big.width) / fine[1]) * W + Math.floor((o % big.width) / fine[0]);
    await coloured(l, sheet, corner, l.site.shrink * shrink, true, (o, t, s, r, g, b, dull) => {
      const k = placeOf(o);
      if (dull) dulls[k] = dulls[k]! + 1;
      const [a, b1, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
      sum[k * 6] = sum[k * 6]! + LIGHT[Math.round(r)]!;
      sum[k * 6 + 1] = sum[k * 6 + 1]! + LIGHT[Math.round(g)]!;
      sum[k * 6 + 2] = sum[k * 6 + 2]! + LIGHT[Math.round(b)]!;
      for (let q = 0; q < 3; q++) sum[k * 6 + 3 + q] = sum[k * 6 + 3 + q]! + s[0]! * n[a + q]! + s[1]! * n[b1 + q]! + s[2]! * n[c + q]!;
      hits[k] = hits[k]! + 1;
      if (sheet.near[o]! > near[k]!) near[k] = sheet.near[o]!;
    }, true);
    const out: Layer = { far: new Float32Array(W * H).fill(Infinity), share: new Float32Array(W * H), rgb: new Uint8Array(W * H * 3), normal: new Int8Array(W * H * 3) };
    const seen: Painted = { wide: W, high: H, light: new Float32Array(W * H * 3), normal: new Float32Array(W * H * 3), far: out.far };
    const [blind, sky] = [new Uint8Array(W * H), new Uint8Array(W * H)];
    for (let k = 0; k < W * H; k++) {
      if (!hits[k]) continue;
      out.far[k] = 1 / near[k]!;
      const long = Math.hypot(sum[k * 6 + 3]!, sum[k * 6 + 4]!, sum[k * 6 + 5]!) || 1;
      for (let q = 0; q < 3; q++) {
        seen.light[k * 3 + q] = sum[k * 6 + q]! / hits[k]!;
        seen.normal[k * 3 + q] = sum[k * 6 + 3 + q]! / long;
      }
      if (dulls[k]! * 2 > hits[k]!) blind[k] = 1;
      if (l.site.specks) {
        const [x, , z] = placeAt(frame, (k % W) + 0.5, Math.floor(k / W) + 0.5, out.far[k]!);
        const [r, g, b] = [0, 1, 2].map((q) => toPicture(seen.light[k * 3 + q]! * at(l.gain[q]!, x, z))) as [number, number, number];
        if (garish(r, g, b)) blind[k] = 1;
      }
      if (l.site.smears) {
        const [side, rise] = [(((k % W) + 0.5) / W - 0.5) * 2 * frame.side, frame.to - ((Math.floor(k / W) + 0.5) / H) * (frame.to - frame.from)];
        if (l.site.smears.some(([a, b, low, high]) => side > a && side < b && rise > low && rise < high)) blind[k] = 1;
      }
      // Sky is as bright as only the sky is, and without a colour.
      if (l.site.crest && placeAt(frame, 0, Math.floor(k / W) + 0.5, out.far[k]!)[1] + UP > l.site.crest) {
        const [r, g, b] = [0, 1, 2].map((q) => toPicture(seen.light[k * 3 + q]!)) as [number, number, number];
        if (Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 45) sky[k] = blind[k] = 1;
      }
    }
    if (l.site.crest) brokenCrest(out.far, W, H, sky, blind);
    const patches = wider(blind, W, H, Math.max(1, Math.round((3 * W) / 5120)));
    mended(seen, patches);
    if (l.site.flat) {
      const bright = fieldOf(0, 0, 1, W, H, NaN);
      for (let k = 0; k < W * H; k++) if (out.far[k]! < Infinity) bright.v[k] = 0.3 * seen.light[k * 3]! + 0.6 * seen.light[k * 3 + 1]! + 0.1 * seen.light[k * 3 + 2]!;
      const round = blurred(bright, (64 * W) / 5120);
      let [all, many] = [0, 0];
      for (const v of bright.v) if (!Number.isNaN(v)) [all, many] = [all + v, many + 1];
      for (let k = 0; k < W * H; k++) {
        if (Number.isNaN(bright.v[k]!)) continue;
        const gain = Math.min(2.4, Math.max(0.6, (all / many / round.v[k]!) ** l.site.flat));
        for (let q = 0; q < 3; q++) seen.light[k * 3 + q] = seen.light[k * 3 + q]! * gain;
      }
    }
    const all = fine[0] * fine[1];
    let patched = 0;
    for (let k = 0; k < W * H; k++) {
      const far = out.far[k]!;
      if (far === Infinity) continue;
      if (patches[k]) patched++;
      const [x, y, z] = placeAt(frame, (k % W) + 0.5, Math.floor(k / W) + 0.5, far);
      sharesOf(x, z, shares);
      // What stands up from the ground does not melt into it.
      const stands = l.site.crest ? smooth(0.9, 1.5, y + UP - designed(x, z)) : 0;
      out.share[k] = (Math.max(shares[me]!, stands) * hits[k]!) / all;
      const long = Math.hypot(seen.normal[k * 3]!, seen.normal[k * 3 + 1]!, seen.normal[k * 3 + 2]!) || 1;
      for (let q = 0; q < 3; q++) {
        out.rgb[k * 3 + q] = toPicture(seen.light[k * 3 + q]! * at(l.gain[q]!, x, z));
        out.normal[k * 3 + q] = Math.round((seen.normal[k * 3 + q]! / long) * 127);
      }
    }
    layers.push(out);
    say(`  ${l.site.scan}: seen in ${((out.share.reduce((c, v) => c + (v > 0.5 ? 1 : 0), 0) / (W * H)) * 100).toFixed(1)} % of the picture, ${((patched / (W * H)) * 100).toFixed(2)} % painted again`);
  }

  // ---- The sand as the eye sees it: every column of the picture follows the ground outwards.
  const base: Layer = { far: new Float32Array(W * H).fill(Infinity), share: new Float32Array(W * H), rgb: new Uint8Array(W * H * 3), normal: new Int8Array(W * H * 3) };
  const gainOf = (c: number): number => TONE[c]! / (sand.rgb.reduce((n, v, i) => (i % 3 === c ? n + v : n), 0) / (SAND.wide * SAND.high));
  const gains = [gainOf(0), gainOf(1), gainOf(2)];
  for (let c = 0; c < W; c++) {
    let best = frame.from;
    let [d0, s0] = [1.5, -Infinity];
    const [ax, , az] = placeAt(frame, c + 0.5, 0, 1);
    for (let d = 1.5; d < 84; d *= 1.004) {
      const [x, z] = [ax * d, az * d];
      const s = (at(lie, x, z) - UP) / d;
      if (s > best) {
        const first1 = Math.max(0, Math.ceil(((frame.to - s) / (frame.to - frame.from)) * H - 0.5));
        const last = Math.min(H - 1, Math.ceil(((frame.to - best) / (frame.to - frame.from)) * H - 0.5) - 1);
        for (let r = first1; r <= last; r++) {
          const seen = frame.to - ((r + 0.5) / H) * (frame.to - frame.from);
          const far = s0 === -Infinity ? d : d0 + (d - d0) * Math.min(1, Math.max(0, (seen - s0) / (s - s0)));
          const k = r * W + c;
          const [px, pz] = [ax * far, az * far];
          base.far[k] = far;
          base.share[k] = sharesOf(px, pz, shares) * smooth(82, 58, far);
          // A point of the picture is as wide as the angle it has, and as deep as the ground there lies towards the eye.
          const across = (far * 2 * frame.side * Math.PI) / 180 / W;
          const grains = inSand(px, pz, Math.sqrt(across * Math.max(across, Math.min(0.5, (d - d0) / Math.max(1, last - first1 + 1)))));
          const e = 0.4;
          const [nx, nz] = [(at(lie, px - e, pz) - at(lie, px + e, pz)) / (2 * e), (at(lie, px, pz - e) - at(lie, px, pz + e)) / (2 * e)];
          const here = ripples(px, pz);
          const much = (RIPPLES.high * smooth(46, 24, far)) / 0.02;
          const n = [nx + grains[3]! - (ripples(px + 0.02, pz) - here) * much, grains[4]! || 1, nz + grains[5]! - (ripples(px, pz + 0.02) - here) * much];
          const tint = 0.95 + 0.1 * here + 0.07 * lumps(px / 3.1, pz / 3.1, 21);
          const long = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
          for (let q = 0; q < 3; q++) {
            base.rgb[k * 3 + q] = toPicture(grains[q]! * gains[q]! * tint);
            base.normal[k * 3 + q] = Math.round((n[q]! / long) * 127);
          }
        }
        best = s;
      }
      [d0, s0] = [d, s];
    }
  }
  layers.push(base);

  // ---- All of them over one another.
  const rgb = new Uint8Array(W * H * 3);
  const normal = new Int8Array(W * H * 3);
  const far = new Float32Array(W * H).fill(Infinity);
  const solid = new Float32Array(W * H);
  const has = new Float64Array(layers.length);
  for (let k = 0; k < W * H; k++) {
    let left = sharedOut(layers.map((l) => ({ far: l.far[k]!, share: l.share[k]! })), has);
    // Where a scan has the ground but nothing of it can be seen there (the back of a stone), sand closes the gap.
    if (left > 1e-3 && base.far[k]! < 82) {
      const more = left * smooth(82, 58, base.far[k]!);
      has[layers.length - 1] = has[layers.length - 1]! + more;
      left -= more;
    }
    const all = 1 - left;
    if (all < 0.01) continue;
    const [c, n] = [[0, 0, 0], [0, 0, 0]];
    let nearest = Infinity;
    for (let i = 0; i < layers.length; i++) {
      if (!has[i]) continue;
      const l = layers[i]!;
      for (let q = 0; q < 3; q++) {
        c[q]! += LIGHT[l.rgb[k * 3 + q]!]! * has[i]!;
        n[q]! += l.normal[k * 3 + q]! * has[i]!;
      }
      if (has[i]! > 0.25 * all) nearest = Math.min(nearest, l.far[k]!);
    }
    const long = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    for (let q = 0; q < 3; q++) {
      rgb[k * 3 + q] = toPicture(c[q]! / all);
      normal[k * 3 + q] = Math.round((n[q]! / long) * 127);
    }
    far[k] = nearest;
    solid[k] = all;
  }

  // ---- Its heights from above, for shadows: fine round the viewer, coarser over all of it.
  const heights = [fieldOf(-15, -25, 0.025, 1200, 1080), fieldOf(-56, -100, 0.1, 1120, 1060)].map((f) => {
    const sum = each(f, (x, z) => sharesOf(x, z, shares) * at(lie, x, z));
    for (const [me, l] of laid.entries()) {
      const h = heightsOf(l, f);
      each(f, (x, z, k) => {
        sharesOf(x, z, shares);
        return sum.v[k]! + shares[me]! * (Number.isNaN(h.v[k]!) ? at(lie, x, z) : h.v[k]!);
      });
    }
    return sum;
  });
  return { frame, rgb, normal, far, solid, heights };
}
