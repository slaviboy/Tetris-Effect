import { BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, clamp, cos, cross, dot, exp, float, fract, fwidth, length, max, min, mix, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec2, vec3 } from 'three/tsl';
import { asShown, clearFrontMotion, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { STORM, f, gardenOf, inGarden, lampOnPetals, releaseGarden, running, seenAt, sideOf, sunDir, sunOver, tick, v3, type F, type Garden, type V3 } from './air';
import { FILE, HEART, hangAt, strandsOf, type Hanging } from './cherry';
import { groundAt } from './land';
import { EYE, POND, SCALE, TREE } from './place';

const schema = z.object({
  /** Petals that come down all the time, those a clear shakes off the tree, and those a QUAD tears off it (at the high setting). */
  falling: z.number().int().min(0).max(20_000).default(2600),
  shaken: z.number().int().min(0).max(20_000).default(1800),
  storm: z.number().int().min(0).max(40_000).default(15_000),
  /** Share of them that is seen straight behind the board. */
  calm: z.number().min(0).max(1).default(0.3),
});
type Params = z.infer<typeof schema>;

/** Nothing falls nearer to the eye than this (metres ahead): the board is at seven. */
export const NEAREST = 9;

/** Three times four numbers for every petal: what its path is made of. */
export interface Flights {
  readonly count: number;
  readonly from: Float32Array;
  readonly way: Float32Array;
  readonly own: Float32Array;
}

const empty = (count: number): Flights => ({ count, from: new Float32Array(count * 4), way: new Float32Array(count * 4), own: new Float32Array(count * 4) });

/** Height over the water of what a petal comes to rest on. */
export const restAt = (x: number, ahead: number): number => Math.max(0.015, groundAt({ x, ahead }) + 0.03);

/** Somewhere high over the pond, above what is seen of it. */
function overThePond(rnd: () => number): [number, number, number] {
  const ahead = NEAREST + 2 + rnd() ** 0.8 * 26;
  return [(rnd() * 2.3 - 1) * ahead * 0.95, 6.5 + ahead * 0.16 + rnd() * 5, -ahead];
}

/** After how many seconds something that sinks along a straight way touches the water or the ground. */
export function landsAfter(from: readonly [number, number, number], way: readonly [number, number, number]): number {
  const over = (t: number): number => from[1] + way[1] * t - restAt(from[0] + way[0] * t, -(from[2] + way[2] * t));
  let [before, after] = [0, 0.5];
  while (over(after) > 0 && after < 60) [before, after] = [after, after + 0.5];
  for (let n = 0; n < 7; n++) {
    const middle = (before + after) / 2;
    if (over(middle) > 0) before = middle;
    else after = middle;
  }
  return Math.max(0.6, after);
}

/**
 * Petals that come down one by one: from the crown, and others the wind has brought over the pond.
 * `from`: where it sets out (metres) and how many seconds it falls; `way`: metres a second to the
 * right, towards the viewer, how fast it turns over, and metres a second down; `own`: its heading,
 * size, a number of its own, how far it swings.
 */
export function fallingPetals(count: number, strands: Hanging, seed = 41): Flights {
  const rnd = seeded(seed);
  const out = empty(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z1] = i % 100 < 58 ? hangAt(strands, Math.floor(rnd() * strands.count), 0.25 + rnd() * 0.7) : overThePond(rnd);
    const falls = 0.72 + rnd() * 0.42;
    const [dx, dz] = [-(0.22 + rnd() * 0.5), (rnd() - 0.42) * 0.3];
    const seconds = landsAfter([x, y, z1], [dx, -falls, dz]);
    // It lies flat when it lands: whole half turns on the way.
    const turns = Math.max(1, Math.round((seconds * (2.2 + rnd() * 3.2)) / Math.PI));
    out.from.set([x, y, z1, seconds], i * 4);
    out.way.set([dx, dz, (turns * Math.PI) / seconds, falls], i * 4);
    out.own.set([rnd() * 6.283, 0.8 + rnd() * 0.45, rnd(), 0.1 + rnd() * 0.24], i * 4);
  }
  return out;
}

