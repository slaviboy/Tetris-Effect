import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NormalBlending, type Texture } from 'three/webgpu';
import { attribute, cross, exp, float, fract, length, max, mix, mrt, normalize, positionGeometry, sin, smoothstep, step, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, z, type ComponentFactory } from '@game/sdk';
import { SPLASHES, airOf, f, releaseAir, sharedPicture, v2, v3, v4, type Air, type F, type V3 } from './air';
import told from './fall.json';
import { calmNode, distant, eyeOf, held, inMirror, lightThere, mirrorShows, seenFrom, shows, skyLight, toWorld, type LightMaps, type Sight } from './nodes';
import { FALL, FAR } from './place';

const schema = z.object({
  /** Strips of water that run down the wall, on a good graphics card; drops that fly beside them; what springs up where they strike the pool; puffs of spray. */
  strips: z.number().int().positive().default(300),
  drops: z.number().int().positive().default(5200),
  splashes: z.number().int().positive().default(2400),
  spray: z.number().int().positive().default(80),
  /** Drops thrown up by whatever dives into the pool, each time. */
  thrown: z.number().int().positive().default(170),
  /** How thick the water is, and its light. */
  thick: z.number().min(0).default(1),
  light: z.number().min(0).default(1),
  mist: z.number().min(0).default(1),
  /** How much of a drop's way one sees at once (seconds). */
  blur: z.number().positive().default(0.045),
});
type Params = z.infer<typeof schema>;

/** Numbers that look like chance, the same every time. */
function chances(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Own = readonly [readonly number[], readonly number[]];
/** A shape that is drawn many times, each time with eight numbers of its own. */
function many(at: readonly number[], spots: readonly number[], index: readonly number[], count: number, of: (k: number, r: () => number) => Own): InstancedBufferGeometry {
  const shape = new InstancedBufferGeometry();
  shape.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3));
  shape.setAttribute('uv', new BufferAttribute(Float32Array.from(spots), 2));
  shape.setIndex([...index]);
  const [a, b] = [new Float32Array(count * 4), new Float32Array(count * 4)];
  const r = chances(4217);
  for (let k = 0; k < count; k++) {
    const [p, q] = of(k, r);
    a.set(p, k * 4);
    b.set(q, k * 4);
  }
  shape.setAttribute('own', new InstancedBufferAttribute(a, 4));
  shape.setAttribute('more', new InstancedBufferAttribute(b, 4));
  shape.instanceCount = count;
  return shape;
}
/** A small upright card for every drop or puff. */
const cards = (count: number, of: (k: number, r: () => number) => Own): InstancedBufferGeometry => many([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3], count, of);
/** A long strip for every thread of water: x to either side, y from the edge (0) to the pool (1). */
function strips(count: number, pieces: number, of: (k: number, r: () => number) => Own): InstancedBufferGeometry {
  const [at, spots, index]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= pieces; i++) {
    at.push(-1, i / pieces, 0, 1, i / pieces, 0);
    spots.push(0, i / pieces, 1, i / pieces);
    if (i < pieces) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return many(at, spots, index, count, of);
}

/** Where a drop on one of the ways is after so many seconds (metres of the site: right, over the water, ahead). For a vertex shader. */
function onItsWay(ways: Texture, way: F, seconds: F): V3 {
  const across = f(seconds.div(FALL.every).clamp(0, FALL.places - 1).add(0.5).div(FALL.places));
  const row = f(way.add(0.5).div(FALL.ways * 2));
  const taken = (v: F): V3 => v3(v4(texture(ways, vec2(across, v)).level(float(0))).rgb);
  const at = v3(taken(row).mul(65280 / 65535).add(taken(f(row.add(0.5))).mul(255 / 65535)));
  return v3(at.mul(vec3(...FALL.size)).add(vec3(...FALL.from)));
}

interface Maps extends LightMaps {
  readonly ways: Texture;
  /** How far away things are, as the viewer sees them and as the pool mirrors them. */
  readonly far: Texture;
  readonly mirror: Texture;
}
interface Uniforms {
  readonly light: F;
  readonly mist: F;
  readonly thick: F;
  readonly presence: F;
}
const own = (): { readonly a: ReturnType<typeof v4>; readonly b: ReturnType<typeof v4> } => ({ a: v4(attribute<'vec4'>('own', 'vec4')), b: v4(attribute<'vec4'>('more', 'vec4')) });

