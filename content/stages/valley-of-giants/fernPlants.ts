import { cameraPosition, dot, float, length, max, mix, mx_noise_float, smoothstep, vec3 } from 'three/tsl';
import { disposeKinds, floatUniform, modelCopies, modelKinds, scaledCount, seeded, z, zColor, type CopyPlace, type EnvironmentComponent, type EnvironmentContext } from '@prismfall/sdk';
import { bent, cast, firstLight, frontLight, fullLight, giants, groundWave, keepDark, meadowWind, throughAir, throughTheNight, tint, tremor, walkersAt, type F, type Sway, type Tip, type V2, type V3 } from './shared';
import { azimuthOf, direction, distanceOf, ramp, spotAt, type Valley } from './valley';

const pair = z.tuple([z.number(), z.number()]);
const belt = (count: number, width: [number, number], azimuth: [number, number], distance: [number, number]) =>
  z.object({ count: z.number().int().min(0).max(6000).default(count), width: pair.default(width), azimuth: pair.default(azimuth), distance: pair.default(distance) }).prefault({});
const leaf = (base: string, tip: string) => z.object({ base: zColor.default(base), tip: zColor.default(tip) }).prefault({});

/** The meadow as real plants: scanned ferns, each of them bent by the same wind and steps as the meadow of dots. */
export const plantSchema = z.object({
  src: z.string().default('/content/shared/creatures/fern-scan.glb'),
  /** The same plants with half the triangles, for `far` and what lies beyond the middle of `middle`. */
  farSrc: z.string().default('/content/shared/creatures/fern-scan-far.glb'),
  /** Where the four plants of the scan stand in the file (x, z), and how light its leaves are on the average (linear luminance). */
  feet: z.array(pair).default([
    [0, 0.0019],
    [0.0141, -0.0309],
    [0.0374, 0.0021],
    [-0.0055, 0.0173],
  ]),
  mean: z.number().positive().default(0.287),
  /** In front, behind it, out to the haze, and the low ones where the board stands: how many, how wide (units), how far to the side (degrees) and between which distances. Behind the front they thin out towards the middle, over `opening` degrees. */
  near: belt(60, [5, 8.4], [15.5, 46], [32, 54]),
  middle: belt(500, [4.2, 7.6], [8, 48], [48, 132]),
  far: belt(1500, [4.6, 8.6], [6, 49], [116, 345]),
  opening: z.number().min(0).default(11),
  carpet: belt(330, [2.4, 4.6], [0, 14], [33, 250]),
  /** Where the herds walk the ferns are trodden down: how far to either side of a path none stand, and from where on they are as tall as elsewhere (units). */
  trodden: pair.default([2.6, 9]),
  /** The leaves' colours in the shade below and at the tips, at night, at first light and in the full morning. */
  night: leaf('#07181a', '#3f7a76'),
  rose: leaf('#10201a', '#6d8c6c'),
  gold: leaf('#0e2410', '#7d9f3e'),
  /** The low sun of the morning: its colour, how strongly it lights a leaf, and how much comes through one from behind. */
  sun: z.object({ color: zColor.default('#ffc070'), strength: z.number().min(0).default(0.7), through: z.number().min(0).default(0.5), bearing: z.number().default(56), height: z.number().default(10) }).prefault({}),
  /** How much of the light the low ones get, down there behind the board (share). */
  shade: z.number().min(0).max(1).default(0.62),
});
type Plants = z.infer<typeof plantSchema>;

export interface PlantLayout {
  /** Near ones with all their leaves, and those further out; each list by kind (one of the four plants), nearest first. */
  readonly near: readonly (readonly CopyPlace[])[];
  readonly far: readonly (readonly CopyPlace[])[];
  readonly tips: readonly Tip[];
}

/** From this distance on (units) a plant is drawn with half its triangles. */
const HALF = 88;

