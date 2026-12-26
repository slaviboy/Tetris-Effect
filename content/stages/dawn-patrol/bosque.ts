import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, float, max, mix, mrt, normalize, positionGeometry, pow, sin, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { Noise2, bakedNoise, clearFront, clearFrontMotion, floatUniform, frameUniforms, seeded, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { EYE, airOf, as, releaseAir, type F, type V2, type V3, type V4 } from './air';
import { lerp } from './hours';
import { calmNode, distant, inMist, lampLight, skyLight } from './nodes';

/**
 * The bosque: the woods of cottonwoods along the Rio Grande, golden at the end of October. They stand
 * on the valley floor under the mist, and only their crowns look out of it.
 */

/** The pictures of the trees (`scripts/build-bosque.ts`): cells side by side, points a metre, and metres of it under the ground. */
export const POPLARS = { cells: 5, wide: 800, high: 1024, scale: 36, below: 0.3 } as const;

const spot = z.tuple([z.number(), z.number()]);
export const bosqueSchema = z.object({
  /** Woods: a line through the valley as corners (degrees right of straight ahead, distance in units), how wide the wood is, how many trees stand in it at High detail, and how deep its ground lies under the mist's top. */
  woods: z.array(z.object({ way: z.array(spot).min(2), wide: z.number().positive(), count: z.number().int().min(0).max(1200), deep: z.number().default(16) })).max(12).default([]),
  /** Trees one by one: degrees, distance, how deep the ground lies there, times its own height, which picture; below 0 it is mirrored. */
  single: z.array(z.object({ azimuth: z.number(), away: z.number(), deep: z.number().default(14), size: z.number().default(1), card: z.number().int().min(0).max(4).default(0) })).max(60).default([]),
  /** How much larger and smaller than its own height a tree of a wood may be. */
  size: z.tuple([z.number(), z.number()]).default([0.72, 1.12]),
  /** Units two trees of a wood keep from each other. */
  apart: z.number().positive().default(6.5),
  /** The light of the sky and of the sun on them, the sun through their leaves, and the burners' light. */
  sky: z.number().min(0).default(1.7),
  sun: z.number().min(0).default(1.1),
  through: z.number().min(0).default(3.2),
  lamps: z.number().min(0).default(0.9),
  /** How far a crown sways, as a share of its height. */
  sway: z.number().min(0).max(0.05).default(0.004),
  seed: z.number().int().default(17),
});
export type BosqueParams = z.infer<typeof bosqueSchema>;

export interface Tree {
  readonly x: number;
  readonly z: number;
  /** Units its foot lies under the mist's top. */
  readonly deep: number;
  /** Times its own height; below 0: mirrored. */
  readonly size: number;
  readonly card: number;
  readonly own: number;
  readonly away: number;
}

const DEG = Math.PI / 180;
export const onPlan = (azimuth: number, away: number): [number, number] => [EYE.x + Math.sin(azimuth * DEG) * away, EYE.z - Math.cos(azimuth * DEG) * away];

/** Where the trees stand, the farthest first: they are laid over each other in that order. `share`: how many of them the detail setting allows. */
export function standOf(p: BosqueParams, share = 1): Tree[] {
  const rand = seeded(p.seed * 419 + 3);
  const low = new Noise2(p.seed * 7 + 1);
  const trees: Tree[] = [];
  const add = (x: number, zz: number, deep: number, size: number, card: number): void => {
    trees.push({ x, z: zz, deep, size, card, own: rand(), away: Math.hypot(x - EYE.x, zz - EYE.z) });
  };
  for (const s of p.single) {
    const [x, zz] = onPlan(s.azimuth, s.away);
    add(x, zz, s.deep, s.size, s.card);
  }
  for (const wood of p.woods) {
    const way = wood.way.map(([azimuth, away]) => onPlan(azimuth, away));
    const long = way.slice(1).map((q, i) => Math.hypot(q[0] - way[i]![0], q[1] - way[i]![1]));
    const total = long.reduce((a, b) => a + b, 0);
    const count = Math.round(wood.count * share);
    const first = trees.length;
    for (let tries = 0; trees.length - first < count && tries < count * 30; tries++) {
      let [i, left] = [0, rand() * total];
      while (i < long.length - 1 && left > long[i]!) left -= long[i++]!;
      const [a, b] = [way[i]!, way[i + 1]!];
      const t = left / long[i]!;
      // Thick in the middle of the wood, single trees at its edge.
      const off = (rand() + rand() - 1) * wood.wide * 0.5;
      const [nx, nz] = [-(b[1] - a[1]) / long[i]!, (b[0] - a[0]) / long[i]!];
      const [x, zz] = [lerp(a[0], b[0], t) + nx * off, lerp(a[1], b[1], t) + nz * off];
      const [size, card, turned] = [rand(), rand(), rand()];
      // Gaps, where the river has gone through.
      if (low.fbm(x / 70 + 3, zz / 70, 2) > 0.22) continue;
      if (trees.some((q) => Math.hypot(q.x - x, q.z - zz) < p.apart)) continue;
      const deep = wood.deep + 3.2 * low.fbm(x / 46, zz / 46 + 9, 2) + Math.abs(off / wood.wide) * 3;
      add(x, zz, deep, lerp(p.size[0], p.size[1], size) * (turned < 0.5 ? -1 : 1), Math.floor(card * POPLARS.cells) % POPLARS.cells);
    }
  }
  return trees.sort((a, b) => b.away - a.away);
}

async function picture(ctx: EnvironmentContext, name: string, color: boolean): Promise<Texture> {
  const file = `textures/${name}.webp`;
  const url = ctx.assets.url(file);
  if (!url) throw new Error(`${file} is missing: node scripts/build-bosque.ts`);
  const map = await new TextureLoader().loadAsync(url);
  map.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  map.flipY = false;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

/** The cottonwoods. One draw call. */
export const bosqueLayer: ComponentFactory<BosqueParams> = {
  type: 'dawnBosque',
  version: 1,
  description: 'Golden cottonwoods whose crowns look out of the mist.',
  schema: bosqueSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const { u } = air;
    const c = u.color;
    const [paint, facing] = await Promise.all([picture(ctx, 'poplars', true), picture(ctx, 'poplars-facing', false)]);
    const own = { light: floatUniform(1), sway: floatUniform(1), presence: floatUniform(1) };
    const trees = standOf(p, { low: 0.45, medium: 0.75, high: 1, ultra: 1.15 }[ctx.quality.detail]);

    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const [place, look] = [new Float32Array(trees.length * 4), new Float32Array(trees.length * 4)];
    trees.forEach((t, i) => {
      place.set([t.x, air.p.mist.level - t.deep, t.z, Math.abs(t.size)], i * 4);
      look.set([t.card, Math.sign(t.size), t.own, 0], i * 4);
    });
    geometry.setAttribute('treeAt', new InstancedBufferAttribute(place, 4));
    geometry.setAttribute('treeLook', new InstancedBufferAttribute(look, 4));
    geometry.instanceCount = trees.length;

    const time = as<F>(frameUniforms.time);
    const base = as<V4>(attribute<'vec4'>('treeAt', 'vec4'));
    const its = as<V4>(attribute<'vec4'>('treeLook', 'vec4'));
    const foot = as<V3>(base.xyz);
    const to = as<V3>(vec3(EYE.x, 0, EYE.z).sub(vec3(foot.x, 0, foot.z)));
    const across = as<V3>(normalize(vec3(to.z, 0, to.x.negate())));
    const [wide, high] = [POPLARS.wide / POPLARS.scale, POPLARS.high / POPLARS.scale];
    const up = positionGeometry.y;
    // The wind in a crown, and the push a clear gives it as its front goes by.
    const gust = sin(time.mul(its.z.mul(0.5).add(0.55)).add(its.z.mul(41)).add(foot.x.mul(0.03))).add(clearFrontMotion(foot).mul(4));
    const bend = gust.mul(up.mul(up)).mul(high * (ctx.quality.reducedMotion ? 0.35 : 1) * p.sway).mul(own.sway);
    const P = as<V3>(foot.add(across.mul(positionGeometry.x.mul(its.y).mul(wide).add(bend).mul(base.w))).add(vec3(0, up.mul(high).sub(POPLARS.below).mul(base.w), 0)));

    const m = new MeshBasicNodeMaterial();
    m.name = 'dawn bosque';
    m.positionNode = P;
    const q = as<V2>(varying(vec2(its.x.add(positionGeometry.x.mul(0.996).add(0.5)).div(POPLARS.cells), up.oneMinus())));
    const px = as<V4>(texture(paint, q));
    const face = as<V3>(as<V4>(texture(facing, q)).xyz);
    const [nx, ny] = [as<F>(face.x.mul(2).sub(1).mul(varying(its.y))), as<F>(face.y.mul(2).sub(1))];
    const nz = as<F>(sqrt(nx.mul(nx).add(ny.mul(ny)).oneMinus().max(0.02)));
    const normal = as<V3>(normalize(as<V3>(varying(across)).mul(nx).add(vec3(0, ny, 0)).add(as<V3>(varying(normalize(to))).mul(nz))));
    const leaf = as<F>(face.z);
    const chance = as<F>(varying(its.z));
    const where = as<V3>(varying(P));
    const flat = as<V3>(normalize(vec3(where.x.sub(cameraPosition.x), 0, where.z.sub(cameraPosition.z))));

    // No two are of quite the same gold; bark is grey.
    const gold = as<V3>(px.rgb.mul(mix(vec3(1.5, 1.2, 0.75), vec3(1.7, 1.02, 0.6), chance)).mul(chance.mul(5.3).fract().mul(0.3).add(0.85)));
    const albedo = as<V3>(mix(vec3(0.12, 0.105, 0.09), gold, leaf));
    // Deep inside and low down a crown is dark.
    const deep = varying(smoothstep(0.18, 0.85, up)).mul(0.45).add(0.55);
    const key = as<V3>(as<V3>(c.key).mul(u.risen.mul(0.75).add(0.25)));
    const facingKey = max(normal.dot(u.key), 0);
    // The sun stands behind them: it comes through the leaves, most where one looks towards it.
    const ahead = pow(max(flat.dot(normalize(vec3(u.key.x, 0, u.key.z))), 0), 5);
    // Their leaves tremble in the slightest air, as an aspen's do.
    const trembling = bakedNoise(vec3(q.mul(vec2(POPLARS.cells * 26, 34)), time.mul(1.4).add(chance.mul(31)))).mul(0.4).add(1);
    const skyUp = as<V3>(mix(skyLight(air, as<V3>(vec3(0, 1, 0))), c.middle, 0.5));
    const lit = as<V3>(
      skyUp.mul(normal.y.mul(0.35).add(0.65)).mul(p.sky)
        .add(key.mul(facingKey.mul(p.sun).add(leaf.mul(p.through).mul(ahead.mul(0.75).add(0.25)).mul(trembling))))
        .mul(deep)
        .add(lampLight(air, where, normal).mul(p.lamps))
        .add(as<V3>(c.crest).mul(clearFront(foot)).mul(0.9)),
    );
    const shown = distant(air, inMist(air, as<V3>(albedo.mul(lit)), where, 6), where);
    const cover = as<F>(px.a.mul(own.presence));
    m.colorNode = vec4(shown.mul(own.light).mul(calmNode(air, flat)), cover);
    m.mrtNode = mrt({ emissive: vec4(float(0), 0, 0, cover) });
    m.transparent = true;
    m.depthWrite = false;
    m.side = DoubleSide;
    m.fog = false;
    m.userData.ownNight = true;
    const mesh = new Mesh(geometry, m);
    mesh.name = 'bosque';
    // Over the mist, the mountains and the sky, before anything that glows.
    mesh.renderOrder = -3;
    mesh.frustumCulled = false;
    return {
      object: mesh,
      reactive: { light: own.light, sway: own.sway },
      setPresence(value) {
        own.presence.value = value;
      },
      dispose() {
        geometry.dispose();
        m.dispose();
        paint.dispose();
        facing.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