/** What all water in the air has in common: where it stands, what hides it, its colour in the distance, how it is laid over the picture. */
function water(air: Air, u: Uniforms, maps: Maps, sight: Sight, name: string, o: { readonly at: V3; readonly middle: V3; readonly color: V3; readonly alpha: F; readonly slack?: number }): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.name = sight === 'pool' ? `${name} in the pool` : name;
  material.side = DoubleSide;
  if (sight === 'pool') material.vertexNode = inMirror(o.at);
  else material.positionNode = toWorld(seenFrom(o.at));
  // The edge it comes over, a mask, a rock at the shore may stand before it.
  const free = f(varying(sight === 'pool' ? mirrorShows(maps.mirror, o.middle, o.slack ?? 0.5) : shows(maps.far, FAR, seenFrom(o.middle), o.slack ?? 0.5)));
  const eyeward = v3(varying(seenFrom(o.middle)));
  const metres = f(length(eyeward));
  const dir = v3(eyeward.div(metres));
  const color = distant(air, held(v3(o.color.mul(u.light)), 0.6, 0.34), dir, metres);
  const alpha = f(o.alpha.mul(free).mul(u.presence));
  if (sight === 'pool') material.colorNode = vec4(color, 1);
  else {
    material.colorNode = vec4(asShown(v3(color.mul(calmNode(air, dir))), 1.05).mul(u.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
  }
  material.opacityNode = alpha;
  material.transparent = true;
  material.depthWrite = false;
  material.depthTest = false;
  material.blending = NormalBlending;
  material.fog = false;
  material.userData.ownNight = true;
  return material;
}

/** More comes at one moment and less at the next, here and there along the edge: how much, 0.. about 1.3. `born`: when this water came over the edge. */
const gushes = (air: Air, way: F, born: F): F =>
  f(bakedNoise(v3(vec3(way.mul(0.016), born.mul(0.9), 2.7))).mul(0.42).add(bakedNoise(v3(vec3(way.mul(0.06), born.mul(2.1), 8.1))).mul(0.3)).mul(air.u.pour.sub(1).mul(0.3).add(1)).add(0.62).add(air.u.pour.sub(1).mul(0.17)));

/**
 * The body of the fall: strips that each follow one of the ways worked out over the real stones. What is drawn on a strip goes by
 * the time at which that water came over the edge, so it falls as water does: slow over the edge, stretched where it is fast, and
 * the longer it falls the more it tears.
 */
function stripMaterial(air: Air, u: Uniforms, maps: Maps, sight: Sight): MeshBasicNodeMaterial {
  const { a, b } = own();
  const now = f(air.u.time);
  const corner = v3(positionGeometry);
  // a: the way, how long it is (seconds), half the strip's width (metres), chance.
  const [way, life] = [f(a.x), f(a.y)];
  const t = f(corner.y.mul(life));
  const here = onItsWay(maps.ways, way, t);
  const run = v3(onItsWay(maps.ways, way, f(t.add(0.05).min(life))).sub(onItsWay(maps.ways, way, f(t.sub(0.05).max(0)))));
  const along = v3(normalize(run.add(vec3(0, -0.04, -0.012))));
  const side = v3(normalize(cross(along, normalize(eyeOf(sight).sub(here)))));
  const gone = f(corner.y);
  const half = f(a.z.mul(mix(float(0.75), float(1.55), gone)));
  const sway = f(bakedNoise(v3(vec3(way.mul(0.05), t.mul(0.8).sub(now.mul(0.6)), a.w.mul(9)))).mul(0.08).mul(smoothstep(0.1, 0.7, gone)));
  const at = v3(here.add(side.mul(corner.x.mul(half).add(sway))));
  const gush = f(varying(gushes(air, way, f(now.sub(t)))));
  const light = v3(varying(lightThere(air, maps, seenFrom(here))));

  const [across, seconds, down] = [f(varying(corner.x)), f(varying(t)), f(varying(gone))];
  const metres = f(varying(corner.x.mul(half)));
  const born = f(now.sub(seconds));
  const seed = f(varying(a.w.mul(31)));
  const thread = (m: F): F => f(bakedNoise(v3(vec3(m.div(0.105).add(seed), born.mul(5.2), seed))).mul(0.62).add(bakedNoise(v3(vec3(m.div(0.043).add(seed), born.mul(11), seed.add(4)))).mul(0.42)));
  const threads = thread(metres);
  // Threads are round: one side of each is in the light.
  const round = f(thread(f(metres.add(0.011))).sub(threads).mul(2.6).clamp(-0.5, 0.5));
  const torn = f(mix(float(-0.72), float(0.06), smoothstep(0, 0.8, down)).sub(gush.sub(0.62).mul(1.1)));
  const body = f(smoothstep(0, 0.62, threads.sub(torn)));
  const ends = f(smoothstep(0, 0.07, down).mul(smoothstep(0, 0.045, down.oneMinus())));
  const edge = f(smoothstep(0, 0.62, across.abs().oneMinus()));
  // Thin water at the edge is clear and dark, torn water is white; and where little comes down, one sees the shade between the strands.
  const white = f(smoothstep(0.02, 0.45, down).mul(0.34).add(threads.mul(0.62)).add(0.3));
  const strand = f(smoothstep(0.3, 1.05, gush).mul(0.5).add(0.5));
  const color = v3(mix(vec3(0.27, 0.46, 0.55), vec3(0.9, 0.97, 1.04), white.mul(strand).clamp(0, 1)).mul(light).mul(round.add(0.92)));
  const share = f(varying(b.x.mul(0.45).add(0.55)));
  return water(air, u, maps, sight, 'fall', { at, middle: here, color, alpha: f(body.mul(edge).mul(ends).mul(share).mul(u.thick).mul(0.27).min(1)) });
}

/** Drops that have left the water and fly beside it on ways like its own. */
function dropMaterial(air: Air, p: Params, u: Uniforms, maps: Maps): MeshBasicNodeMaterial {
  const { a, b } = own();
  const now = f(air.u.time);
  // a: the way, how long it is, where on it this drop is at the beginning, chance; b: to the side, size, chance, chance.
  const life = f(a.y);
  const round = f(life.add(b.w.mul(0.35)));
  const turns = f(now.div(round).add(a.z));
  const age = f(fract(turns).mul(round));
  const turn = f(turns.floor());
  const here = onItsWay(maps.ways, f(a.x), age);
  const before = onItsWay(maps.ways, f(a.x), f(age.sub(p.blur).max(0)));
  // Not two drops go exactly the same way, and the further they fall the further they are apart.
  const stray = f(age.mul(0.09).add(0.05));
  const aside = v3(vec3(bakedNoise(v3(vec3(b.x.mul(7), age.mul(1.3), turn.mul(0.37)))), bakedNoise(v3(vec3(b.x.mul(7).add(3), age.mul(1.3), turn.mul(0.37)))).mul(0.4), 0).mul(stray.mul(2.4)).add(vec3(b.x.sub(0.5).mul(0.2), 0, b.z.mul(-0.12))));
  const [head, tail] = [v3(here.add(aside)), v3(before.add(aside))];
  const shown = f(smoothstep(0.08, 0.3, age).mul(smoothstep(0, 0.08, life.sub(age))).mul(step(age, life)).mul(step(b.z.mul(0.9).add(0.25), gushes(air, f(a.x), f(now.sub(age))))));
  const light = v3(varying(lightThere(air, maps, seenFrom(here))));
  return flying(air, u, maps, 'drops', { head, tail, half: f(b.y.mul(b.y).mul(0.016).add(0.009)), shown, light, thin: 0.62 });
}

/** What springs up where the fall strikes the pool. */
function splashMaterial(air: Air, p: Params, u: Uniforms, maps: Maps): MeshBasicNodeMaterial {
  const { a, b } = own();
  const now = f(air.u.time);
  // a: the way it came, how long that is, when it springs, how far up (metres a second); b: to the side, towards the viewer, size, chance.
  const up = f(a.w.mul(mix(float(0.8), float(1.15), f(air.u.pour.sub(0.6).clamp(0, 1)))));
  const round = f(up.mul(2 / 9.81).add(b.w.mul(0.12).add(0.03)));
  const turns = f(now.div(round).add(a.z));
  const age = f(fract(turns).mul(round));
  const foot = onItsWay(maps.ways, f(a.x), f(a.y));
  const from = v3(foot.add(vec3(bakedNoise(v3(vec3(b.w.mul(19), turns.floor().mul(0.73), 1.7))).mul(0.42), 0, bakedNoise(v3(vec3(b.w.mul(19), turns.floor().mul(0.73), 6.1))).mul(0.3).sub(0.12))));
  const at = (s: F): V3 => v3(from.add(vec3(b.x.mul(s), up.mul(s).sub(s.mul(s).mul(9.81 / 2)), b.y.mul(s).negate())));
  const [head, tail] = [at(age), at(f(age.sub(p.blur).max(0)))];
  const shown = f(smoothstep(0, 0.03, age).mul(step(0, head.y)).mul(step(b.w.mul(0.8), gushes(air, f(a.x), f(now.sub(a.y))))));
  const light = v3(varying(lightThere(air, maps, seenFrom(foot))));
  return flying(air, u, maps, 'splashes', { head, tail, half: f(b.z.mul(b.z).mul(0.016).add(0.007)), shown, light, thin: 0.5 });
}

/** What flies up where something strikes the pool: a crown of drops, and a few that go straight up. */
function thrownMaterial(air: Air, p: Params, u: Uniforms, maps: Maps): MeshBasicNodeMaterial {
  const { a, b } = own();
  // a: which of the splashes, chance for its way out, its way up, its size; b: which way out (a circle), chance.
  const one = v4(air.splashes.element(a.x.toInt()));
  const age = f(f(air.u.time).sub(one.z).sub(b.z.mul(0.05)));
  const strong = f(one.w);
  const up = f(a.z.mul(a.z).mul(2.6).add(0.9).mul(strong.mul(0.6).add(0.45)));
  const out = f(a.y.mul(0.95).add(0.12).mul(strong.mul(0.6).add(0.4)));
  const at = (s: F): V3 => v3(vec3(one.x.add(b.x.mul(out.mul(s).add(0.06))), up.mul(s).sub(s.mul(s).mul(9.81 / 2)), one.y.add(b.y.mul(out.mul(s).add(0.06)))));
  const [head, tail] = [at(f(age.max(0))), at(f(age.sub(p.blur).max(0)))];
  const shown = f(step(0, age).mul(step(0, head.y)).mul(step(1e-3, strong)));
  const light = v3(varying(lightThere(air, maps, seenFrom(v3(vec3(one.x, 0.2, one.y))))));
  return flying(air, u, maps, 'thrown drops', { head, tail, half: f(a.w.mul(a.w).mul(0.013).add(0.0045).mul(strong.mul(0.5).add(0.5))), shown, light, thin: 0.75 });
}

/** A drop in the air: as long as the way it goes while the eye looks, and thinner for it. */
function flying(air: Air, u: Uniforms, maps: Maps, name: string, o: { readonly head: V3; readonly tail: V3; readonly half: F; readonly shown: F; readonly light: V3; readonly thin: number }): MeshBasicNodeMaterial {
  const corner = v3(positionGeometry);
  const run = v3(o.head.sub(o.tail));
  const long = f(length(run).max(1e-3));
  const along = v3(run.add(vec3(0, -1e-4, 0)).div(long));
  const side = v3(normalize(cross(along, normalize(eyeOf('air').sub(o.head))).add(vec3(1e-4, 0, 0))));
  const at = v3(mix(o.tail, o.head, corner.y.mul(0.5).add(0.5)).add(side.mul(corner.x.mul(o.half))).add(along.mul(corner.y.mul(o.half))));
  const q = v2(uv().mul(2).sub(1));
  const soft = f(smoothstep(0, 1, q.x.mul(q.x).oneMinus()).mul(smoothstep(0, 0.8, q.y.mul(q.y).oneMinus())));
  const thin = f(varying(o.shown.mul(mix(float(o.thin), float(o.thin * 0.5), smoothstep(0.03, 0.26, long)))));
  // A drop that is hidden is no larger than nothing.
  return water(air, u, maps, 'air', name, { at: v3(mix(o.head, at, step(0.001, o.shown))), middle: o.head, color: v3(vec3(0.93, 0.98, 1).mul(o.light).mul(1.12)), alpha: f(thin.mul(soft)), slack: 0.8 });
}

/** Fine spray that rises over the foot of the fall and drifts out over the pool, towards the viewer. */
function sprayMaterial(air: Air, u: Uniforms, maps: Maps, sight: Sight): MeshBasicNodeMaterial {
  const { a, b } = own();
  const now = f(air.u.time);
  // a: to the side, away from the wall, where in its life, chance; b: size, how high it gets, chance, chance.
  const life = f(b.z.mul(2.8).add(3.4));
  const age = f(fract(now.div(life).add(a.z)));
  const spread = f(age.pow(0.7));
  const out = f(spread.mul(a.y.mul(4).add(0.6)).add(a.y.mul(0.5)).add(0.3));
  // It drifts along the line of sight and a little to the left, so that it stays before the fall.
  const middle = v3(vec3(a.x.mul(told.foot.wide).mul(spread.mul(0.8).add(0.9)).add(told.foot.x).sub(out.mul(0.5)).add(sin(now.mul(0.4).add(a.w.mul(9))).mul(0.2)), spread.mul(b.y.mul(b.y).mul(2.6).add(0.35)).add(0.05), float(told.foot.z).sub(out)));
  const size = f(b.x.mul(0.6).add(0.4).mul(spread.mul(1.9).add(0.4)));
  const toEye = v3(normalize(eyeOf(sight).sub(middle)));
  const right = v3(normalize(cross(vec3(0, 1, 0), toEye)));
  const corner = v3(positionGeometry);
  const q = v2(uv().mul(2).sub(1));
  const wisp = f(bakedNoise(v3(vec3(q.mul(1.1).add(varying(a.w.mul(17))), now.mul(0.2).add(varying(b.w.mul(5)))))).mul(0.6).add(bakedNoise(v3(vec3(q.mul(2.7).add(varying(b.w.mul(11))), now.mul(0.33)))).mul(0.32)).add(0.62));
  const round = f(exp(q.dot(q).mul(-2.6)).sub(0.074).max(0));
  const fades = f(varying(smoothstep(0, 0.16, age).mul(smoothstep(0, 0.6, age.oneMinus()))));
  const light = v3(varying(lightThere(air, maps, seenFrom(middle))));
  const dir = v3(normalize(varying(seenFrom(middle))));
  // What the sun shines through from behind glows.
  const through = f(max(dir.dot(air.u.sun), 0).pow(6).mul(air.u.gate.add(air.u.morning.mul(0.6))));
  const color = v3(vec3(0.88, 0.95, 1).mul(light.add(v3(air.u.color.key).mul(through.mul(0.5)))).mul(1.05).add(skyLight(air, dir).mul(0.05)));
  return water(air, u, maps, sight, 'spray', { at: v3(middle.add(right.mul(corner.x.mul(size))).add(vec3(0, corner.y.mul(size).mul(0.8), 0))), middle, color, alpha: f(round.mul(wisp.max(0)).mul(fades).mul(u.mist).mul(air.u.pour.mul(0.4).add(0.6)).mul(0.13).min(0.5)), slack: 3 });
}

/** The stream that comes through the gate and runs down over the carved wall into the pool. */
export const fallLayer: ComponentFactory<Params> = {
  type: 'kingdomFall',
  version: 1,
  description: 'The stream that falls over the carved wall: strips of water and drops on ways worked out over the real stones, what springs up where it strikes the pool, its spray, and all of it mirrored. It swells when lines are cleared.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const turned = { light: floatUniform(p.light), mist: floatUniform(p.mist), thick: floatUniform(p.thick), presence: floatUniform(1) };
    const [ways, open, sun, hanging, far, mirror] = await Promise.all([
      sharedPicture(ctx, air, 'fall', { plain: true }),
      sharedPicture(ctx, air, 'far-open'),
      sharedPicture(ctx, air, 'far-sun'),
      sharedPicture(ctx, air, 'air', { plain: true }),
      sharedPicture(ctx, air, 'far-place', { plain: true }),
      sharedPicture(ctx, air, 'mirror-place', { plain: true }),
    ]);
    const share = ctx.quality.detail === 'low' ? 0.4 : ctx.quality.detail === 'medium' ? 0.7 : 1;
    const count = (n: number, least: number): number => Math.max(least, Math.round(n * share));
    const { lives, stream } = told;
    const [first, last] = [stream[0]!, stream[1]!];
    const inStream = (r: number): number => Math.min(last, first + Math.floor(r * (last - first + 1)));
    const every = (k: number, n: number, r: number): number => Math.min(lives.length - 1, Math.floor(((k + r) / n) * lives.length));
    const threads = count(p.strips, 60);
    // Every fifth thread takes any of the ways, those beside the stream as well; thin ones go beside it.
    const body = strips(threads, ctx.quality.detail === 'low' ? 30 : 56, (k, r) => {
      const way = k % 5 === 0 ? every(k, threads, r()) : inStream((k + r()) / threads);
      const beside = way < first || way > last;
      return [[way, lives[way]!, beside ? 0.05 + 0.04 * r() : 0.1 + 0.13 * r(), r()], [r(), r(), r(), r()]];
    });
    const n = count(p.drops, 200);
    const drops = cards(n, (k, r) => {
      const way = every(k, n, r());
      return [[way, lives[way]!, r(), r()], [r(), r(), r(), r()]];
    });
    const springs = cards(count(p.splashes, 100), (_, r) => {
      const way = inStream(r());
      const strong = r();
      return [[way, lives[way]!, r(), 0.7 + 2.1 * strong * strong], [(r() + r() - 1) * 1.5, r() * 1.4 - 0.2, r(), r()]];
    });
    const puffs = cards(count(p.spray, 16), (_, r) => [[(r() + r() - 1) * 1.1, r(), r(), r()], [r(), r(), r(), r()]]);
    const crown = cards(SPLASHES * count(p.thrown, 24), (k, r) => {
      const round = r() * Math.PI * 2;
      return [[k % SPLASHES, r(), r(), r()], [Math.cos(round), Math.sin(round), r(), r()]];
    });
    const shapes = [body, drops, springs, puffs, crown];
    const group = new Group();
    group.name = 'fall';
    const made: Mesh[] = [];
    const add = (shape: InstancedBufferGeometry, material: MeshBasicNodeMaterial, order: number, to: { add(o: Mesh): unknown }): void => {
      const mesh = new Mesh(shape, material);
      mesh.name = `${material.name}:particles`;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      to.add(mesh);
      made.push(mesh);
    };
    const maps: Maps = { ways, open, sun, hanging, far, mirror };
    const nodes: Uniforms = { light: f(turned.light), mist: f(turned.mist), thick: f(turned.thick), presence: f(turned.presence) };
    // Over the pool and before what stands near by; and once more for the pool's mirror.
    add(body, stripMaterial(air, nodes, maps, 'air'), -25, group);
    add(drops, dropMaterial(air, p, nodes, maps), -24, group);
    add(springs, splashMaterial(air, p, nodes, maps), -24, group);
    add(puffs, sprayMaterial(air, nodes, maps, 'air'), -23, group);
    add(crown, thrownMaterial(air, p, nodes, maps), -14, group);
    const thrown = made[made.length - 1]!;
    if (ctx.quality.detail !== 'low') {
      add(body, stripMaterial(air, nodes, maps, 'pool'), 1, air.mirrored);
      add(puffs, sprayMaterial(air, nodes, maps, 'pool'), 2, air.mirrored);
    }
    return {
      object: group,
      reactive: { light: turned.light, mist: turned.mist, thick: turned.thick },
      update() {
        const now = air.u.time.value;
        thrown.visible = air.splashValues.some((s) => now - s.z < 1.4);
      },
      setPresence(v) {
        turned.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const mesh of made) {
          mesh.removeFromParent();
          (mesh.material as MeshBasicNodeMaterial).dispose();
        }
        for (const shape of shapes) shape.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
