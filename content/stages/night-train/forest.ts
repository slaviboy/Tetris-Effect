import { Group } from 'three/webgpu';
import { dot, mix, smoothstep, vec3 } from 'three/tsl';
import { createGroundShadows, floatUniform, modelCopies, scaledCount, seeded, treeKinds, z, zColor, type ComponentFactory, type CopyNodes, type CopyPlace, type CopyStand, type CopySurface, type ModelCopies, type ModelKind } from '@prismfall/sdk';
import { AIR, solidLight } from './bodies';
import { EDGE, FAR_TRACK, LAND_FAR, MARGIN, PERIOD, REGION_COUNT, VIEW, groundHeight, regionAtNumber, wrapShare } from './country';
import { num, smooth, type Num } from './maths';
import { FARM, VILLAGE, type Settlement } from './settlements';
import { as, inSight, lineOf, paint, releaseLine, tick, type F, type V3 } from './shared';
import type { TileReader } from './tile';

const schema = z.object({
  /** Places for a tree at High detail (it stands on about a quarter of them), and how far from the board plane the nearest and the furthest are. */
  count: z.number().int().min(0).max(20_000).default(7000),
  near: z.number().min(4).default(66),
  far: z.number().max(LAND_FAR).default(560),
  /** Up to where they are models; beyond they are pictures that turn to us. */
  models: z.number().default(118),
  /** Single trees close to the line: how many places, and between which distances. */
  single: z.object({ count: z.number().int().min(0).max(200).default(34), near: z.number().default(25), far: z.number().default(58), regions: z.array(z.number().min(0).max(1)).length(REGION_COUNT).default([0.1, 0.34, 0.08, 0.6, 0.3, 0]) }).prefault({}),
  /** Their height in units, from the smallest to the tallest. */
  height: z.tuple([z.number().positive(), z.number().positive()]).default([6, 16]),
  /** How much of each region is wood, and the height over the line at which the last ones stand. */
  regions: z.array(z.number().min(0).max(1)).length(REGION_COUNT).default([0.2, 0.42, 0.5, 0.52, 0.3, 0]),
  treeLine: z.number().default(48),
  /** Snow on their boughs, and a cast over their needles. */
  snow: z.number().min(0).max(1).default(0.85),
  needles: zColor.default('#a9c4cc'),
  /** How dark the snow is under a tree that has a model, 0..1. */
  shade: z.number().min(0).max(1).default(0.85),
  calm: z.number().min(0).max(1).default(0.12),
  seed: z.number().int().default(5),
});
type Params = z.infer<typeof schema>;

const KINDS = ['fir-tall', 'fir-bent', 'fir-young', 'fir-broken', 'spruce'] as const;
/** So many of them have models. */
const MODELS = 4;
/** They are drawn a little narrower than they grew: these are mountain trees. */
const SLIM = 0.8;

/** A place where a tree may stand. */
export interface Candidate {
  /** Its distance from the line, its own stretch of the line (a whole share of the period) and where on that it is (0..1). */
  readonly a: number;
  readonly stretch: number;
  readonly home: number;
  /** How it is drawn: 0 a full model, 1 a lighter one, 2 a picture; and which kind it is. */
  readonly form: 0 | 1 | 2;
  readonly kind: number;
  /** Numbers of its own, 0..1. */
  readonly dice: number;
  readonly tall: number;
  readonly blur: number;
  readonly yaw: number;
}

/** All places, nearest first. */
export function candidates(count: number, p: Pick<Params, 'near' | 'far' | 'models' | 'single' | 'seed'>): Candidate[] {
  const rnd = seeded(p.seed * 131 + 7);
  const one = (a: number, form: 0 | 1 | 2): Candidate => ({ a, stretch: PERIOD / wrapShare(a + VIEW, 6), home: rnd(), form, kind: Math.floor(rnd() * (form === 2 ? KINDS.length : MODELS)), dice: rnd(), tall: rnd(), blur: rnd(), yaw: rnd() * Math.PI * 2 });
  const all = Array.from({ length: p.single.count }, () => one(p.single.near + (p.single.far - p.single.near) * rnd(), 0));
  for (let i = 0; i < count; i++) {
    // As many to a piece of picture near and far: their number grows with the width of the view, less for what stands behind another.
    const a = p.near * Math.pow(p.far / p.near, Math.pow((i + rnd()) / count, 0.8));
    all.push(one(a, a < p.models ? 1 : 2));
  }
  return all.sort((a, b) => a.a - b.a);
}

/** How far to the right a tree is planted: just before it can be seen, and never where a border between two regions may still be laid under it. */
export const reachOf = (a: number): number => EDGE * (a + VIEW) + MARGIN + 6;

const value = (r: unknown): number => (r as Num).value;