/** Petals a gust shakes off: `from` as above, but in the fourth number how many seconds after the clear it lets go, and which of two gusts it belongs to (1 more). */
export function shakenPetals(count: number, strands: Hanging, seed = 43): Flights {
  const rnd = seeded(seed);
  const out = empty(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z1] = hangAt(strands, Math.floor(rnd() * strands.count), 0.4 + rnd() * 0.6);
    out.from.set([x, y, z1, rnd() ** 1.6 * 1.7], i * 4);
    out.way.set([-(1.1 + rnd() * 2.1), (rnd() - 0.35) * 0.9, 4 + rnd() * 6, 0.85 + rnd() * 0.5], i * 4);
    out.own.set([rnd() * 6.283, 0.85 + rnd() * 0.5, rnd() * 0.998 + (i % 2), 0.12 + rnd() * 0.3], i * 4);
  }
  return out;
}

/** The ribbons of the storm: how far ahead (metres) and how high each of them ends, and how high it swings. */
const RIBBONS = [
  { ahead: 11.5, high: 2.6, swing: 1.1 },
  { ahead: 14.5, high: 5.2, swing: 1.5 },
  { ahead: 19, high: 2.2, swing: 1.4 },
  { ahead: 24, high: 7.4, swing: 1.8 },
  { ahead: 30, high: 4.6, swing: 1.6 },
] as const;

/**
 * Petals of a QUAD. `from`: 0 for the whirl round the tree or 1 for a ribbon that leaves it, the
 * second it sets out, how many seconds it flies, a height; `way`: for the whirl its distance from
 * the trunk and the side it starts at, for a ribbon where that ends (metres ahead, height) and how
 * far it swings; `own`: how far from the ribbon's middle and on which side of it, size, a number of its own.
 */
export function stormPetals(count: number, seed = 47): Flights {
  const rnd = seeded(seed);
  const out = empty(count);
  for (let i = 0; i < count; i++) {
    const whirl = i % 100 < 46;
    const ribbon = RIBBONS[Math.floor(rnd() * RIBBONS.length)]!;
    if (whirl) {
      const high = rnd();
      out.from.set([0, rnd() ** 1.4 * 2.4, 4.6 + rnd() * 2, 2.6 + high * 10.5], i * 4);
      // Wide at half height, as the crown is.
      out.way.set([5 + (3.5 + 6.5 * Math.sin(high * Math.PI)) * Math.sqrt(rnd()), rnd() * 6.283, 0, 0], i * 4);
    } else {
      out.from.set([1, rnd() * 3.9, 4.4 + rnd() * 1.2, 6 + rnd() * 5], i * 4);
      out.way.set([ribbon.ahead, ribbon.high, ribbon.swing, RIBBONS.indexOf(ribbon)], i * 4);
    }
    // Dense in a ribbon's middle, and a few far off it.
    out.own.set([0.08 + rnd() ** 1.9 * 2.2, rnd() * 6.283, 0.95 + rnd() * 0.75, rnd()], i * 4);
  }
  return out;
}

/** Where a petal is in the shader: metres, the axis it turns about, how far it has turned, how much of it is there, how large it is. */
interface Pose {
  readonly at: V3;
  readonly axis: V3;
  readonly turn: F;
  readonly there: F;
  readonly size: F;
}
type V4 = Node<'vec4'>;

/** Real petals are a centimetre and a half long; in the air of a garden one sees them as larger. */
const LONG = 0.021;

