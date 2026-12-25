import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, dot, float, floor, fract, length, max, mix, normalize, positionGeometry, pow, screenCoordinate, sin, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { disposeKinds, environmentUniforms, floatUniform, frameUniforms, modelCopies, modelKinds, noBloom, pixelSize, type CopyNodes, type CopyPlace, type EnvironmentContext, type ModelCopies } from '@prismfall/sdk';
import { solidLight, throughAir, AIR } from './bodies';
import { PERIOD, VIEW, shares } from './country';
import { hash2 } from './maths';
import { as, asMeant, asShown, heightNode, node, real, regionNode, seen, type F, type Line, type V3 } from './shared';

/**
 * What stands beside the line for whoever has things drawn as 3D models: real telegraph poles with
 * their wires, a fence, and the signal lamps in their glass (scripts/build_trackside.py). Its light
 * in the air and on the snow stays with the dots of trackside.ts.
 */
const KIT = '/content/shared/creatures/night-trackside.glb';
/** The kit's own measures (metres): the pole's crossarms, how far out on them a wire hangs, and where the lamp's glass is. */
const POLE = { tall: 6, arms: [[5.92, 0.9], [5.17, 0.74]] } as const;
const LAMP = { x: 10, glass: 1.96 } as const;

/** Poles in one period: every second support of the wires of dots. */
const POLES = 96;
export const POLE_GAP = PERIOD / POLES;
const POST_GAP = PERIOD / 960;
/** Posts of the fence that are in view at once, and more. */
const POSTS = 14;

export interface LinesideLook {
  /** Distances from the board plane: the poles, the fence, the lamps. */
  readonly wireAway: number;
  readonly fenceAway: number;
  readonly lampAway: number;
  readonly lamps: number;
  readonly lampStretch: number;
  /** How tall a pole is, how far a wire hangs through, and the light of its frost. */
  readonly pole: number;
  readonly sag: number;
  readonly wireLight: number;
  /** Times the lamp's own size. */
  readonly lamp: number;
  readonly calm: number;
  /** The colour and the light of a lamp's glass, by its number. */
  glass(which: F): V3;
}

/** How high over the ground the middle of a lamp's glass is. */
export const glassHeight = (size: number): number => LAMP.glass * size;

