import { BackSide, ClampToEdgeWrapping, Color, LinearFilter, Mesh, MeshBasicNodeMaterial, NearestFilter, NoColorSpace, RepeatWrapping, SphereGeometry, TextureLoader, Vector3, type Node, type Texture } from 'three/webgpu';
import { abs, atan, cameraPosition, clamp, cos, dot, exp, float, floor, fract, int, ivec2, length, max, min, mix, normalize, positionWorld, sin, smoothstep, sqrt, step, texture, textureLoad, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { EnvironmentContext } from '../../../sdk/types';
import { bakedNoise } from '../../shaders/bakedNoise';
import { noBloom } from '../../shaders/uniforms';

/**
 * Real land, seen from one place on earth (SDK 1.12). `scripts/build-relief.ts` follows every line of
 * sight over the survey's heights and writes down what the ground is like where it meets it: its
 * slope, what stands before the sun and the moon, how open it lies, how far away it is. These helpers
 * read that back in a shader, so that a level can light the land live: the first sun on the summits, the
 * shadow that climbs down a face, clouds that draw over a valley, a lake that has all of it a second time.
 *
 * There is no picture of the place in it and no colour: what is rock, snow and forest follows from
 * height, slope and hollows, as it does out there.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;
const f = (n: unknown): F => n as F;
const v3 = (n: unknown): V3 => n as V3;

/** What the build script writes beside its pictures (`textures/relief.json`). */
export interface ReliefFacts {
  /** Height of the viewer's eye and of the lake, metres above the sea. */
  readonly eye: number;
  readonly water: number | null;
  /** Degrees to each side of straight ahead that get `share` of the pictures' width. */
  readonly front: number;
  readonly share: number;
  /** The rises (height over distance) the pictures go from and to. */
  readonly from: number;
  readonly to: number;
  readonly stands: readonly number[];
  readonly reach: readonly number[];
  /** Degrees to the right of straight ahead where the sun and the moon stand. */
  readonly sun: number;
  readonly moon: number;
  /** How much wider the view is than the eye's own (1 = as the eye sees it). */
  readonly lens?: number;
}

/** What is seen in one direction. */
export interface ReliefPoint {
  /** 0 the sky .. 1 land or water, soft along the ridges. */
  readonly seen: F;
  /** 1 on a lake. */
  readonly wet: F;
  /** Its slope, in the level's own axes (x right, y up, z towards the viewer). */
  readonly normal: V3;
  /** Metres to it, and its height above the sea. */
  readonly far: F;
  readonly high: F;
  /** Where it is, in metres from the viewer's eye, in the level's axes. */
  readonly at: V3;
  /** How high (degrees) the land stands before the sun and before the moon there: it is lit once the light stands higher. */
  readonly beforeSun: F;
  readonly beforeMoon: F;
  /** Share of the sky that is open to it. */
  readonly open: F;
  /** -1 on a rib .. 1 in a gully. */
  readonly hollow: F;
}

export interface Relief {
  readonly facts: ReliefFacts;
  /** Reads the land in a direction (level axes, one unit long). For use in a fragment shader. */
  at(dir: V3): ReliefPoint;
  dispose(): void;
}

const ROUND = 2 * 6_371_000 * 1.15;

/** Loads the pictures of a relief: `${files}-shape.webp`, `-light.webp` and `-place.webp` in the level's folder. */
export async function loadRelief(ctx: EnvironmentContext, facts: ReliefFacts, files = 'textures/relief'): Promise<Relief> {
  const load = async (name: string, exact: boolean): Promise<Texture> => {
    const src = `${files}-${name}.webp`;
    const url = ctx.assets.url(src);
    if (!url) throw new Error(`${src} is missing: node scripts/build-relief.ts ${ctx.stageId}`);
    const t = await new TextureLoader().loadAsync(url);
    // Numbers, not colours; the first row is the top.
    t.colorSpace = NoColorSpace;
    t.flipY = false;
    t.generateMipmaps = false;
    t.wrapS = RepeatWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.magFilter = t.minFilter = exact ? NearestFilter : LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const [shape, light, place] = await Promise.all([load('shape', false), load('light', false), load('place', true)]);
  const image = place.image as { width: number; height: number };
  const [W, H] = [image.width, image.height];
  const { front, share, from, to, stands, reach } = facts;
  const lens = facts.lens ?? 1;
  const logs = Math.log(reach[1]! / reach[0]!);

  /** Where a direction lies in the pictures. */
  const spot = (dir: V3): { uv: V2; rise: F } => {
    const flat = f(max(length(dir.xz), 1e-4));
    const rise = f(dir.y.div(flat));
    const degrees = f(atan(dir.x, dir.z.negate()).mul(180 / Math.PI));
    const side = abs(degrees);
    const out = side.lessThan(front).select(side.mul(share / front), side.sub(front).mul((1 - share) / (180 - front)).add(share));
    return { uv: vec2(out.mul(degrees.lessThan(0).select(-0.5, 0.5)).add(0.5), float(to).sub(rise).div(to - from)) as unknown as V2, rise };
  };
  /** The two bytes of the distance at a point of the picture, as the share of its logarithm. */
  const deep = (x: F, y: F): F => {
    const t = textureLoad(place, ivec2(int(fract(x.div(W)).mul(W)), int(clamp(y, 0, H - 1)))) as unknown as V4;
    return f(t.x.mul(255 * 256).add(t.y.mul(255)).div(65535));
  };

  return {
    facts,
    at(dir) {
      const { uv, rise: shown } = spot(dir);
      const rise = f(shown.mul(lens));
      const inside = step(uv.y, 1).mul(step(0, uv.y));
      // The edge of a ridge, over two points of the picture instead of one: it has no steps.
      const cover = (x: number, y: number): F => (texture(shape, uv.add(vec2(x / W, y / H))).level(float(0)) as unknown as V4).z;
      const edge = f(cover(0.55, 0.3).add(cover(-0.55, -0.3)).add(cover(0.3, -0.55)).add(cover(-0.3, 0.55)).div(4));
      // Between four points the distance runs evenly, except across a ridge, where the nearest one counts.
      const g = uv.mul(vec2(W, H)).sub(0.5);
      const o = floor(g);
      const w = fract(g);
      const [a, b, c, d] = [deep(f(o.x), f(o.y)), deep(f(o.x.add(1)), f(o.y)), deep(f(o.x), f(o.y.add(1))), deep(f(o.x.add(1)), f(o.y.add(1)))];
      const even = mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
      const own = w.y.lessThan(0.5).select(w.x.lessThan(0.5).select(a, b), w.x.lessThan(0.5).select(c, d));
      const apart = max(max(a, b), max(c, d)).sub(min(min(a, b), min(c, d)));
      const whole = f(step(apart, 0.012));
      const far = f(exp(mix(own, even, whole).mul(logs)).mul(reach[0]!));
      // The same for all else that is known of it: a slope half of a near ridge and half of a far one is neither.
      const spotAt = vec2(mix(o.x.add(w.x.greaterThan(0.5).select(1, 0)).add(0.5).div(W), uv.x, whole), mix(o.y.add(w.y.greaterThan(0.5).select(1, 0)).add(0.5).div(H), uv.y, whole));
      const s = texture(shape, spotAt).level(float(0)) as unknown as V4;
      const l = texture(light, spotAt).level(float(0)) as unknown as V4;
      const p = texture(place, spotAt).level(float(0)) as unknown as V4;
      const nx = s.x.mul(2).sub(1);
      const nz = s.y.mul(2).sub(1);
      const flat = max(length(dir.xz), 1e-4);
      const way = v3(vec3(dir.x.div(flat), rise, dir.z.div(flat)));
      const stand = (v: F): F => f(v.mul(stands[1]! - stands[0]!).add(stands[0]!));
      return {
        seen: f(min(edge.mul(2), 1).mul(inside)),
        wet: f(clamp(s.z.mul(2).sub(1.02), 0, 1).mul(inside)),
        normal: v3(normalize(vec3(nx, sqrt(max(float(1).sub(nx.mul(nx)).sub(nz.mul(nz)), 1e-3)), nz))),
        far,
        high: f(rise.mul(far).add(far.mul(far).div(ROUND)).add(facts.eye)),
        at: v3(way.mul(far)),
        beforeSun: stand(f(l.x)),
        beforeMoon: stand(f(l.y)),
        open: f(l.z),
        hollow: f(p.z.mul(2).sub(1.004)),
      };
    },
    dispose() {
      shape.dispose();
      light.dispose();
      place.dispose();
    },
  };
}

// ---- What lies on the land

export interface LandCover {
  /** Bare rock in the light and where it is wet or broken; what lies at its foot. */
  readonly rock: V3;
  readonly rockDark: V3;
  readonly scree: V3;
  readonly snow: V3;
  /** Forest where the sun gets in and deep inside, and the meadows between. */
  readonly wood: V3;
  readonly woodDark: V3;
  readonly meadow: V3;
  /** Metres above the sea where snow begins to stay and where the forest ends, and how many metres that takes. */
  readonly snowline: F;
  readonly snowSoft: number;
  readonly woodline: F;
  readonly woodSoft: number;
}

export interface Covered {
  readonly albedo: V3;
  readonly normal: V3;
  readonly snow: F;
  readonly wood: F;
}

/** Noise in metres: about -1..1, `scale` metres from one swell to the next; gone where a pixel is too large for it. */
export const landNoise = (p: ReliefPoint, scale: number, seed = 0): F =>
  f(bakedNoise(v3(p.at.div(scale).add(vec3(seed * 1.7, seed * 0.9, seed * 2.3)))).mul(smoothstep(900, 220, p.far.div(scale))));

/** What grows and lies at a point: rock on what is steep, snow where it is high and hollow, forest below its line, meadows between. */
export function landCover(p: ReliefPoint, c: LandCover): Covered {
  const n1 = landNoise(p, 760, 1);
  const n2 = landNoise(p, 190, 2);
  const n3 = landNoise(p, 46, 3);
  const n4 = landNoise(p, 13, 4);
  const rough = f(n1.mul(0.4).add(n2.mul(0.34)).add(n3.mul(0.26)));
  // Small faces and ledges the survey does not know: they break the light on the rock.
  const bump = vec3(n3.mul(0.7).add(n4.mul(0.6)), n4.mul(0.25), landNoise(p, 38, 7).mul(0.7).add(landNoise(p, 11, 8).mul(0.6)));
  const steep = f(p.normal.y.oneMinus());
  const hold = f(
    p.high
      .sub(c.snowline)
      .div(c.snowSoft)
      .add(p.hollow.mul(1.5))
      .add(rough.mul(0.75))
      .sub(steep.sub(0.3).mul(3.4).max(-0.35)),
  );
  const snow = f(smoothstep(-0.12, 0.34, hold));
  const trees = f(
    c.woodline
      .sub(p.high)
      .div(c.woodSoft)
      .add(rough.mul(0.8))
      .sub(steep.sub(0.24).mul(5).max(-0.3))
      .sub(p.hollow.abs().mul(0.5)),
  );
  const wood = f(smoothstep(-0.3, 0.2, trees).mul(snow.mul(0.85).oneMinus()));
  const green = f(smoothstep(-1.1, -0.2, trees).mul(smoothstep(0.42, 0.24, steep)));
  // Rock has bands: darker where water runs over it, and layers that lie across the whole face.
  const band = f(bakedNoise(v3(vec3(p.at.x.div(2600), p.high.div(85).add(n1.mul(1.4)), p.at.z.div(2600)))));
  let albedo: V3 = v3(mix(c.rock, c.rockDark, smoothstep(-0.35, 0.65, band.mul(0.6).add(n2.mul(0.5)).add(p.hollow.mul(0.55)))));
  albedo = v3(mix(albedo, c.scree, smoothstep(0.42, 0.22, steep).mul(0.8)));
  albedo = v3(mix(albedo, c.meadow, green.mul(0.9)));
  // A forest is a rough thing: crowns in the light, dark between them.
  albedo = v3(mix(albedo, mix(c.woodDark, c.wood, smoothstep(-0.3, 0.5, n4.mul(0.8).add(n3.mul(0.4)))), wood));
  albedo = v3(mix(albedo, c.snow, snow));
  const broken = mix(float(0.42), float(0.1), max(snow, wood.mul(0.3)));
  return { albedo, normal: v3(normalize(p.normal.add(bump.mul(broken)))), snow, wood };
}

export interface LandLight {
  /** Towards the light (level axes) and how high it stands, in degrees. */
  readonly toward: V3;
  readonly degrees: F;
  readonly color: V3;
}

/** Whether a light that stands `degrees` high has come over the land before a point: soft over the width of the sun. */
export const overTheLand = (degrees: F, before: F): F => f(smoothstep(-0.32, 0.38, degrees.sub(before)));

/** A body of haze that thins out with the height over `base` (metres): what is left of the light after `far` metres through it. */
export function throughHaze(p: { readonly far: F; readonly high: F }, eye: number, base: number, thick: F, scale: number): F {
  const a = f(max(float(eye).sub(base), 0).div(scale));
  const b = f(max(p.high.sub(base), 0).div(scale));
  const gone = b.sub(a);
  // The mean of exp(-h) between the two heights; for a level line of sight, its value there.
  const mean = abs(gone).lessThan(0.02).select(exp(a.negate()), exp(a.negate()).sub(exp(b.negate())).div(abs(gone).lessThan(0.02).select(float(1), gone)));
  return f(exp(p.far.mul(1e-3).mul(thick).mul(mean).negate()));
}

/** Colours by the hour, as uniforms: `set` turns them to an hour (0 deep night .. 1 full day). */
export interface HourColors<K extends string> {
  readonly color: Readonly<Record<K, V3 & { value: Vector3 }>>;
  set(hour: number): void;
}

/** The colours of a level by the hour: a table of colours at the hours in `at`, each times its `strength` there. */
export function hourColors<K extends string>(table: Readonly<Record<K, readonly string[]>>, at: readonly number[], strength: Partial<Record<K, readonly number[]>> = {}): HourColors<K> {
  const keys = Object.keys(table) as K[];
  const stops = Object.fromEntries(
    keys.map((k) => [
      k,
      table[k].map((hex, i) => {
        const c = new Color(hex);
        const s = strength[k]?.[i] ?? 1;
        return new Vector3(c.r * s, c.g * s, c.b * s);
      }),
    ]),
  ) as Record<K, Vector3[]>;
  const color = Object.fromEntries(keys.map((k) => [k, uniform(new Vector3())])) as unknown as Record<K, V3 & { value: Vector3 }>;
  const set = (day: number): void => {
    const d = Math.min(1, Math.max(0, day));
    let i = 0;
    while (i < at.length - 2 && d > at[i + 1]!) i++;
    const t = Math.min(1, Math.max(0, (d - at[i]!) / (at[i + 1]! - at[i]!)));
    for (const k of keys) color[k].value.lerpVectors(stops[k][i]!, stops[k][i + 1]!, t * t * (3 - 2 * t));
  };
  set(0);
  return { color, set };
}

/** The picture's grade (contrast, then the tone curve) swallows the darkest light: what lies under everything else asks for its colour through this. */
export function asShown(color: V3, contrast = 1.06): V3 {
  const least = clamp(min(color.x, min(color.y, color.z)), 0, 0.04);
  return v3(color.add(sqrt(least).mul(0.4).sub(least)).add(0.18 * (contrast - 1)).div(contrast));
}

/** The way back: the colour that was asked for, out of one that `asShown` has written into a picture (a mirror's). */
export function fromShown(shown: V3, contrast = 1.06): V3 {
  const c = v3(max(shown.mul(contrast).sub(0.18 * (contrast - 1)), 0));
  const least = f(min(c.x, min(c.y, c.z)));
  return v3(c.sub(least.lessThan(0.08).select(least.sub(least.mul(least).mul(6.25)), float(0.04))));
}

export interface LevelCloud {
  /** Metres above the sea between which it lies. */
  readonly base: number;
  readonly top: number;
  /** What a kilometre of it takes away (1 = two thirds), as a node so that it can come and go. */
  readonly thick: F;
  /** Metres from one billow to the next, and how much of it is gaps (-0.5 closed .. 0.5 rags). */
  readonly size: number;
  readonly gaps: number;
  /** Where the wind has carried it (metres). */
  readonly drift: V2;
  /** The lens of the relief it lies over (`ReliefFacts.lens`). */
  readonly lens?: number;
}

/**
 * A layer of cloud or mist that lies level over the land: how much of it is in front of a point (or,
 * with `seen` 0, in front of the sky), 0..1. Ridges stand out of it, and it shows behind the near ones.
 */
export function levelCloud(p: { readonly seen: F; readonly far: F }, dir: V3, eye: number, c: LevelCloud): F {
  const flat = f(max(length(dir.xz), 1e-4));
  const rise = f(dir.y.div(flat).mul(c.lens ?? 1));
  const away = f(rise.abs().max(2e-3));
  const near = f(max(float(c.base - eye).div(away).mul(rise.sign()), 0));
  const end = f(min(max(float(c.top - eye).div(away).mul(rise.sign()), 0), mix(float(14_000), p.far, step(0.5, p.seen))));
  const long = f(max(end.sub(near), 0));
  let sum: F = float(0);
  for (const at of [0.2, 0.55, 0.9]) {
    const d = f(near.add(long.min(1800).mul(at)));
    const q = v3(vec3(dir.x.div(flat).mul(d).add(c.drift.x), rise.mul(d).mul(2.2), dir.z.div(flat).mul(d).add(c.drift.y)).div(c.size));
    sum = f(sum.add(max(bakedNoise(q).add(bakedNoise(v3(q.mul(2.7).add(3.1))).mul(0.45)).sub(c.gaps), 0)));
  }
  return f(exp(long.mul(1e-3).mul(c.thick).mul(sum.mul(0.7)).negate()).oneMinus().mul(smoothstep(14_000, 7000, near)));
}

export interface ReliefDome {
  readonly object: Mesh;
  setPresence(presence: number): void;
  dispose(): void;
}

/** Draws the land of a relief all round the viewer: over the sky and what is in it, behind everything of the level. `shade` gives its light. */
export function reliefDome(relief: Relief, shade: (p: ReliefPoint, dir: V3) => V3, o: { readonly radius?: number; readonly order?: number; readonly eye?: readonly [number, number, number] } = {}): ReliefDome {
  const { from, to } = relief.facts;
  // A band of a sphere, a degree higher and lower than the pictures reach.
  const high = Math.atan(to) + 0.02;
  const low = Math.atan(from) - 0.02;
  const geometry = new SphereGeometry(o.radius ?? 1500, 96, 6, 0, Math.PI * 2, Math.PI / 2 - high, high - low);
  const presence = uniform(1);
  const dir = v3(normalize(positionWorld.sub(cameraPosition)));
  const p = relief.at(dir);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(shade(p, dir).mul(presence), p.seen);
  material.side = BackSide;
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  material.userData.ownNight = true;
  noBloom(material);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...(o.eye ?? [0, 1.5, 31]));
  mesh.frustumCulled = false;
  mesh.renderOrder = o.order ?? -10;
  mesh.name = 'relief';
  return {
    object: mesh,
    setPresence(v) {
      presence.value = v;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** A direction from degrees to the right of straight ahead and degrees up, as a node. */
export const towards = (azimuth: number, degrees: F): V3 => {
  const e = degrees.mul(Math.PI / 180);
  const a = (azimuth * Math.PI) / 180;
  return v3(vec3(cos(e).mul(Math.sin(a)), sin(e), cos(e).mul(-Math.cos(a))));
};

/** The light on a point of the land: sun, moon and sky, with the shadows of the land itself. `shade`: what else takes sunlight (clouds), 1 nothing. */
export function landLit(p: ReliefPoint, cover: Covered, sun: LandLight, moon: LandLight, sky: V3, shade: F = float(1)): V3 {
  const on = (l: LandLight, before: F): V3 => {
    // Snow and forest scatter: light reaches round their edges.
    const wrap = f(cover.snow.mul(0.1).add(cover.wood.mul(0.16)));
    const facing = max(dot(cover.normal, l.toward).add(wrap).div(wrap.add(1)), 0);
    return v3(l.color.mul(facing).mul(overTheLand(l.degrees, before)));
  };
  const above = p.open.mul(cover.normal.y.mul(0.35).add(0.65));
  return v3(cover.albedo.mul(on(sun, p.beforeSun).mul(shade).add(on(moon, p.beforeMoon)).add(sky.mul(above))));
}
