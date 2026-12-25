import { Group, Vector3, type Material, type Mesh } from 'three/webgpu';
import { cameraPosition, cos, float, max, mix, normalize, sin, uniform, vec3 } from 'three/tsl';
import { asShown, floatUniform, landLit, linear, modelCopies, treeKinds, z, type ComponentFactory, type CopyPlace, type CopySurface } from '@prismfall/sdk';
import { EYE, FACTS, byMoon, f, gapAt, inAir, moonDir, opened, releaseValley, sideOf, sunDir, tick, underClouds, v3, valleyOf, type F, type V3 } from './air';
import rows from './textures/relief-trees.json';

const schema = z.object({
  /** How many of the trees the survey's land has room for are drawn (at the high setting). */
  count: z.number().int().min(0).max(40_000).default(12_000),
  /** Times the light of the needles. */
  light: z.number().min(0).default(1.6),
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

const KINDS = ['spruce', 'fir-tall', 'fir-full', 'fir-bent'] as const;

/** Beyond this many metres a tree is brought nearer and made smaller by as much: it is seen where it stands, and stays before the far plane. */
const NEARER = { from: 420, share: 0.3 } as const;
export const drawnAt = (metres: number): number => (metres <= NEARER.from ? metres : NEARER.from + (metres - NEARER.from) * NEARER.share);

/** Which tree of the list is which, and where it is drawn (from the viewer's eye). */
export function treesOf(list: readonly (readonly number[])[], count: number): { readonly kind: number; readonly place: CopyPlace }[] {
  const lens = FACTS.lens ?? 1;
  // The list goes from near to far: with fewer trees every so many-th is left out, near and far alike.
  const keep = Math.min(1, count / Math.max(1, list.length));
  const out: { kind: number; place: CopyPlace }[] = [];
  list.forEach((row, i) => {
    if (Math.floor((i + 1) * keep) === Math.floor(i * keep)) return;
    const [x, up, z1, tall, chance] = row as [number, number, number, number, number];
    const far = Math.hypot(x, z1);
    const s = drawnAt(far) / far;
    const high = up * lens + FACTS.eye + (far * far) / (2 * 6_371_000 * 1.15);
    // Spruces below, firs higher up, and some of each everywhere.
    const climb = Math.min(1, Math.max(0, (high - 2150) / 600));
    const pick = (chance * 7.13) % 1;
    const kind = pick < 0.62 - climb * 0.4 ? 0 : pick < 0.86 - climb * 0.1 ? 1 : pick < 0.95 ? 3 : 2;
    out.push({ kind, place: { x: EYE.x + x * s, y: EYE.y + up * s, z: EYE.z + z1 * s, scale: tall * s * 1.06, chance: 0.02 + chance * 0.96, data: [far, high, tall * lens, 0] } });
  });
  return out;
}

/** The forest on the slopes: spruces and firs, each one where the survey's land has room for it. */
export const woodsLayer: ComponentFactory<Params> = {
  type: 'alpineWoods',
  version: 1,
  description: 'Spruces and firs on the slopes over the lake, lit as the mountain is.',
  schema,
  async create(ctx, p) {
    const valley = valleyOf(ctx);
    const [relief, trees] = await Promise.all([valley.relief, treeKinds(ctx, KINDS)]);
    const c = valley.light.color;
    const group = new Group();
    group.name = 'woods';
    const brightness = floatUniform(1);
    const eye = uniform(new Vector3(EYE.x, EYE.y, EYE.z));
    const share = ctx.quality.detail === 'low' ? 0.35 : ctx.quality.detail === 'medium' ? 0.65 : 1;
    const list = treesOf(rows as number[][], Math.round(p.count * share));
    const young = v3(uniform(linear('#adc08a')));
    const old = v3(uniform(linear('#7f9a86')));

    // They belong to the range, which is far away: they keep their direction wherever one looks from, in the lake's mirror too.
    const stand = (foot: V3): V3 => v3(foot.add(cameraPosition.sub(eye)));
    const light = (s: CopySurface): V3 => {
      const dir = v3(normalize(s.foot.sub(eye)));
      const ground = relief.at(dir);
      const flip = f(s.chance.sub(0.5));
      const facing = trees.facing(stand(s.foot), flip);
      const tint = v3(mix(old, young, s.chance.mul(s.chance)).mul(1.35));
      const needles = byMoon(valley, v3(s.albedo.mul(tint).mul(p.light)));
      const lit = landLit(
        ground,
        { albedo: needles, normal: v3(normalize(facing.add(vec3(0, 0.25, 0)))), snow: f(float(0)), wood: f(float(1)) },
        { toward: sunDir(valley), degrees: f(valley.sunUp.add(s.rise.mul(0.4))), color: v3(c.sun.mul(mix(underClouds(valley, ground.at), 1, gapAt(valley, dir))).mul(opened(valley, dir)).mul(1.2)) },
        { toward: moonDir(valley), degrees: f(valley.moonUp), color: v3(c.moon.mul(opened(valley, dir))) },
        v3(c.sky.mul(s.rise.mul(0.5).add(0.6)).mul(valley.sweep.mul(-0.25).add(1))),
      );
      const high: F = f(s.data.y.add(max(s.rise, 0).mul(s.data.z)));
      const air = inAir(valley, lit, { seen: f(float(1)), far: f(s.data.x), high, at: ground.at }, dir);
      return asShown(v3(air.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));
    };
    const copies = modelCopies(
      trees.far.map((kind, k) => ({ kind, places: list.filter((t) => t.kind === k).map((t) => t.place) })),
      {
        name: 'woods',
        position: (n) => {
          // Their tops give a little in the wind.
          const swing = sin(valley.time.mul(0.9).add(n.chance.mul(60))).mul(0.012).add(cos(valley.time.mul(0.37).add(n.foot.x.mul(0.02))).mul(0.01));
          const at = trees.card(stand(n.foot), n.scale, f(n.chance.sub(0.5)), 0.92);
          return v3(at.add(vec3(n.rise.mul(n.rise).mul(n.scale).mul(swing), 0, 0)));
        },
        light,
        cutout: 0.42,
        fuller: [150, 700],
        renderOrder: -9,
      },
    );
    // Their light knows the hour already: without this the game's own night would be laid over it once more.
    copies.object.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m?.userData) m.userData.ownNight = true;
    });
    group.add(copies.object);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, valley, frame);
      },
      setPresence: copies.setPresence,
      dispose() {
        copies.dispose();
        trees.dispose();
        releaseValley(ctx);
      },
    };
  },
};