/** Where the plants stand: beside the board and up its slopes, thinner towards the river, low ones before the board. */
export function plantFerns(p: Pick<Plants, 'near' | 'middle' | 'far' | 'opening' | 'carpet' | 'shade' | 'trodden'>, valley: Valley, seed: number, amount: number, kinds: number, asks: (x: number, z: number) => number, toPath: (x: number, z: number) => number = () => Infinity): PlantLayout {
  const rand = seeded(seed * 7703);
  const all: { place: CopyPlace; far: number; kind: number }[] = [];
  const tips: Tip[] = [];
  const spot = (b: Plants['near'], away: number, front: boolean): readonly [number, number] | null => {
    for (let tries = 0; tries < 60; tries++) {
      const side = rand() < (front ? 0.58 : 0.53) ? -1 : 1;
      const az = side * (b.azimuth[0] + (b.azimuth[1] - b.azimuth[0]) * Math.pow(rand(), front ? 0.85 : 1));
      const share = front ? rand() : Math.pow(rand(), 0.72);
      if (!front && rand() < ramp(0.6, 1, share) * 0.8) continue;
      const d = b.distance[0] + (b.distance[1] - b.distance[0]) * share;
      const at = spotAt(az, d);
      if (valley.shore(at.x, at.z) < away) continue;
      // The near bank on the right stays low and open: the river and the comet's picture in it lie behind.
      if (front && side > 0 && d > 36 && az > 23) continue;
      // They grow in patches, with the open ground between them.
      const patch = Math.sin(at.x * 0.11 + 1.7 * Math.sin(at.z * 0.063)) * Math.cos(at.z * 0.087 - 1.3 * Math.sin(at.x * 0.05));
      if (!front && rand() < 0.62 * ramp(0.15, -0.55, patch)) continue;
      // The middle belongs to the board: they grow thinner towards it, raggedly, so that no line shows where they end.
      if (!front && b !== p.carpet && rand() > ramp(b.azimuth[0], b.azimuth[0] + p.opening, Math.abs(az) + 5 * patch)) continue;
      return [at.x, at.z];
    }
    return null;
  };
  const plant = (b: Plants['near'], shade: number, front: boolean): void => {
    for (let i = 0; i < Math.round(b.count * amount); i++) {
      const at = spot(b, front ? 1.5 : 1.8, front);
      if (!at) continue;
      const [x, zz] = at;
      const path = toPath(x, zz);
      if (path < p.trodden[0]) continue;
      // Smaller and in the shade as well, the nearer they come to where the board stands.
      const open = ramp(11, 19, Math.abs(azimuthOf(x, zz)));
      const grown = (0.42 + 0.58 * ramp(p.trodden[0], p.trodden[1], path)) * (b === p.carpet ? 1 : 0.55 + 0.45 * open);
      const lit = Math.min(shade, p.shade + (1 - p.shade) * open);
      const far = distanceOf(x, zz);
      // Those far out stand for more than themselves: a little larger, as a meadow closes with distance.
      const wide = (b.width[0] + (b.width[1] - b.width[0]) * rand()) * grown * Math.pow(Math.max(1, far / 90), 0.35);
      const walker = asks(x, zz);
      const phase = rand() * 6.28;
      const slope = 0.6;
      const up = [(valley.height(x - slope, zz) - valley.height(x + slope, zz)) / (2 * slope), 1, (valley.height(x, zz - slope) - valley.height(x, zz + slope)) / (2 * slope)] as const;
      const y = valley.height(x, zz) - 0.02 * wide;
      all.push({ place: { x, y, z: zz, scale: wide, yaw: rand() * Math.PI * 2, up: [up[0] + (rand() - 0.5) * 0.18, 1, up[2] + (rand() - 0.5) * 0.18], chance: rand(), data: [walker, phase, lit * (0.8 + 0.3 * rand()), wide / 2] }, far, kind: Math.floor(rand() * kinds) });
      if (shade < 1 || open <= 0) continue;
      const reach = wide / 2;
      for (let k = 0; k < (front ? 9 : 2); k++) {
        const a = rand() * Math.PI * 2;
        const out = reach * (0.7 + 0.25 * rand());
        tips.push({ x: x + Math.cos(a) * out, y: y + wide * (0.12 + 0.12 * rand()), z: zz + Math.sin(a) * out, foot: [x, zz], reach, asks: walker, phase });
      }
    }
  };
  plant(p.near, 1, true);
  plant(p.middle, 1, false);
  plant(p.far, 1, false);
  plant(p.carpet, p.shade, false);
  all.sort((a, b) => a.far - b.far);
  const lists = (from: number, to: number): CopyPlace[][] => Array.from({ length: kinds }, (_, k) => all.filter((o) => o.kind === k && o.far >= from && o.far < to).map((o) => o.place));
  tips.sort((a, b) => distanceOf(a.x, a.z) - distanceOf(b.x, b.z));
  return { near: lists(0, HALF), far: lists(HALF, Infinity), tips };
}

/** What the plants share with the meadow of dots (see `ferns.ts`). */
interface Shared {
  readonly plants: Plants;
  readonly seed: number;
  readonly gusts: number;
  readonly bowed: number;
  readonly sway: Readonly<Record<'wind' | 'step' | 'body' | 'wave' | 'clear', number>>;
  readonly haze: number;
  readonly clearWave: { readonly night: string; readonly day: string; readonly lighten: number };
  readonly tremor: number;
}