export async function lineside(ctx: EnvironmentContext, line: Line, p: LinesideLook): Promise<{ group: Group; setPresence(v: number): void; dispose(): void }> {
  const { u } = line;
  const gltf = await ctx.assets.loadGLTF(KIT);
  const kind = (include: string) => modelKinds(gltf.scene, { include, unit: 'metre', origin: 'keep' })[0]!;
  const kinds = { pole: kind('^Pole'), post: kind('^Post'), lamp: kind('^Lamp$|^LampPost|Oil_Lamp'), glass: kind('^LampGlass|^Glass$') };
  const presence = floatUniform(1);
  const own = (number: F, k: number): F => as<F>(node(hash2(real(number), real(float(k)))));

  /** Where something that comes again every `gap` units is now: `k` its number from the middle of the picture. */
  const support = (k: F, gap: number, away: number): { x: F; ground: F; region: F; number: F } => {
    const n = floor(u.along.div(gap)).add(k);
    const x = as<F>(n.add(0.5).mul(gap).sub(u.along));
    const region = regionNode(line, x, as<F>(float(away + VIEW)));
    return { x, region, ground: heightNode(line, as<F>(x.add(u.along)), as<F>(float(away)), region), number: as<F>(n.mod(PERIOD / gap)) };
  };
  /** The fence follows the fields, the valley and the beach. */
  const fenced = (region: F): F => {
    const w = shares(real(region)).map((r) => node(r));
    return as<F>(step(0.5, w[0]!.add(w[1]!).add(w[5]!)));
  };
  const row = (count: number, yaw = 0): CopyPlace[] => Array.from({ length: count }, (_, i) => ({ x: i - (count - 1) / 2, y: 0, z: 0, yaw, chance: 0 }));
  /** Leans a thing a little, each its own way. */
  const leaning = (v: V3, number: F, by: number): V3 => as<V3>(vec3(v.x.add(v.y.mul(own(number, 3).sub(0.5).mul(by))), v.y, v.z.add(v.y.mul(own(number, 8).sub(0.5).mul(by)))));
  const lit = (snow: number, gloss = 0) => (c: { at: V3; normal: V3; albedo: V3 }): V3 =>
    solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(c.albedo.mul(1.6)), snow, gloss, edge: 0.7, calm: p.calm });

  const size = p.pole / POLE.tall;
  const poles = modelCopies([{ kind: kinds.pole, places: row(3, Math.PI / 2) }], {
    position: (c) => {
      const at = support(as<F>(c.foot.x), POLE_GAP, p.wireAway);
      const v = as<V3>(c.home.sub(c.foot).mul(size));
      return as<V3>(vec3(at.x, at.ground.sub(0.3), -p.wireAway).add(leaning(v, at.number, 0.035)));
    },
    light: lit(1),
    name: 'night-train:poles',
  });
  const posts = modelCopies([{ kind: kinds.post, places: row(POSTS) }], {
    position: (c) => {
      const at = support(as<F>(c.foot.x), POST_GAP, p.fenceAway);
      const v = as<V3>(c.home.sub(c.foot).sub(vec3(20, 0, 0)));
      const tall = own(at.number, 5).mul(0.18).add(0.8).mul(fenced(at.region));
      return as<V3>(vec3(at.x, at.ground.sub(0.1), -p.fenceAway).add(leaning(as<V3>(v.mul(vec3(1.15, 1, 1.15)).mul(tall)), at.number, 0.16)));
    },
    light: lit(1),
    name: 'night-train:posts',
  });
  // A lamp keeps to its own stretch of line, as its light among the dots does.
  const lampPlace = (c: CopyNodes): V3 => {
    const x = seen(line, as<F>(c.foot.x.add((p.lamps - 1) / 2 + 0.5).div(p.lamps)), as<F>(float(1 / p.lampStretch)));
    const ground = heightNode(line, as<F>(x.add(u.along)), as<F>(float(p.lampAway)), regionNode(line, x, as<F>(float(p.lampAway + VIEW))));
    return as<V3>(vec3(x, ground, -p.lampAway).add(c.home.sub(c.foot).sub(vec3(LAMP.x, 0, 0)).mul(p.lamp)));
  };
  const lamps = modelCopies([{ kind: kinds.lamp, places: row(p.lamps) }], { position: lampPlace, light: lit(1, 0.35), name: 'night-train:lamps' });
  const glasses = modelCopies([{ kind: kinds.glass, places: row(p.lamps) }], {
    position: lampPlace,
    light: (c) => {
      const which = as<F>(c.foot.x.add((p.lamps - 1) / 2).round());
      const eye = normalize(cameraPosition.sub(c.at));
      // Full of light in the middle, darker where one looks along the glass.
      const deep = dot(c.normal, eye).abs();
      return solidLight(line, { at: c.at, normal: c.normal, own: as<V3>(vec3(0.03, 0.03, 0.035)), gloss: 1, edge: 0.4, calm: p.calm, glow: as<V3>(p.glass(which).mul(deep.mul(0.8).add(0.25))) });
    },
    name: 'night-train:glass',
  });

  // Wires, from arm to arm and from post to post.
  const arms = POLE.arms.flatMap(([up, out]) => [-1, 1].map((side) => ({ up: up * size - 0.3 + 0.12, away: p.wireAway + side * out * size })));
  const wires = strands(line, { spans: [-2, 1], steps: 26, gap: POLE_GAP, strands: arms, feet: p.wireAway, sag: p.sag, thick: 0.03, light: p.wireLight, calm: p.calm, presence: as<F>(presence), support });
  const rails = strands(line, { spans: [-POSTS / 2 + 0.5, POSTS / 2 - 1.5], steps: 3, gap: POST_GAP, strands: [0.72, 1.36].map((up) => ({ up, away: p.fenceAway })), feet: p.fenceAway, sag: 0.09, thick: 0.02, light: p.wireLight * 0.8, calm: p.calm, presence: as<F>(presence), support, there: fenced });

  const group = new Group();
  group.name = 'night-train:lineside';
  const copies: ModelCopies[] = [poles, posts, lamps, glasses];
  group.add(...copies.map((c) => c.object), wires.mesh, rails.mesh);
  return {
    group,
    setPresence(v) {
      presence.value = v;
      for (const c of copies) c.setPresence(v);
    },
    dispose() {
      for (const c of copies) c.dispose();
      for (const s of [wires, rails]) s.dispose();
      disposeKinds(Object.values(kinds));
      ctx.assets.release(KIT);
    },
  };
}