function petalMesh(g: Garden, flights: Flights, pose: (from: V4, way: V4, own: V4) => Pose, o: { readonly brightness: F; readonly calm: number; readonly name: string }): Mesh {
  const c = g.light.color;
  const shape = new InstancedBufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  shape.setIndex([0, 1, 2, 2, 1, 3]);
  shape.setAttribute('petalFrom', new InstancedBufferAttribute(flights.from, 4));
  shape.setAttribute('petalWay', new InstancedBufferAttribute(flights.way, 4));
  shape.setAttribute('petalOwn', new InstancedBufferAttribute(flights.own, 4));
  shape.instanceCount = flights.count;
  const [from, way, own] = ['petalFrom', 'petalWay', 'petalOwn'].map((name) => attribute<'vec4'>(name, 'vec4') as unknown as V4);
  const p = pose(from!, way!, own!);
  const world = v3(p.at.mul(SCALE).add(vec3(EYE.x, POND, EYE.z)));
  const seen = seenAt(world);
  // Far petals are drawn larger than they are, or they would only flicker.
  const long = f(max(seen.far.div(13), 1).pow(0.82).mul(LONG * SCALE).mul(p.size));
  const flat = v3(normalize(cross(vec3(0, 1, 0), p.axis)));
  const side = v3(flat.mul(cos(p.turn)).add(cross(p.axis, flat).mul(sin(p.turn))));
  const face = v3(cross(side, p.axis));
  const corner = positionGeometry;

  const m = new MeshBasicNodeMaterial();
  m.name = o.name;
  m.transparent = true;
  m.depthWrite = false;
  m.side = 2;
  m.fog = false;
  m.userData.ownNight = true;
  m.positionNode = world.add(p.axis.mul(corner.y.mul(long))).add(side.mul(corner.x.mul(long).mul(0.72)));

  // A petal: narrow at its foot, broad and notched at its tip.
  const q = varying(vec2(corner.x, corner.y));
  const broad = f(q.y.mul(0.22).add(0.72));
  const edge = f(length(vec2(q.x.div(broad), q.y)).add(smoothstep(0.55, 1, q.y).mul(smoothstep(0.24, 0, abs(q.x))).mul(0.4)));
  const soft = f(max(fwidth(edge), 0.02));
  const there = f(varying(p.there.mul(mix(float(o.calm), 1, sideOf(seen.dir, 10, 18)))));
  m.opacityNode = smoothstep(soft.add(1), float(1).sub(soft), edge).mul(there);

  // They are thin: what falls on one side comes out at the other, redder.
  const sun = sunDir(g);
  const lying = f(abs(dot(face, sun)));
  const through = f(dot(seen.dir, sun).mul(0.5).add(0.5).pow(4));
  const pale = f(fract(p.size.mul(17.3)));
  const petal = v3(mix(vec3(0.82, 0.4, 0.54), vec3(0.9, 0.62, 0.72), pale));
  const light = v3(
    c.sun
      .mul(sunOver(g))
      .mul(lying.mul(0.5).add(0.22).add(through.mul(1.1)))
      .add(c.sky.mul(abs(face.y).mul(0.25).add(0.75)))
      .add(c.moon.mul(0.9))
      .add(lampOnPetals(g, seen.at, 1.1)),
  );
  const far = f(length(seen.at.sub(vec3(HEART.x, HEART.y, HEART.z))));
  const own2 = v3(vec3(1, 0.46, 0.58).mul(running(g, far).mul(0.7)));
  const color = v3(inGarden(g, v3(petal.mul(light).add(own2)), seen, 0.6).mul(o.brightness).mul(1.08));
  m.colorNode = varying(asShown(color)) as unknown as Node<'color'>;
  noBloom(m);
  const mesh = new Mesh(shape, m);
  mesh.name = o.name;
  mesh.frustumCulled = false;
  return mesh;
}

