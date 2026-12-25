import { Group, type Material, type Mesh } from 'three/webgpu';
import { float, max, mix, normalize, sin, smoothstep, vec3 } from 'three/tsl';
import { asShown, disposeKinds, floatUniform, modelCopies, modelKinds, seeded, treeKinds, wood, z, type ComponentFactory, type CopySurface, type TreePlace } from '@prismfall/sdk';
import { f, gardenLit, gardenOf, releaseGarden, seenAt, sideOf, tick, v3, type V3 } from './air';
import { groundAt, shoreAt } from './land';
import { EYE, PAGODA, SCALE, toTree, worldOf, type Spot } from './place';

const schema = z.object({
  /** Trees in the woods (at the high setting). */
  count: z.number().int().min(0).max(6000).default(2300),
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

const PAGODA_FILE = '/content/shared/creatures/pagoda.glb';
const KINDS = ['fir-tall', 'fir-full', 'spruce', 'larch'] as const;

/** A tree of the woods: where it stands, how tall it is (metres) and which kind. */
export interface Tree extends Spot {
  readonly tall: number;
  readonly kind: number;
  readonly chance: number;
}

const PAGODA_AT = Math.atan2(PAGODA.x, PAGODA.ahead);

/** How high (metres) a tree may be at a place, so that the pagoda still stands over the woods. */
export function roofOver(p: Spot): number {
  const off = Math.abs(Math.atan2(p.x, p.ahead) - PAGODA_AT);
  const away = Math.hypot(p.x, p.ahead);
  if (off > 0.13 || away > Math.hypot(PAGODA.x, PAGODA.ahead)) return Infinity;
  // Its three upper roofs stand free: nothing before it reaches higher than five and a half degrees.
  return 3 + away * Math.tan((5.6 * Math.PI) / 180) - groundAt(p) + Math.max(0, off - 0.07) * 160;
}

/** The woods round the garden: tall dark trees close behind the cherry, lower ones round the pond, and the hills behind. */
export function treesOf(count: number): Tree[] {
  const rnd = seeded(29);
  const out: Tree[] = [];
  const near: Tree[] = [];
  const add = (p: Spot, tall: number, apart: number): void => {
    if (p.ahead < shoreAt(p.x) + 3) return;
    const t = toTree(p);
    // The cherry stands free.
    if (Math.hypot(t.x / 19, t.z / 16) < 1) return;
    const most = Math.min(tall, roofOver(p));
    if (most < 4 || Math.hypot(p.x - PAGODA.x, p.ahead - PAGODA.ahead) < 13) return;
    if (near.some((n) => Math.hypot(n.x - p.x, n.ahead - p.ahead) < apart)) return;
    const pick = rnd();
    const kind = pick < 0.5 ? 0 : pick < 0.72 ? 2 : pick < 0.92 ? 1 : 3;
    const tree = { ...p, tall: most * (0.82 + rnd() * 0.36), kind, chance: 0.02 + rnd() * 0.96 };
    out.push(tree);
    if (p.ahead < 100) near.push(tree);
  };
  // A dark wall behind the cherry, so that its blossom stands out.
  for (let i = 0; i < 150; i++) add({ x: 2 + rnd() * 78, ahead: 50 + rnd() * 34 }, 19 + rnd() * 5, 3.4);
  // Round the pond and behind it.
  for (let i = 0; i < 210; i++) add({ x: -92 + rnd() * 100, ahead: 52 + rnd() * 48 }, 11 + rnd() * 6, 3.6);
  while (out.length < count) {
    const at = (rnd() * 2 - 1) * 1.05;
    const away = 96 + rnd() ** 0.8 * 230;
    const before = out.length;
    add({ x: Math.sin(at) * away, ahead: Math.cos(at) * away }, 12 + rnd() * 8, 0);
    if (out.length === before && rnd() < 0.002) break;
  }
  return out;
}

/** What stands behind the pond: the woods, and over them the five-storied pagoda of Zentsuji. */
export const woodsLayer: ComponentFactory<Params> = {
  type: 'gardenWoods',
  version: 1,
  description: 'Dark woods in the mist round the pond, and a five-storied pagoda that stands over them.',
  schema,
  async create(ctx, p) {
    const g = gardenOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'woods';
    const brightness = floatUniform(1);
    /** The light at the pagoda's foot. */
    const lit = floatUniform(1);
    const [scene, trees] = await Promise.all([ctx.assets.loadGLTF(PAGODA_FILE), treeKinds(ctx, KINDS)]);
    const shown = (color: V3, dir: V3): V3 => asShown(v3(color.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));

    const low = ctx.quality.detail === 'low' ? 0.4 : ctx.quality.detail === 'medium' ? 0.7 : 1;
    const places: TreePlace[] = treesOf(Math.round(p.count * low)).map((t) => {
      const [x, y, z1] = worldOf(t.x, t.ahead, groundAt(t) - 0.3);
      return { x, y, z: z1, scale: t.tall * SCALE, yaw: t.chance * 6.28, chance: t.chance, kind: t.kind };
    });
    const needles = (s: CopySurface): V3 => {
      const seen = seenAt(s.at);
      const albedo = v3(s.albedo.mul(mix(vec3(0.62, 0.78, 0.6), vec3(0.9, 0.98, 0.62), s.chance.mul(s.chance))).mul(1.15));
      const open = f(s.out.mul(0.7).add(s.rise.mul(0.55)).add(0.12).min(1));
      return shown(gardenLit(g, { albedo, normal: v3(normalize(s.normal.add(vec3(0, 0.25, 0)))), at: s.at, soft: 0.4, open, sunny: f(open.mul(0.9)), lamps: 0.6 }), seen.dir);
    };
    const forest = wood(trees, places, {
      name: 'woods',
      near: 0,
      mid: (ctx.quality.detail === 'low' ? 0 : 88) * SCALE,
      from: [EYE.x, EYE.z],
      light: (s) => needles(s) as never,
      fuller: [120, 600],
    });

    // ---- The pagoda
    const [tower] = modelKinds(scene.scene as never, {});
    const [x, y, z1] = worldOf(PAGODA.x, PAGODA.ahead, groundAt(PAGODA) - 0.4);
    const pagoda = modelCopies([{ kind: tower!, places: [{ x, y, z: z1, yaw: PAGODA.yaw, scale: PAGODA.high * SCALE }] }], {
      name: 'pagoda',
      twoSided: true,
      light: (s) => {
        const seen = seenAt(s.at);
        // Vermilion that has stood in the weather.
        const wooden = v3(mix(s.albedo, vec3(s.albedo.x.mul(0.62)), 0.2));
        // Under its eaves it is dark.
        const free = f(s.normal.y.mul(0.5).add(0.5).mul(0.7).add(smoothstep(0.35, 1, s.out).mul(0.25)).add(0.05));
        const day = gardenLit(g, { albedo: v3(wooden.mul(mix(float(0.62), 1, free))), normal: s.normal, at: s.at, soft: 0.1, open: free, sunny: f(free.mul(0.5).add(0.5)), lamps: 0 });
        // At night lanterns burn at its foot: they catch the eaves from below, each roof less than the one under it.
        const under = f(max(s.normal.y.negate(), 0).mul(1.5).add(max(s.normal.z, 0).mul(0.55)).add(0.1));
        const fade = f(smoothstep(1.05, 0, s.rise).mul(0.75).add(0.25));
        const fire = v3(mix(c.lamp, c.blush.mul(2), 0.35).mul(wooden).mul(under.mul(fade)).mul(lit).mul(0.17).mul(sin(g.time.mul(2.1)).mul(0.03).add(1)));
        return shown(v3(day.add(fire)), seen.dir) as never;
      },
    });
    group.add(forest.object, pagoda.object);
    // Their light knows the hour already: without this the game's own night would be laid over it once more.
    group.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });
    return {
      object: group,
      reactive: { brightness, lit },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence(v) {
        forest.setPresence(v);
        pagoda.setPresence(v);
      },
      dispose() {
        forest.dispose();
        trees.dispose();
        pagoda.dispose();
        disposeKinds([tower!]);
        ctx.assets.release(PAGODA_FILE);
        releaseGarden(ctx);
      },
    };
  },
};