interface Strands {
  /** Which spans are drawn, counted from the middle of the picture, and the steps in each. */
  readonly spans: readonly [number, number];
  readonly steps: number;
  readonly gap: number;
  /** Height over the foot of its supports, and distance away. */
  readonly strands: readonly { readonly up: number; readonly away: number }[];
  readonly feet: number;
  readonly sag: number;
  readonly thick: number;
  readonly light: number;
  readonly calm: number;
  readonly presence: F;
  support(k: F, gap: number, away: number): { x: F; ground: F; region: F };
  there?(region: F): F;
}

/** The strips of the wires: for every corner its span, how far along that it is (0..1) and its side; and the strand it belongs to. */
export function strandGrid(o: Pick<Strands, 'spans' | 'steps' | 'strands'>): BufferGeometry {
  const spans = Math.round(o.spans[1] - o.spans[0]) + 1;
  const n = o.strands.length * spans * (o.steps + 1) * 2;
  const position = new Float32Array(n * 3);
  const strand = new Float32Array(n * 3);
  const index: number[] = [];
  let at = 0;
  o.strands.forEach((s, w) => {
    for (let k = 0; k < spans; k++) {
      for (let i = 0; i <= o.steps; i++) {
        for (const side of [-1, 1]) {
          position.set([o.spans[0] + k, i / o.steps, side], at * 3);
          strand.set([s.up, s.away, w], at * 3);
          at++;
        }
        if (i < o.steps) index.push(at - 2, at, at - 1, at - 1, at, at + 1);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('strand', new BufferAttribute(strand, 3));
  g.setIndex(index);
  return g;
}

/** Thin lines that hang from support to support: frost on them glints where they turn just so between the moon and the eye. */
function strands(line: Line, o: Strands): { mesh: Mesh; dispose(): void } {
  const { u } = line;
  const g = as<V3>(positionGeometry);
  const own = as<V3>(attribute<'vec3'>('strand', 'vec3'));
  const a = o.support(as<F>(g.x), o.gap, o.feet);
  const b = o.support(as<F>(g.x.add(1)), o.gap, o.feet);
  const t = as<F>(g.y);
  const hang = t.mul(float(1).sub(t)).mul(4);
  const time = as<F>(frameUniforms.time);
  const tremble = sin(time.mul(1.1).add(g.x.mul(2.1)).add(own.z)).mul(hang).mul(0.05);
  const sag = own.z.mul(0.07).add(1).mul(o.sag);
  const y = mix(a.ground, b.ground, t).add(own.x).sub(hang.mul(sag)).add(tremble);
  const there = o.there ? o.there(a.region).mul(o.there(b.region)) : float(1);
  const middle = as<V3>(vec3(a.x.add(t.mul(o.gap)), y, own.y.negate()));
  // Never thinner than the picture can show.
  const half = max(float(o.thick), pixelSize(as<F>(length(cameraPosition.sub(middle)))).mul(0.62)).mul(there);
  const corner = as<V3>(middle.add(vec3(0, g.z.mul(half), 0)));

  const at = varying(corner) as unknown as V3;
  const along = varying(vec3(t, own.z, g.z)) as unknown as V3;
  const eye = normalize(cameraPosition.sub(at));
  const middleOf = normalize(as<V3>(u.moon).add(eye));
  const slope = float(1).sub(along.x.mul(2)).mul(-4 * o.sag).div(o.gap);
  const run = normalize(vec3(1, slope, 0));
  const across = dot(run, middleOf);
  const sheen = pow(float(1).sub(across.mul(across)), 34).mul(u.moonlight.mul(0.75).add(0.25));
  const crystal = pow(fract(along.x.mul(37).add(along.y.mul(0.37)).add(at.x.mul(0.05))), 7);
  // Rime lies on its upper side; below it is dark.
  const rime = smoothstep(-0.7, 0.8, along.z);
  const light = mix(u.color.land.mul(0.7), u.color.snow.mul(sheen.mul(1.1).add(crystal.mul(0.3)).add(0.3)), rime).mul(environmentUniforms.music.motion.mul(0.3).add(0.9)).mul(o.light);
  const material = new MeshBasicNodeMaterial();
  material.positionNode = corner;
  material.colorNode = vec4(asMeant(asShown(line, throughAir(line, at, as<V3>(light), { air: AIR, calm: o.calm, wave: 0.35 }))), 1);
  const dissolve = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract();
  material.opacityNode = step(dissolve, o.presence.mul(1.01));
  material.alphaTest = 0.5;
  material.side = DoubleSide;
  material.fog = false;
  noBloom(material);
  const geometry = strandGrid(o);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'night-train:wires';
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