/** Petals in the air of Ancient Garden: they come down by day and by night, a clear shakes them off the tree, and a QUAD sends them round it and over the whole pond. */
export const petalLayer: ComponentFactory<Params> = {
  type: 'gardenPetals',
  version: 1,
  description: 'Falling cherry petals, shaken loose by clears, and a storm of them after a QUAD.',
  schema,
  async create(ctx, p) {
    const g = gardenOf(ctx);
    const gltf = await ctx.assets.loadGLTF(FILE);
    const strands = strandsOf(gltf.scene as never, 1);
    ctx.assets.release(FILE);
    const group = new Group();
    group.name = 'petals:particles';
    const brightness = floatUniform(1);
    const density = floatUniform(1);
    const speed = floatUniform(1);
    const presence = floatUniform(1);
    const clock = uniform(0);
    /** Two gusts can be on their way: how old each of them is, and how much it shakes off. */
    const gusts = [uniform(999), uniform(999)] as const;
    const shares = [uniform(0), uniform(0)] as const;
    /** Share of the storm's petals that fly: fewer for who wants less motion. */
    const flies = uniform(0);
    let next = 0;
    const amount = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const o = { brightness: f(brightness), calm: p.calm };
    /** A petal swings from side to side as it comes down. */
    const swing = (age: F, wide: F, turn: F): V3 => {
      const s = f(age.mul(2.1).add(turn.mul(7)));
      return v3(vec3(sin(s).mul(wide), abs(cos(s)).mul(wide).mul(0.4), cos(s.mul(0.83)).mul(wide).mul(0.8)));
    };
    const heading = (turn: F): V3 => v3(vec3(cos(turn), 0, sin(turn)));

    const falling = petalMesh(
      g,
      fallingPetals(amount(p.falling), strands),
      (from, way, own) => {
        // It lies where it has come down for a while, and is gone.
        const life = f(from.w.add(own.z.mul(13).fract().mul(6)).add(5));
        const age = f(fract(clock.div(life).add(own.z)).mul(life));
        const air = f(min(age, from.w));
        const left = f(from.w.sub(age).max(0));
        const loose = f(clamp(left.div(1.4), 0, 1).mul(clamp(age, 0, 1)));
        const line = v3(from.xyz.add(vec3(way.x.mul(air), 0, way.y.mul(air))));
        const down = f(from.y.sub(way.w.mul(air)));
        const gust = f(clearFrontMotion(v3(line.mul(SCALE).add(vec3(EYE.x, POND, EYE.z)))).mul(loose).mul(0.5));
        const at = v3(vec3(line.x.sub(gust), down, line.z).add(swing(age, own.w, own.x).mul(loose)));
        const seenNow = f(smoothstep(0, 0.07, density.sub(own.z.mul(7).fract())));
        return {
          at,
          axis: heading(own.x),
          turn: f(way.z.mul(air)),
          there: f(presence.mul(smoothstep(0, 0.8, age)).mul(smoothstep(0, 1.6, life.sub(age))).mul(seenNow)),
          size: f(own.y),
        };
      },
      { ...o, name: 'falling' },
    );

    const shaken = petalMesh(
      g,
      shakenPetals(amount(p.shaken), strands),
      (from, way, own) => {
        const second = f(own.z.greaterThanEqual(1).select(1, 0));
        const age = f(mix(gusts[0], gusts[1], second).sub(from.w).max(0));
        const share = f(mix(shares[0], shares[1], second));
        // The gust takes it along at once and lets it down slowly.
        const blown = f(age.sub(exp(age.mul(-1.6)).oneMinus().div(1.6)));
        const at = v3(vec3(from.x.add(way.x.mul(blown)), from.y.sub(way.w.mul(blown)), from.z.add(way.y.mul(blown))).add(swing(age, own.w, own.x).mul(clamp(age, 0, 1))));
        const over = f(at.y.sub(0.1));
        return {
          at: v3(vec3(at.x, max(at.y, 0.02), at.z)),
          axis: heading(f(own.x.add(age.mul(0.4)))),
          turn: f(way.z.mul(age)),
          there: f(presence.mul(smoothstep(0, 0.25, age)).mul(smoothstep(7.5, 5.5, age)).mul(smoothstep(-0.1, 0.3, over)).mul(smoothstep(0, 0.03, share.sub(own.z.mul(11).fract())))),
          size: f(own.y),
        };
      },
      { ...o, name: 'shaken' },
    );

    const storm = petalMesh(
      g,
      stormPetals(amount(p.storm)),
      (from, way, own) => {
        const age = f(g.stormAge.sub(from.y).max(0));
        const t = f(clamp(age.div(from.z), 0, 1));
        // The whirl: out of the crown and round it, at the speed of the wind.
        const reach = f(way.x.mul(exp(age.mul(-1.5)).mul(-0.6).add(1)));
        const spin = f(way.y.add(age.mul(8.2).div(way.x)).add(age.mul(age).mul(0.1).div(way.x).negate()));
        const lift = f(sin(age.mul(1.3).add(own.y)).mul(0.9).add(age.mul(0.35)).sub(age.sub(2.6).max(0).pow(2).mul(0.32)));
        const whirl = v3(vec3(sin(spin).mul(reach).mul(-1.15).add(TREE.x - 0.8), from.w.add(lift), cos(spin).mul(reach).mul(0.95).sub(TREE.ahead - 0.8)));
        // A ribbon: from the crown to the left over the whole pond, coming nearer.
        const gone = f(age.sub(exp(age.mul(-1.5)).oneMinus().div(1.5)).mul(8.8));
        const near = f(smoothstep(0, 0.8, t));
        const middle = v3(
          vec3(
            float(TREE.x - 3).sub(gone),
            mix(from.w, way.y, smoothstep(0, 0.6, t)).add(sin(gone.mul(0.21).add(way.w.mul(1.9)).sub(g.stormAge.mul(0.7))).mul(way.z)).sub(t.sub(0.72).max(0).mul(9)),
            mix(float(-(TREE.ahead - 4)), way.x.negate(), near),
          ),
        );
        const around = f(own.y.add(age.mul(3.1)).add(gone.mul(0.16)));
        const wide = f(own.x.mul(smoothstep(0, 0.35, t).mul(0.75).add(0.25)));
        const ribbon = v3(middle.add(vec3(sin(own.w.mul(40)).mul(0.6), cos(around).mul(wide).mul(0.62), sin(around).mul(wide))));
        const at = v3(mix(whirl, ribbon, from.x));
        const there = f(presence.mul(smoothstep(0, 0.08, t)).mul(smoothstep(1, 0.8, t)).mul(smoothstep(0, 0.03, flies.sub(own.w))).mul(smoothstep(0, 0.4, at.y)).mul(age.greaterThan(0.001).select(1, 0)));
        return {
          at: v3(vec3(at.x, max(at.y, 0.03), min(at.z, -NEAREST))),
          axis: v3(normalize(vec3(cos(own.y.add(age.mul(0.9))), sin(own.w.mul(50).add(age.mul(1.3))).mul(0.6), sin(own.y.add(age.mul(0.9)))))),
          turn: f(age.mul(own.w.mul(6).add(5)).add(own.y)),
          there,
          size: f(own.z),
        };
      },
      { ...o, name: 'storm' },
    );
    storm.visible = shaken.visible = false;
    group.add(falling, shaken, storm);

    return {
      object: group,
      reactive: { brightness, density, speed },
      update(frame) {
        tick(ctx, g, frame);
        const dt = Math.min(frame.dt, 0.1);
        clock.value += dt * Math.max(0, speed.value) * (g.reduced ? 0.6 : 1);
        for (const gust of gusts) gust.value = Math.min(999, gust.value + dt);
        shaken.visible = gusts.some((gust) => gust.value < 8);
        storm.visible = g.stormAge.value < STORM.seconds + 2;
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const events = ctx.uniforms.worldEvents.value;
        flies.value = events * (g.reduced ? 0.15 : 1);
        gusts[next]!.value = 0;
        shares[next]!.value = Math.min(1, 0.3 + 0.2 * e.lines) * events * (g.reduced ? 0.4 : 1);
        next = 1 - next;
      },
      setPresence(v) {
        presence.value = v;
      },
      dispose() {
        for (const mesh of [falling, shaken, storm]) {
          mesh.geometry.dispose();
          (mesh.material as MeshBasicNodeMaterial).dispose();
        }
        releaseGarden(ctx);
      },
    };
  },
};