/** What grows on a place: how tall it is there and on which ground, or nothing. */
export function growth(t: Candidate, s: number, region: number, p: Pick<Params, 'regions' | 'single' | 'treeLine' | 'height'>, read: TileReader): { y: number; height: number } | null {
  const here = ((Math.floor(region + t.blur) % REGION_COUNT) + REGION_COUNT) % REGION_COUNT;
  const share = (t.form === 0 ? p.single.regions : p.regions)[here]!;
  if (share <= 0) return null;
  if (t.form === 0) {
    if (t.dice > share) return null;
  } else {
    // Woods have shapes: where the slow patterns of the land lie high.
    const broad = read(num(s * 1.9), num(t.a * 1.9));
    const finer = read(num(s * 5), num(t.a * 5));
    const thick = 0.5 + 0.5 * (value(broad.drift) * 0.62 + value(broad.hills) * 0.36 + value(finer.drift) * 0.3);
    // The pattern's own middle is 0.49 and a fifth of it lies over 0.58, so that this leaves about `share` of the land in woods.
    const edge = 0.493 + (0.5 - share) * 0.3;
    if (t.dice > smooth(edge - 0.03, edge + 0.05, thick)) return null;
  }
  if (Math.abs(t.a - FAR_TRACK.away[here]!) < 8 + 5 * t.blur) return null;
  const y = value(groundHeight(num(s), num(t.a), num(region), read));
  // None above the tree line, and fewer and smaller towards it; none on ice or water.
  const high = smooth(p.treeLine, p.treeLine * 0.5, y);
  if (t.blur > high * 1.4 || (here === 2 && y < -12.9) || (here === 4 && y < -26)) return null;
  // Bare rock carries none.
  if (t.form > 0 && value(groundHeight(num(s), num(t.a + 4), num(region), read)) - y > 4.2) return null;
  const [low, tall] = p.height;
  return { y: y - 0.15, height: (low + (tall - low) * (t.form === 0 ? 0.35 + 0.5 * t.tall : t.tall * 0.65 + 0.35 * high)) * (0.6 + 0.4 * high) };
}

/** Whether a village keeps its fields clear there. */
export const cleared = (what: Pick<Settlement, 'kind' | 'a' | 'radius'>, x: number, a: number): boolean =>
  (what.kind === VILLAGE || what.kind === FARM) && (x / (what.radius + 9)) ** 2 + ((a - what.a) / (Math.min(what.radius * 0.5, 16) + 11)) ** 2 < 1;

/** The trees that are drawn: each place that has one holds a seat among its kind, and the seats are kept without gaps. */
class Seats {
  readonly owner: number[] = [];
  constructor(readonly stand: CopyStand) {}
}

/**
 * The woods of the country, while things are drawn as 3D models: snow-covered conifers in stands on
 * the slopes and along the lake's far shore, single ones beside the line. Each is planted once,
 * just before it comes into the picture, and carried by with the land it stands on.
 */
