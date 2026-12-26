import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, NormalBlending, SRGBColorSpace, TextureLoader, type Material, type Texture } from 'three/webgpu';
import { attribute, float, mix, mrt, normalize, positionGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, disposeKinds, floatUniform, modelCopies, modelKinds, seeded, z, type ComponentFactory, type CopySurface } from '@prismfall/sdk';
import { f, releaseWood, seenAt, sideOf, tick, v2, v3, v4, veilLit, woodOf, type F, type V3 } from './air';
import { EYE, FREE, NEAR, SCALE, WATER, offRound, worldOf, type Kind, type Spot } from './place';
import cells from './wood.json';

const schema = z.object({
  /** Trees of the wood behind the near ones (at the high setting). */
  count: z.number().int().min(0).max(1200).default(210),
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/trees.glb';

/** Metres ahead at which the wood is cut into slices: between two of them hangs a curtain of mist (`mist.ts`). */
export const SLICES = [44, 62, 86, 118, 165, 235, 430] as const;
/** Draw order of a slice of trees, and of the curtain before it: from the back to the front. */
export const orderOf = (slice: number): number => -40 - slice * 2;
export const curtainOrder = (slice: number): number => orderOf(slice) + 1;

/** A tree of the wood behind: a picture that stands on the water. */
export interface FarTree extends Spot {
  readonly kind: Kind;
  /** Times its own height; below 0: mirrored. */
  readonly size: number;
  readonly chance: number;
}

const DEG = 180 / Math.PI;
/** Heights of the kinds (metres). */
export const HIGH: Readonly<Record<Kind, number>> = { poplar: 23.8, slim: 24.1, 'oak-old': 14.7, oak: 10.6, 'oak-young': 8.3, snag: 5 };

/** The wood behind the near trees, the furthest first. It leaves open water behind the board, the giant's way, and the light. */
export function treesOf(count: number): FarTree[] {
  const rnd = seeded(66);
  const out: FarTree[] = [];
  const near: Spot[] = [...NEAR];
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const side = rnd() < 0.5 ? -1 : 1;
    const at = side * (9 + 41 * rnd());
    // As many in a metre near by as far off would be a hedge: they thin out towards the viewer.
    const away = 50 + 330 * rnd() ** 1.25;
    const p = { x: Math.sin(at / DEG) * away, ahead: Math.cos(at / DEG) * away };
    const off = Math.abs(at);
    if (off < 12.5 && away < 170) continue;
    if (offRound(p) < FREE) continue;
    // Before the light, and before him, only what does not reach to his shoulders.
    const open = at > 11 && at < 34 && away < 150;
    if (open && rnd() < 0.62) continue;
    const pick = rnd();
    const kind: Kind = open ? (pick < 0.5 ? 'oak-young' : pick < 0.8 ? 'oak' : 'snag') : pick < 0.27 ? 'poplar' : pick < 0.5 ? 'slim' : pick < 0.72 ? 'oak-old' : pick < 0.88 ? 'oak' : pick < 0.96 ? 'oak-young' : 'snag';
    const apart = open ? 11 : 4 + HIGH[kind] * 0.17;
    if (near.some((n) => Math.hypot(n.x - p.x, n.ahead - p.ahead) < apart)) continue;
    near.push(p);
    out.push({ ...p, kind, size: (0.8 + 0.42 * rnd()) * (rnd() < 0.5 ? -1 : 1), chance: rnd() });
  }
  return out.sort((a, b) => Math.hypot(b.x, b.ahead) - Math.hypot(a.x, a.ahead));
}

/** Which slice of the wood a distance is in (0 the nearest). */
export function sliceOf(away: number): number {
  let i = 0;
  while (i < SLICES.length - 2 && away >= SLICES[i + 1]!) i++;
  return i;
}

/** The pictures of a slice of trees, one instance a tree. */
function cards(trees: readonly FarTree[]): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.of(-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const [foot, cell, wide] = [new Float32Array(trees.length * 4), new Float32Array(trees.length * 4), new Float32Array(trees.length * 4)];
  trees.forEach((t, i) => {
    const c = cells[t.kind];
    const [x, y, z1] = worldOf(t.x, t.ahead);
    const size = Math.abs(t.size) * SCALE;
    foot.set([x, y, z1, t.chance], i * 4);
    cell.set([c.x, 1 - c.y - c.high, c.wide, c.high], i * 4);
    // Its picture is as many metres wide as `metres`; its lower edge lies a little under the ground.
    const high = (c.metres * c.high) / (c.wide * 2);
    wide.set([c.metres * size * Math.sign(t.size), high * size, c.below * size, 0], i * 4);
  });
  g.setAttribute('treeFoot', new InstancedBufferAttribute(foot, 4));
  g.setAttribute('treeCell', new InstancedBufferAttribute(cell, 4));
  g.setAttribute('treeSize', new InstancedBufferAttribute(wide, 4));
  g.instanceCount = trees.length;
  return g;
}

/** The drowned wood: old oaks and poplars that have stood dead in the water for years, close by as models, further off as pictures of the same trees, slice behind slice in the mist. */
export const woodLayer: ComponentFactory<Params> = {
  type: 'veilWood',
  version: 1,
  description: 'A drowned wood of dead oaks and poplars that fades away into the mist.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const group = new Group();
    group.name = 'wood';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const loader = new TextureLoader();
    const load = async (file: string, color: boolean): Promise<Texture> => {
      const url = ctx.assets.url(file);
      if (!url) throw new Error(`${file} is missing`);
      const map = await loader.loadAsync(url);
      map.colorSpace = color ? SRGBColorSpace : NoColorSpace;
      map.minFilter = LinearMipmapLinearFilter;
      map.anisotropy = 4;
      return map;
    };
    const [scene, paint, facing] = await Promise.all([ctx.assets.loadGLTF(FILE), load('textures/wood.webp', true), load('textures/wood-facing.webp', false)]);
    const shown = (color: V3, dir: V3): V3 => asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.08);

    // ---- Close by: models
    const kinds = [...new Set(NEAR.map((t) => t.kind))];
    const models = kinds.map((name) => modelKinds(scene.scene as never, { include: `^${name}$`, unit: 'metre', origin: 'keep' })[0]!);
    const light = (s: CopySurface): V3 => {
      const seen = seenAt(s.at);
      // Wet and dark where the water stands, pale where the weather has taken the bark.
      const wet = f(smoothstep(1.5, 0.1, seen.at.y));
      const albedo = v3(s.albedo.mul(mix(float(0.78), 0.24, wet)));
      return shown(veilLit(g, { albedo, normal: s.normal, at: s.at, soft: 0.05, open: f(s.normal.y.mul(0.2).add(0.8)) }), seen.dir);
    };
    const near = modelCopies(
      kinds.map((kind, k) => ({
        kind: models[k]!,
        places: NEAR.filter((t) => t.kind === kind).map((t) => {
          const [x, y, z1] = worldOf(t.x, t.ahead, -t.deep);
          return { x, y, z: z1, yaw: t.yaw, scale: t.size * SCALE };
        }),
      })),
      { name: 'wood:near', light: (s) => light(s) as never, twoSided: true },
    );
    near.object.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      // Their light knows the hour already: without this the game's own night would be laid over it once more.
      if (m?.userData) m.userData.ownNight = true;
    });
    group.add(near.object);

    // ---- Behind them: pictures, the furthest first, each slice before the curtain of mist that hangs in front of it
    const low = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const trees = treesOf(Math.round(p.count * low));
    const foot = v4(attribute<'vec4'>('treeFoot', 'vec4'));
    const cell = v4(attribute<'vec4'>('treeCell', 'vec4'));
    const size = v4(attribute<'vec4'>('treeSize', 'vec4'));
    const to = v3(vec3(EYE.x, 0, EYE.z).sub(vec3(foot.x, 0, foot.z)));
    const across = v3(normalize(vec3(to.z, 0, to.x.negate())));
    const material = new MeshBasicNodeMaterial();
    material.name = 'veil-cards';
    material.positionNode = foot.xyz.add(across.mul(positionGeometry.x.mul(size.x))).add(vec3(0, positionGeometry.y.mul(size.y).sub(size.z), 0));
    const uv = varying(v2(vec2(cell.x.add(positionGeometry.x.add(0.5).mul(cell.z)), cell.y.add(positionGeometry.y.mul(cell.w)))));
    const picture = v4(texture(paint, uv));
    const n = v3(v4(texture(facing, uv)).xyz.mul(2).sub(1));
    const right = varying(v3(across.mul(size.x.sign())));
    const out = varying(v3(normalize(to)));
    const normal = v3(normalize(right.mul(n.x).add(vec3(0, n.y, 0)).add(out.mul(n.z))));
    const seen = seenAt(v3(positionWorld));
    const albedo = v3(picture.rgb.mul(mix(float(0.24), 0.78, smoothstep(0.1, 1.5, seen.at.y))));
    const color = shown(veilLit(g, { albedo, normal, at: v3(positionWorld), soft: 0.1 }), seen.dir);
    const cover: F = f(picture.a.mul(presence));
    material.colorNode = vec4(color, cover);
    material.mrtNode = mrt({ emissive: vec4(0, 0, 0, cover) });
    material.transparent = true;
    material.depthWrite = false;
    material.blending = NormalBlending;
    material.side = DoubleSide;
    material.fog = false;
    material.userData.ownNight = true;
    const slices: Mesh[] = [];
    for (let i = SLICES.length - 2; i >= 0; i--) {
      const own = trees.filter((t) => sliceOf(Math.hypot(t.x, t.ahead)) === i);
      if (own.length === 0) continue;
      const mesh = new Mesh(cards(own), material);
      mesh.name = `wood:${SLICES[i]}`;
      mesh.renderOrder = orderOf(i);
      mesh.frustumCulled = false;
      slices.push(mesh);
      group.add(mesh);
    }
    ctx.ground.provide(() => WATER);

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        presence.value = v;
        near.setPresence(v);
        for (const mesh of slices) mesh.visible = v > 1e-3;
      },
      dispose() {
        near.dispose();
        disposeKinds(models);
        for (const mesh of slices) mesh.geometry.dispose();
        material.dispose();
        paint.dispose();
        facing.dispose();
        ctx.assets.release(FILE);
        ctx.ground.provide(null);
        releaseWood(ctx);
      },
    };
  },
};