export async function fernPlants(ctx: EnvironmentContext, p: Shared): Promise<EnvironmentComponent> {
  const g = giants(ctx);
  const q = p.plants;
  const time = cast<F>(ctx.uniforms.time);
  const [near, far] = await Promise.all([ctx.assets.loadGLTF(q.src), ctx.assets.loadGLTF(q.farSrc)]);
  const kinds = modelKinds(near.scene, { feet: q.feet, unit: 'width' });
  const light = modelKinds(far.scene, { feet: q.feet, unit: 'width' });
  const amount = scaledCount(1000, ctx.quality.detail, ctx.quality.particles) / 1000;
  const laid = plantFerns(q, g.valley, p.seed, Math.min(1.3, amount), kinds.length, (x, zz) => walkersAt(g, x, zz, 62), (x, zz) => {
    let best = Infinity;
    for (const track of g.tracks) for (let i = 0; i + 1 < track.points.length; i += 2) best = Math.min(best, Math.hypot((track.points[i] as number) - x, (track.points[i + 1] as number) - zz));
    return best;
  });
  g.tips = laid.tips;
  const calm = ctx.quality.reducedMotion ? 0.4 : 1;
  const u = { wind: floatUniform(1), light: floatUniform(1), lighten: floatUniform(1) };
  const s = { wind: u.wind.mul(p.sway.wind * calm), step: float(p.sway.step * calm), body: float(p.sway.body * calm), wave: float(p.sway.wave * calm), clear: float(p.sway.clear) } as unknown as Sway;
  g.sway = s;
  const toSun = vec3(...direction(q.sun.bearing, q.sun.height));
  const copies = modelCopies(
    [...laid.near.map((places, k) => ({ kind: kinds[k]!, places })), ...laid.far.map((places, k) => ({ kind: light[k]!, places }))],
    {
      name: 'ferns',
      cutout: 0.42,
      fuller: [45, 190],
      reach: 900,
      position: (c) => bent(g, c.home, cast<V2>(c.foot.xz), cast<F>(max(c.out, c.rise.mul(0.7)).pow(1.35)), cast<F>(c.data.w), cast<F>(c.data.x), cast<F>(c.data.y), time, s),
      light: (c) => {
        const first = firstLight(g);
        const full = fullLight(g);
        const dist = cast<F>(length(c.at.sub(cameraPosition)));
        // The scan's own leaf: its ribs, its paler tips.
        const grain = dot(c.albedo, vec3(0.2126, 0.7152, 0.0722)).div(q.mean).clamp(0.2, 1.9);
        // Deep down between the fronds lies the plant's own shade.
        const tone = smoothstep(0.05, 0.95, c.out.mul(0.62).add(c.rise.mul(0.5))).mul(c.data.z).toVar();
        const leafy = (l: { base: string; tip: string }): V3 => cast<V3>(mix(tint(l.base), tint(l.tip), tone));
        let col = cast<V3>(mix(mix(leafy(q.night), leafy(q.rose), first), leafy(q.gold), full));
        // The whole sky above, and the low sun, on the leaf and through it.
        const above = c.normal.y.mul(0.4).add(0.6);
        const sun = dot(c.normal, toSun);
        const direct = max(sun, 0).mul(q.sun.strength).add(max(sun.negate(), 0).mul(q.sun.through));
        const beam = tint(q.sun.color).mul(direct.mul(full).mul(tone.mul(0.7).add(0.3)));
        col = cast<V3>(col.mul(grain).mul(vec3(above, above, above).add(beam.mul(1.6))));
        const foot = cast<V2>(c.foot.xz);
        const gust = length(meadowWind(foot, time)).mul(u.wind).mul(p.gusts);
        const bowed = groundWave(g, cast<F>(length(foot.sub(cameraPosition.xz))), time).mul(p.bowed);
        const patch = mx_noise_float(vec3(c.foot.x.mul(0.045), 3.7, c.foot.z.mul(0.045))).mul(0.32).add(c.chance.mul(0.3)).add(0.86);
        col = cast<V3>(col.mul(patch).mul(gust.add(bowed).mul(tone).mul(0.7).add(0.92)).mul(u.light));
        const shaken = tremor(g, cast<V2>(c.home.xz), time).mul(p.tremor * 0.45);
        const passing = frontLight(c.home, time).mul(p.clearWave.lighten).mul(u.lighten);
        const lit = mix(tint(p.clearWave.night, 0.8), tint(p.clearWave.day, 1.15), first).mul(grain.mul(0.5).add(0.5));
        col = cast<V3>(mix(col, lit, max(passing, shaken).mul(tone.mul(0.75).add(0.25)).min(0.85)));
        const air = mix(mix(g.air.night.low, g.air.rose.low, first), g.air.gold.low, full);
        col = cast<V3>(mix(air, col, throughAir(g, dist).pow(p.haze)));
        return throughTheNight(g, keepDark(cast<V3>(max(col, 0)), cast<F>(first.mul(0.7))));
      },
    },
  );
  return {
    object: copies.object,
    reactive: { wind: u.wind, light: u.light, lighten: u.lighten },
    setPresence(v) {
      copies.setPresence(v);
    },
    dispose() {
      copies.dispose();
      disposeKinds([...kinds, ...light]);
      ctx.assets.release(q.src);
      ctx.assets.release(q.farSrc);
      g.tips = [];
      g.sway = null;
    },
  };
}