export const forestLayer: ComponentFactory<Params> = {
  type: 'nightTrainForest',
  version: 1,
  description: 'Snow-covered conifers in stands on the slopes, carried by with the land, while things are drawn as 3D models.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const group = new Group();
    group.name = 'night-train:forest';
    if (ctx.quality.objects !== 'solid') return { object: group, reactive: {}, dispose: () => releaseLine(ctx, line) };
    const kinds = await treeKinds(ctx, KINDS);
    const all = candidates(scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), p);
    /** The distance the places are counted from, and how far that lies behind by now. */
    let origin = line.journey.distance;
    const shift = floatUniform(0);
    const carried = as<V3>(vec3(shift, 0, 0));

    const needles = paint(p.needles);
    const light = (c: CopySurface, facing: V3): V3 => {
      // Snow lies on every bough that looks up a little, more of it the higher the tree reaches.
      const grain = dot(c.albedo, vec3(0.3, 0.6, 0.1));
      const laden = smoothstep(0.02, 0.5, facing.y.add(grain.mul(1.2)).add(c.rise.mul(0.16)).add(c.chance.mul(0.14)).sub(0.12)).mul(p.snow);
      return solidLight(line, { at: c.at, normal: facing, own: as<V3>(mix(c.albedo.mul(needles).mul(c.rise.mul(0.7).add(0.55)), vec3(0.72, 0.75, 0.8), laden)), snow: 0, edge: 0.3, calm: p.calm });
    };
    const flip = (c: CopyNodes): F => as<F>(c.chance.sub(0.5));
    const slim = vec3(SLIM, 1, SLIM);
    const room = (of: readonly ModelKind[], form: 0 | 1 | 2) => of.map((kind, k) => ({ kind, places: [], room: all.filter((t) => t.form === form && t.kind === k).length }));
    const models = (of: readonly ModelKind[], form: 0 | 1): ModelCopies =>
      modelCopies(room(of.slice(0, MODELS), form), { position: (c) => as<V3>(c.foot.add(c.home.sub(c.foot).mul(slim)).add(carried)), light: (c) => light(c, c.normal), twoSided: true, fuller: [50, 180], name: 'night-train:forest' });
    const near = models(kinds.near, 0);
    const mid = models(kinds.mid, 1);
    const far = modelCopies(room(kinds.far, 2), {
      position: (c) => kinds.card(as<V3>(c.foot.add(carried)), c.scale, flip(c), SLIM),
      // The way to the eye hardly changes over one tree.
      light: (c) => light(c, kinds.facing(as<V3>(vec3(c.at.x, 0, c.at.z)), flip(c))),
      cutout: 0.4,
      fuller: [220, 900],
      name: 'night-train:forest:far',
    });
    const forms = [near, mid, far];
    // A soft shadow on the snow, away from the moon or the sun, which stand ahead of us. The nearest places come first.
    const shaded = all.filter((t) => t.form < 2).length;
    let below = 0;
    const shadows = createGroundShadows({ height: (x, at) => value(groundHeight(num(x + origin), num(-at), num(below), line.read)) }, Array.from({ length: shaded }, () => ({ width: 0.62, length: 1.7 })), { strength: p.shade, size: 1, haze: AIR, lift: 2 });
    group.add(shadows.object, ...forms.map((f) => f.object));
    const seats = forms.map((f) => f.stands.map((stand) => new Seats(stand)));
    const round = new Float64Array(all.length).fill(Number.NaN);
    const seat = new Int32Array(all.length).fill(-1);
    const planted = new Map<number, { s: number; y: number; height: number; region: number }>();

    const fell = (i: number): void => {
      const at = seat[i]!;
      if (at < 0) return;
      const { owner, stand } = seats[all[i]!.form]![all[i]!.kind]!;
      const last = owner.pop()!;
      if (last !== i) {
        stand.move(owner.length, at);
        owner[at] = last;
        seat[last] = at;
      }
      stand.show(owner.length);
      seat[i] = -1;
      planted.delete(i);
      if (i < shaded) shadows.place(i, 0, 0, 0, 0, 0);
    };
    const shade = (i: number): void => {
      if (i >= shaded) return;
      const o = planted.get(i)!;
      below = o.region;
      const lamp = line.u.lamp.value;
      const heading = Math.atan2(-lamp.x, -lamp.z);
      const s = o.s + Math.sin(heading) * 0.42 * o.height;
      const a = all[i]!.a - Math.cos(heading) * 0.42 * o.height;
      shadows.place(i, s - origin, value(groundHeight(num(s), num(a), num(below), line.read)), -a, heading, 1, 0, o.height);
    };
    const place = (i: number): CopyPlace => {
      const t = all[i]!;
      const o = planted.get(i)!;
      return { x: o.s - origin, y: o.y, z: -t.a, scale: o.height, yaw: t.yaw, chance: t.blur };
    };
    const plant = (i: number, turn: number): void => {
      fell(i);
      round[i] = turn;
      const t = all[i]!;
      const s = (turn + t.home) * t.stretch;
      const x = s - line.journey.distance;
      const region = regionAtNumber(x, t.a + VIEW, line.journey.from, line.frontsInView);
      const grown = growth(t, s, region, p, line.read);
      if (!grown || line.settlements?.slots.some((o) => o && cleared(o.what, s - o.s, t.a))) return;
      const { owner, stand } = seats[t.form]![t.kind]!;
      planted.set(i, { s, region, ...grown });
      seat[i] = owner.length;
      owner.push(i);
      stand.set(seat[i]!, place(i));
      stand.show(owner.length);
      shade(i);
    };
    /** Plants what has come round, at most `most` of them. */
    const tend = (most: number): void => {
      const { distance } = line.journey;
      let left = most;
      for (let i = 0; i < all.length && left > 0; i++) {
        const t = all[i]!;
        const turn = Math.floor(distance / t.stretch - t.home + 0.5);
        if (turn === round[i] || (turn + t.home) * t.stretch - distance > reachOf(t.a)) continue;
        plant(i, turn);
        left--;
      }
    };
    let changes = -1;
    let towns = -1;
    const sight = inSight(line, group);
    return {
      object: group,
      reactive: {},
      update(frame) {
        tick(line, frame);
        // All of it when the world is first seen; after that a few that come round, and when the tunnel has led somewhere else everything anew, over some frames of the dark.
        const first = changes < 0;
        if (changes !== line.changes) {
          changes = line.changes;
          for (let i = 0; i < all.length; i++) fell(i);
          round.fill(Number.NaN);
        }
        tend(first ? Infinity : 1000);
        const { settlements } = line;
        if (settlements && settlements.version !== towns) {
          towns = settlements.version;
          for (const [i, o] of planted) if (settlements.slots.some((v) => v && cleared(v.what, o.s - v.s, all[i]!.a))) fell(i);
        }
        if (Math.abs(line.journey.distance - origin) > 2 * PERIOD) {
          origin = line.journey.distance;
          for (const i of planted.keys()) {
            seats[all[i]!.form]![all[i]!.kind]!.stand.set(seat[i]!, place(i));
            shade(i);
          }
        }
        shift.value = origin - line.journey.distance;
        shadows.object.position.x = shift.value;
        sight.look();
      },
      setPresence(v) {
        for (const f of forms) f.setPresence(v);
        shadows.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        for (const f of forms) f.dispose();
        shadows.dispose();
        kinds.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
